import {
    createHostingSlug,
    fetchBlobFromUrl, getHostedUrl,
    getImageExtension,
    HOSTING_CONFIG_KEY,
    imageUrlToPngBlob,
    isHostedUrl
} from "./utils";

const getPuter = () => {
    const client = (globalThis as { puter?: any }).puter;
    if(!client) {
        throw new Error("Puter SDK is not loaded");
    }
    return client;
}

export const getOrCreateHostingConfig = async (): Promise<HostingConfig | null> => {
    const existing = (await getPuter().kv.get(HOSTING_CONFIG_KEY)) as HostingConfig | null;

    if(existing?.subdomain) return { subdomain: existing.subdomain };

    const subdomain = createHostingSlug();

    try {
        const created = await getPuter().hosting.create(subdomain, '.');

        const record = { subdomain: created.subdomain };

        await getPuter().kv.set(HOSTING_CONFIG_KEY, record);

        return record;
    } catch (e) {
        console.warn(`Could not find subdomain: ${e}`);
        return null;
    }
}

export const uploadImageToHosting = async ({ hosting, url, projectId, label }: StoreHostedImageParams): Promise<HostedAsset | null> => {
    if(!hosting || !url) return null;
    if(isHostedUrl(url)) return { url };

    try {
        const resolved = label === "rendered"
            ? await imageUrlToPngBlob(url)
                .then((blob) => blob ? { blob, contentType: 'image/png' }: null)
            : await fetchBlobFromUrl(url);

        if(!resolved) return null;

        const contentType = resolved.contentType || resolved.blob.type || '';
        const ext = getImageExtension(contentType, url);
        const dir = `projects/${projectId}`;
        const filePath = `${dir}/${label}.${ext}`;

        const uploadFile = new File([resolved.blob], `${label}.${ext}`, {
            type: contentType,
        });

        await getPuter().fs.mkdir(dir, { createMissingParents: true });
        await getPuter().fs.write(filePath, uploadFile);

        const hostedUrl = getHostedUrl({ subdomain: hosting.subdomain }, filePath);

        return hostedUrl ? { url: hostedUrl } : null;
    } catch (e) {
        console.warn(`Failed to store hosted image: ${e}`);
        return null;
    }
}
