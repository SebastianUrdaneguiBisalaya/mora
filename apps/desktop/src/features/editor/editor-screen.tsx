import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, Navigate, useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { DataPanel } from "#features/data";
import { projectQuery } from "#features/projects";
import logo from "#shared/assets/logo.svg";

/** An open project. */
export function EditorScreen() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: "/projects/$projectId" });
  const { data: project } = useSuspenseQuery(projectQuery(projectId));
  // It was deleted, or the address is from another computer.
  if (!project) return <Navigate to="/projects" replace />;
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-4 border-b px-4">
        <Link
          to="/projects"
          aria-label={t("projects.back")}
          draggable={false}
          className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <img src={logo} alt="" className="size-6" draggable={false} />
        </Link>
        <h1 className="truncate text-sm font-medium">{project.name}</h1>
      </header>
      <main className="flex min-h-0 flex-1">
        <DataPanel projectId={project.id} />
        <div className="flex-1 bg-workspace" />
      </main>
    </>
  );
}
