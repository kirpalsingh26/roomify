import {ROOMIFY_RENDER_PROMPT} from "./constants";
import {fetchBlobFromUrl} from "./utils";

type ImageResult = {
    src?: string;
};

const getPuter = () => {
    const client = (globalThis as { puter?: any }).puter;
    if (!client) {
        throw new Error("Puter SDK is not loaded");
    }
    return client;
};

const blobToDataUrl = async (blob: Blob): Promise<string> => {
    return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Failed to read image blob"));
        reader.readAsDataURL(blob);
    });
};

const getImageDimensions = async (blob: Blob): Promise<{ width: number; height: number }> => {
    const objectUrl = URL.createObjectURL(blob);
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error("Failed to decode source image"));
            image.src = objectUrl;
        });

        return {
            width: img.naturalWidth || img.width || 1024,
            height: img.naturalHeight || img.height || 1024,
        };
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
};

const fitDimensions = (width: number, height: number, maxSide = 1408, minSide = 768) => {
    const longest = Math.max(width, height);
    const shortest = Math.min(width, height);

    const scaleDown = longest > maxSide ? maxSide / longest : 1;
    const scaledW = Math.round(width * scaleDown);
    const scaledH = Math.round(height * scaleDown);

    const scaledShortest = Math.min(scaledW, scaledH);
    const scaleUp = scaledShortest < minSide ? minSide / scaledShortest : 1;

    const finalW = Math.max(512, Math.round((scaledW * scaleUp) / 64) * 64);
    const finalH = Math.max(512, Math.round((scaledH * scaleUp) / 64) * 64);

    return { w: finalW, h: finalH };
};

const extractImageUrl = (result: unknown): string | null => {
    if (typeof result === "string" && result.length > 0) return result;
    if (result && typeof result === "object" && "src" in result) {
        const maybe = (result as ImageResult).src;
        return typeof maybe === "string" && maybe.length > 0 ? maybe : null;
    }
    return null;
};

const loadImageData = async (blob: Blob, size = 224): Promise<ImageData> => {
    const objectUrl = URL.createObjectURL(blob);
    try {
        const image = await new Promise<HTMLImageElement>((resolve, reject) => {
            const element = new Image();
            element.onload = () => resolve(element);
            element.onerror = () => reject(new Error("Failed to decode image for scoring"));
            element.src = objectUrl;
        });

        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas context unavailable");
        ctx.drawImage(image, 0, 0, size, size);
        return ctx.getImageData(0, 0, size, size);
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
};

const edgeMask = (imageData: ImageData): Uint8Array => {
    const {data, width, height} = imageData;
    const gray = new Float32Array(width * height);
    for (let i = 0; i < width * height; i += 1) {
        const offset = i * 4;
        const r = data[offset];
        const g = data[offset + 1];
        const b = data[offset + 2];
        gray[i] = (0.299 * r) + (0.587 * g) + (0.114 * b);
    }

    const magnitude = new Float32Array(width * height);
    let sum = 0;
    for (let y = 1; y < height - 1; y += 1) {
        for (let x = 1; x < width - 1; x += 1) {
            const i = y * width + x;
            const gx = gray[i + 1] - gray[i - 1];
            const gy = gray[i + width] - gray[i - width];
            const value = Math.abs(gx) + Math.abs(gy);
            magnitude[i] = value;
            sum += value;
        }
    }

    const mean = sum / (width * height);
    let varianceSum = 0;
    for (let i = 0; i < magnitude.length; i += 1) {
        const diff = magnitude[i] - mean;
        varianceSum += diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / (width * height));
    const threshold = mean + (stdDev * 0.75);

    const mask = new Uint8Array(width * height);
    for (let i = 0; i < magnitude.length; i += 1) {
        mask[i] = magnitude[i] >= threshold ? 1 : 0;
    }
    return mask;
};

const iouScore = (a: Uint8Array, b: Uint8Array): number => {
    let intersection = 0;
    let union = 0;
    for (let i = 0; i < a.length; i += 1) {
        const av = a[i];
        const bv = b[i];
        if (av === 1 && bv === 1) intersection += 1;
        if (av === 1 || bv === 1) union += 1;
    }
    return union === 0 ? 0 : intersection / union;
};

const geometrySimilarityScore = async (sourceBlob: Blob, generatedUrl: string): Promise<number> => {
    const generated = await fetchBlobFromUrl(generatedUrl);
    if (!generated?.blob) return 0;

    const [sourceData, generatedData] = await Promise.all([
        loadImageData(sourceBlob),
        loadImageData(generated.blob),
    ]);
    const sourceEdges = edgeMask(sourceData);
    const generatedEdges = edgeMask(generatedData);
    return iouScore(sourceEdges, generatedEdges);
};

export const generate3DView = async ({sourceImage}: Generate3DViewParams): Promise<string> => {
    const input = await fetchBlobFromUrl(sourceImage);
    if (!input?.blob) {
        throw new Error("Could not load source floor plan");
    }

    const dimensions = await getImageDimensions(input.blob);
    const ratio = fitDimensions(dimensions.width, dimensions.height);
    const inputDataUrl = await blobToDataUrl(input.blob);
    const inputBase64 = inputDataUrl.split(",")[1] || "";
    const inputMime = input.contentType || input.blob.type || "image/png";

    const prompts = [
        `${ROOMIFY_RENDER_PROMPT}\n\nENFORCEMENT: Keep exact outer footprint and all wall lines fixed.`,
        `${ROOMIFY_RENDER_PROMPT}\n\nENFORCEMENT: Preserve room topology exactly. Do not move any wall, door, or opening.`,
        `${ROOMIFY_RENDER_PROMPT}\n\nENFORCEMENT: If any ambiguity exists, keep original geometry unchanged.`,
    ];

    const generationProfiles = [
        { provider: "openai-image-generation", model: "gpt-image-1", quality: "high" },
        { provider: "openai-image-generation", model: "gpt-image-1-mini", quality: "high" },
        { provider: "gemini", model: "gemini-2.5-flash-image-preview", quality: undefined },
    ] as const;

    const candidates: Array<{ url: string; score: number }> = [];

    for (const prompt of prompts) {
        for (const profile of generationProfiles) {
            try {
                const result = await getPuter().ai.txt2img({
                    prompt,
                    provider: profile.provider,
                    model: profile.model,
                    quality: profile.quality,
                    ratio,
                    input_image: inputBase64,
                    input_image_mime_type: inputMime,
                });

                const url = extractImageUrl(result);
                if (!url) continue;

                const score = await geometrySimilarityScore(input.blob, url);
                candidates.push({ url, score });

                if (score >= 0.52) {
                    return url;
                }
            } catch (error) {
                console.warn("Quality generation attempt failed.", error);
            }
        }
    }

    if (candidates.length === 0) {
        throw new Error("Generation failed: no usable image candidate was produced");
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].url;
};
