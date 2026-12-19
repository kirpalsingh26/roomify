import type { Route } from "./+types/visualizer.$id";
import {ArrowLeft, BadgeCheck, Box, CircleAlert, Download, ImageIcon, LoaderCircle, Sparkles} from "lucide-react";
import {useEffect, useMemo, useState} from "react";
import {useLocation, useNavigate, useOutletContext} from "react-router";
import Button from "../../components/ui/Button";
import {generate3DView} from "../../lib/ai.action";
import {createProject, getProjectById} from "../../lib/puter.action";

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `Visualizer ${params.id.slice(0, 8)}` }];
}

export default function VisualizerRoute({ params }: Route.ComponentProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isSignedIn, userId } = useOutletContext<AuthContext>();

  const initialState = location.state as VisualizerLocationState | null;

  const [loadingProject, setLoadingProject] = useState(false);
  const [projectName, setProjectName] = useState<string>(initialState?.name || "Untitled Project");
  const [sourceImage, setSourceImage] = useState<string | null>(initialState?.initialImage || null);
  const [renderedImage, setRenderedImage] = useState<string | null>(initialState?.initialRender || null);
  const [saveMessage, setSaveMessage] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState("");

  useEffect(() => {
    let mounted = true;

    const loadProject = async () => {
      if (sourceImage) return;
      setLoadingProject(true);
      const project = await getProjectById({ id: params.id });
      if (!mounted) return;

      if (project) {
        setProjectName(project.name || "Untitled Project");
        setSourceImage(project.sourceImage || null);
        setRenderedImage(project.renderedImage || null);
      }
      setLoadingProject(false);
    };

    loadProject();
    return () => {
      mounted = false;
    };
  }, [params.id, sourceImage]);

  const canSave = useMemo(() => Boolean(isSignedIn && sourceImage), [isSignedIn, sourceImage]);
  const hasRenderedResult = Boolean(renderedImage);
  const shortId = params.id.slice(0, 8);

  const handleBack = () => navigate("/");

  const handleDownload = () => {
    const url = renderedImage || sourceImage;
    if (!url) return;
    const link = document.createElement("a");
    link.href = url;
    link.download = `roomify-${params.id}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleGenerate = async () => {
    if (!sourceImage || isGenerating) return;

    setGenerateError("");
    setIsGenerating(true);
    try {
      const generated = await generate3DView({ sourceImage, projectId: params.id });
      setRenderedImage(generated);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not generate 3D image";
      setGenerateError(message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!canSave || !sourceImage) return;

    setSaveMessage("Saving...");
    const payload: DesignItem = {
      id: params.id,
      name: projectName,
      sourceImage,
      renderedImage: renderedImage ?? undefined,
      timestamp: Date.now(),
      ownerId: userId ?? undefined,
    };

    const saved = await createProject({ item: payload, visibility: "private" });
    setSaveMessage(saved ? "Saved" : "Could not save");
    window.setTimeout(() => setSaveMessage(""), 1600);
  };

  if (loadingProject) {
    return <main className="visualizer-route loading">Loading visualizer...</main>;
  }

  if (!sourceImage) {
    return (
      <main className="visualizer-route">
        <div className="panel p-8 text-center">
          <h2 className="text-xl font-semibold mb-2">Project not found</h2>
          <p className="text-sm text-zinc-500 mb-4">No source image is available for this visualizer ID.</p>
          <Button onClick={handleBack}>Back Home</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="visualizer">
      <header className="topbar">
        <div className="brand-wrap">
          <div className="brand" onClick={handleBack}>
            <Box className="logo" />
            <span className="name">Roomify</span>
          </div>
          <p className="meta-line">2D Floor Plan to 3D Interior Workspace</p>
        </div>
        <Button className="exit" variant="ghost" onClick={handleBack}>
          <ArrowLeft className="icon" />
          Back
        </Button>
      </header>

      <section className="content">
        <article className="panel">
          <div className="panel-header">
            <div className="panel-meta">
              <p>Project</p>
              <h2>{projectName}</h2>
              <p className="note">ID: {shortId}</p>
            </div>
            <div className="panel-actions">
              <Button className="generate" onClick={handleGenerate} disabled={isGenerating}>
                {isGenerating ? (
                  <>
                    <LoaderCircle className="w-4 h-4 mr-2 animate-spin" />
                    Rendering
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" />
                    Generate HQ 3D (Slow)
                  </>
                )}
              </Button>
              <Button className="save" onClick={handleSave} disabled={!canSave}>
                {saveMessage || (isSignedIn ? "Save" : "Sign in to Save")}
              </Button>
              <Button className="export" onClick={handleDownload} disabled={!sourceImage && !renderedImage}>
                <Download className="w-4 h-4 mr-2" />
                Download
              </Button>
            </div>
          </div>
          <div className="status-strip">
            <div className={`status-pill ${hasRenderedResult ? "ready" : "pending"}`}>
              {hasRenderedResult ? <BadgeCheck className="w-4 h-4" /> : <CircleAlert className="w-4 h-4" />}
              <span>{hasRenderedResult ? "3D render ready" : "No generated render yet"}</span>
            </div>
            <div className="status-pill neutral">
              <ImageIcon className="w-4 h-4" />
              <span>Base plan loaded</span>
            </div>
          </div>
          {generateError ? <p className="px-5 pb-3 text-xs text-red-500">{generateError}</p> : null}
          <div className={`render-area ${isGenerating ? "is-processing" : ""}`}>
            <img src={renderedImage || sourceImage} alt="Rendered output" className="render-img" />
            {isGenerating ? (
              <div className="render-overlay">
                <div className="rendering-card">
                  <LoaderCircle className="spinner" />
                  <p className="title">Generating 3D view...</p>
                  <p className="subtitle">This can take a few seconds.</p>
                </div>
              </div>
            ) : null}
          </div>
        </article>

        <article className="panel compare">
          <div className="panel-header">
            <div className="panel-meta">
              <h3>2D to 3D Comparison</h3>
              <p className="note">View the original floor plan and generated 3D output side by side.</p>
            </div>
          </div>
          <div className="compare-stage slider">
            <div className="compare-column">
              <p className="compare-label">Original 2D Floor Plan</p>
              <img className="compare-img" src={sourceImage} alt="Source floor plan" />
            </div>
            <div className="compare-column">
              <p className="compare-label">{renderedImage ? "Generated 3D Result" : "Generated 3D Result (pending)"}</p>
              <img className="compare-img" src={renderedImage || sourceImage} alt="Generated 3D output" />
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}
