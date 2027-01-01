import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import { Redo2Icon, Undo2Icon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { BrandSelector } from "#features/brands";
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
import { Button } from "@mora/ui/components/button";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@mora/ui/components/resizable";

import { Canvas } from "./canvas";
import type { EditorSearch } from "./editor-search";
import { EmptyCanvas } from "./empty-canvas";
import { Gallery } from "./gallery";
import { Hint } from "./hint";
import { Properties } from "./properties";
import { useEditor } from "./use-editor";
import { usePreviews } from "./use-previews";

/** An open project. */
export function EditorScreen() {
  const { projectId } = useParams({ from: "/projects/$projectId" });
  const { data: project } = useSuspenseQuery(projectQuery(projectId));
  // It was deleted, or the address is from another computer.
  if (!project) return <Navigate to="/projects" replace />;
  return <ProjectEditor key={project.id} project={project} />;
}
function ProjectEditor({ project }: { project: Project }) {
  const { t } = useTranslation();
  const editor = useEditor(project.id);
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        <Link
          to="/projects"
          aria-label={t("projects.back")}
          draggable={false}
          className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <img src={logo} alt="" className="size-6" draggable={false} />
        </Link>
        <h1 className="truncate text-sm font-medium">{project.name}</h1>
        <output className="mr-auto text-[13px] text-muted-foreground">
          {t(`editor.${editor.state}`)}
        </output>
        <Hint label={t("common.undo")} hotkey="mod+z">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("common.undo")}
            disabled={!editor.history.canUndo}
            onClick={editor.undo}
          >
            <Undo2Icon />
          </Button>
        </Hint>
        <Hint label={t("editor.redo")} hotkey="mod+shift+z">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("editor.redo")}
            disabled={!editor.history.canRedo}
            onClick={editor.redo}
          >
            <Redo2Icon />
          </Button>
        </Hint>
        <BrandSelector project={project} />
      </header>
      <Workspace project={project} editor={editor} />
    </>
  );
}

/** The canvas, with the panel on its left or the table under it. */
function Workspace({
  project,
  editor,
}: {
  project: Project;
  editor: ReturnType<typeof useEditor>;
}) {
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
  const previews = usePreviews(project, editor.pieces, datasets);
  const piece = editor.selected;
  const open = (next: EditorSearch) =>
    void navigate({
      search: (previous) => ({ ...previous, ...next }),
      replace: true,
    });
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
            {isEmpty && !editor.pieces.length && <EmptyCanvas />}
            <Canvas
              editor={editor}
              previews={previews}
              hasData={selected !== undefined}
              isGalleryOpen={search.gallery !== undefined}
              onGallery={(gallery) => open({ gallery })}
              onOpenData={(dataset) => show({ data: "table", dataset })}
              isDataOpen={isPanelOpen || docked !== undefined}
              onDataToggle={() => {
                const canOpenTable = selected && docked === undefined;
                if (canOpenTable) show({ data: "table", dataset: selected.id });
                else if (isPanelOpen || docked)
                  show({ data: "hidden", dataset: selected?.id });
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
      {/* The table needs the whole width. */}
      {piece?.content.kind === "chart" && !docked && (
        <Properties
          key={piece.id}
          editor={editor}
          piece={piece}
          content={piece.content}
          project={project}
          dataset={datasets?.find(
            ({ id }) =>
              piece.content.kind === "chart" &&
              id === piece.content.chart.datasetId,
          )}
          previews={previews}
          tab={search.tab ?? "chart"}
          onTabChange={(tab) => open({ tab })}
        />
      )}
      {search.gallery && selected && datasets && (
        <Gallery
          use={search.gallery}
          editor={editor}
          project={project}
          datasets={datasets}
          dataset={selected}
          previews={previews}
          group={search.group}
          find={search.find}
          onFilter={open}
          onClose={() =>
            open({ gallery: undefined, group: undefined, find: undefined })
          }
        />
      )}
    </main>
  );
}
