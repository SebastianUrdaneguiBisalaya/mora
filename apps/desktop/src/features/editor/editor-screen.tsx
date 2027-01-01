import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import {
  DataDock,
  DataPanel,
  useDatasets,
  useFileDrop,
  useImportTable,
  usePendingImports,
} from "#features/data";
import { projectQuery } from "#features/projects";
import logo from "#shared/assets/logo.svg";
import type { Project } from "@mora/core";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@mora/ui/components/resizable";

import type { EditorSearch } from "./editor-search";
import { EmptyCanvas } from "./empty-canvas";
import { Toolbar } from "./toolbar";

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
      <Workspace key={project.id} project={project} />
    </>
  );
}

/** The canvas, with the panel on its left or the table under it. */
function Workspace({ project }: { project: Project }) {
  const search = useSearch({ from: "/projects/$projectId" });
  const navigate = useNavigate({ from: "/projects/$projectId" });
  const show = (next: EditorSearch) =>
    void navigate({
      search: (previous) => ({
        ...previous,
        data: undefined,
        dataset: undefined,
        changes: undefined,
        ...next,
      }),
      replace: true,
    });

  const { data: datasets } = useDatasets(project.id);
  const pending = usePendingImports(project.id);
  const { importFiles } = useImportTable(project.id);
  const isDragging = useFileDrop((paths) => {
    importFiles(paths);
    show({});
  });

  const selected =
    datasets?.find(({ id }) => id === search.dataset) ?? datasets?.[0];
  const isTableOpen = search.data === "table" && !isDragging;
  // Without tables there is nothing to dock, so the panel takes its place.
  const docked = isTableOpen ? selected : undefined;
  const isPanelOpen =
    isDragging ||
    search.data === undefined ||
    (isTableOpen && datasets?.length === 0);
  const isEmpty = datasets?.length === 0 && pending.length === 0;

  return (
    <main className="flex min-h-0 flex-1">
      {isPanelOpen && (
        <DataPanel
          projectId={project.id}
          isDragging={isDragging}
          onOpen={(dataset) => show({ data: "table", dataset })}
        />
      )}
      <ResizablePanelGroup orientation="vertical" className="min-w-0 flex-1">
        <ResizablePanel id="canvas" minSize={120}>
          <div className="relative h-full overflow-hidden bg-workspace">
            {isEmpty && <EmptyCanvas />}
            <Toolbar
              isDataOpen={isPanelOpen || docked !== undefined}
              onDataToggle={() => {
                const canOpenTable = selected && docked === undefined;
                if (canOpenTable) show({ data: "table" });
                else if (isPanelOpen || docked) show({ data: "hidden" });
                else show({});
              }}
            />
          </div>
        </ResizablePanel>
        {docked && datasets && (
          <>
            <ResizableHandle />
            <ResizablePanel
              id="data"
              defaultSize={432}
              minSize={200}
              groupResizeBehavior="preserve-pixel-size"
            >
              <DataDock
                project={project}
                datasets={datasets}
                selected={docked}
                changes={search.changes}
                onSelect={(dataset) => show({ data: "table", dataset })}
                onChangesView={(changes) =>
                  show({ data: "table", dataset: docked.id, changes })
                }
                onAdd={() => show({})}
                onHide={() => show({ data: "hidden", dataset: docked.id })}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </main>
  );
}
