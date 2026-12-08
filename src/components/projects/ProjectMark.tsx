import type { Project } from "../../types";

export default function ProjectMark({ project }: { project: Pick<Project, "id" | "name"> }) {
  const hue = Array.from(project.id).reduce((hash, char) => (hash * 31 + char.codePointAt(0)!) >>> 0, 0) % 360;
  return <span aria-hidden className="project-mark inline-grid size-[1.55em] shrink-0 place-content-center rounded-[.35em] font-semibold" style={{ color: `hsl(${hue} 45% 29%)`, backgroundColor: `hsl(${hue} 46% 89%)` }}>
    {Array.from(project.name.trim())[0]?.toLocaleUpperCase()}
  </span>;
}
