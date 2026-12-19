import type { Route } from "./+types/home";
import {ArrowRight, Box, Sparkles, UploadIcon} from "lucide-react";
import {useEffect, useState} from "react";
import {useNavigate, useOutletContext} from "react-router";
import Navbar from "../../components/Navbar";
import Upload from "../../components/Upload";
import {getProjects} from "../../lib/puter.action";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Roomify" },
    { name: "description", content: "Transform floor plans into visualized interiors." },
  ];
}

export default function Home() {
  const navigate = useNavigate();
  const { isSignedIn } = useOutletContext<AuthContext>();
  const [projects, setProjects] = useState<DesignItem[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  useEffect(() => {
    let active = true;

    const loadProjects = async () => {
      if (!isSignedIn) {
        setProjects([]);
        return;
      }

      setLoadingProjects(true);
      const list = await getProjects();
      if (active) {
        setProjects(list);
        setLoadingProjects(false);
      }
    };

    loadProjects();

    return () => {
      active = false;
    };
  }, [isSignedIn]);

  const handleUploadComplete = (sourceImage: string) => {
    const generatedId = crypto.randomUUID();
    navigate(`/visualizer/${generatedId}`, {
      state: {
        initialImage: sourceImage,
      } satisfies VisualizerLocationState,
    });
  };

  const openProject = (project: DesignItem) => {
    navigate(`/visualizer/${project.id}`, {
      state: {
        initialImage: project.sourceImage,
        initialRender: project.renderedImage ?? null,
        ownerId: project.ownerId ?? null,
        name: project.name ?? null,
        sharedBy: project.sharedBy ?? null,
      } satisfies VisualizerLocationState,
    });
  };

  return (
    <div className="home">
      <Navbar />

      <section className="hero">
        <div className="announce">
          <div className="dot">
            <span className="pulse" />
          </div>
          <p>Instant room visualization from a floor plan</p>
        </div>

        <h1>Design your space before you build it.</h1>
        <p className="subtitle">Upload a floor plan. Preview a more realistic look. Share the result in one link.</p>

        <div className="actions">
          <a className="cta" href="#upload">
            Start Upload
            <ArrowRight className="icon" />
          </a>
        </div>

        <div className="upload-shell" id="upload">
          <div className="grid-overlay" />
          <div className="upload-card">
            <div className="upload-head">
              <div className="upload-icon">
                <UploadIcon className="icon" />
              </div>
              <h3>Drop your plan and continue</h3>
              <p>JPG and PNG are supported.</p>
            </div>
            <Upload onComplete={handleUploadComplete} />
          </div>
        </div>
      </section>

      <section className="projects">
        <div className="section-inner">
          <div className="section-head">
            <div className="copy">
              <h2>Your Projects</h2>
              <p>Open an existing project to continue iterating.</p>
            </div>
          </div>

          {loadingProjects ? (
            <div className="loading">Loading projects...</div>
          ) : (
            <div className="projects-grid">
              {projects.length === 0 ? (
                <div className="empty">
                  {isSignedIn ? "No projects found yet." : "Sign in to view your saved projects."}
                </div>
              ) : (
                projects.map((project) => (
                  <article className="project-card group" key={project.id} onClick={() => openProject(project)}>
                    <div className="preview">
                      <img src={project.renderedImage || project.sourceImage} alt={project.name || "Roomify project"} />
                      <div className="badge">
                        <span>{project.isPublic ? "Public" : "Private"}</span>
                      </div>
                    </div>

                    <div className="card-body">
                      <div>
                        <h3>{project.name || "Untitled Project"}</h3>
                        <div className="meta">
                          <span>{new Date(project.timestamp).toLocaleDateString()}</span>
                          <span>{project.id.slice(0, 8)}</span>
                        </div>
                      </div>
                      <div className="arrow">
                        <ArrowRight size={18} />
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </div>
      </section>

      <section className="partners">
        <div className="section-inner">
          <div className="logos">
            <div className="logo-item">
              <Box />
              <span>Roomify</span>
            </div>
            <div className="logo-item">
              <Sparkles />
              <span>Planner</span>
            </div>
            <div className="logo-item">
              <Box />
              <span>Render</span>
            </div>
            <div className="logo-item">
              <Sparkles />
              <span>Draft</span>
            </div>
            <div className="logo-item">
              <Box />
              <span>Studio</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
