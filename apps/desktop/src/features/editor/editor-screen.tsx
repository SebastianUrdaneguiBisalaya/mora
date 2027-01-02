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

import { BrandSelector, useBrands } from "#features/brands";
import {
  DataDialog,
  DataSheet,
  useDatasets,
  useFileDrop,
  useImportTable,
  usePendingImports,
} from "#features/data";
import { ProfileAvatar } from "#features/profile";
import { projectQuery, useRenameProject } from "#features/projects";
import logo from "#shared/assets/logo.svg";
import { HeaderControls } from "#shared/components/header-controls";
import { Hint } from "#shared/components/hint";
import { useShortcut } from "#shared/hooks/use-shortcut";
import type { Id, Project } from "@mora/core";
import { Button } from "@mora/ui/components/button";

import { Canvas } from "./canvas";
import { EditableName } from "./editable-name";
import type { EditorSearch } from "./editor-search";
import { EmptyCanvas } from "./empty-canvas";
import { ExportDialog } from "./export-dialog";
import { Gallery } from "./gallery";
import { Properties } from "./properties";
import { SaveState } from "./save-state";
import { ThemeEditor } from "./theme-editor";
import { themeKey, tokensOfDraft } from "./themes";
import { ThemesPanel } from "./themes-panel";
import { useEditor } from "./use-editor";
import { usePreviews } from "./use-previews";
import { useThemeActions } from "./use-theme-actions";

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
  const navigate = useNavigate({ from: "/projects/$projectId" });
  const editor = useEditor(project);
  const rename = useRenameProject();
  const openExport = () =>
    void navigate({
      search: (previous) => ({ ...previous, export: true }),
      replace: true,
    });
  useShortcut("export", editor.pieces.length ? openExport : undefined);
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-10">
        <Link
          to="/projects"
          aria-label={t("projects.back")}
          draggable={false}
          className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <img src={logo} alt="" className="size-6" draggable={false} />
        </Link>
        <h1 className="flex min-w-0 text-sm font-medium">
          <EditableName
            name={project.name}
            label={t("projects.name")}
            onRename={(name) => rename.mutate({ id: project.id, name })}
          />
        </h1>
        <div className="mr-auto flex items-center">
          <SaveState
            state={
              editor.state === "saved" &&
              tokensOfDraft(editor.view.draft, project.theme)
                ? "themeDraft"
                : editor.state
            }
          />
        </div>
        <Hint label={t("common.undo")} action="undo">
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
        <Hint label={t("editor.redo")} action="redo">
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
        <Hint label={t("export.title")} action="export">
          <Button disabled={!editor.pieces.length} onClick={openExport}>
            {t("export.title")}
          </Button>
        </Hint>
        <HeaderControls avatar={<ProfileAvatar className="ml-2" />} />
      </header>
      <Workspace project={project} editor={editor} />
    </>
  );
}

/** The canvas, with its data in a dialog or in a sheet over it. */
function Workspace({
  project,
  editor,
}: {
  project: Project;
  editor: ReturnType<typeof useEditor>;
}) {
  const search = useSearch({ from: "/projects/$projectId" });
  const navigate = useNavigate({ from: "/projects/$projectId" });
  const open = (next: EditorSearch) =>
    void navigate({
      search: (previous) => ({ ...previous, ...next }),
      replace: true,
    });
  const openTable = (dataset: Id, changes?: EditorSearch["changes"]) =>
    open({ data: "table", dataset, changes });
  const openFiles = () => open({ data: "files" });
  const closeData = () => open({ data: undefined, changes: undefined });

  const { data: datasets } = useDatasets(project.id);
  const pending = usePendingImports(project.id);
  const { importFiles } = useImportTable(project.id);
  const isDragging = useFileDrop((paths) => {
    importFiles(paths);
    openFiles();
  });

  const selected =
    datasets?.find(({ id }) => id === search.dataset) ?? datasets?.[0];
  const docked = search.data === "table" ? selected : undefined;
  const { themes } = search;
  const isDialogOpen = isDragging || search.data === "files";
  const { draft, revision } = editor.view;
  const previews = usePreviews(project, editor.pieces, datasets, draft);
  const themeActions = useThemeActions(editor, project.id);
  const { savedTheme } = previews;
  const { data: brands } = useBrands();
  const piece = editor.selected;
  const isEmpty = datasets?.length === 0 && pending.length === 0;

  return (
    <main className="flex min-h-0 flex-1">
      {themes && (
        <ThemesPanel
          origin={themes}
          onOriginChange={(origin) => open({ themes: origin })}
          current={project.theme}
          brand={brands?.find(({ id }) => id === project.brandId)}
          actions={themeActions}
          theme={{
            ...savedTheme,
            tokens: tokensOfDraft(draft, project.theme) ?? savedTheme.tokens,
          }}
        />
      )}
      <div className="relative min-w-0 flex-1 overflow-hidden bg-workspace">
        {isEmpty && !editor.pieces.length && (
          <EmptyCanvas onAddData={openFiles} />
        )}
        <Canvas
          editor={editor}
          previews={previews}
          hasData={selected !== undefined}
          isGalleryOpen={search.gallery !== undefined}
          onGallery={(gallery) => open({ gallery })}
          onOpenData={openTable}
          isThemesOpen={themes !== undefined}
          onThemesToggle={() =>
            open({ themes: themes ? undefined : project.theme.origin })
          }
          isDataOpen={isDialogOpen || docked !== undefined}
          onDataToggle={() => {
            if (docked) closeData();
            else if (selected) openTable(selected.id);
            else openFiles();
          }}
        />
      </div>
      {themes && (
        <ThemeEditor
          // It starts again when the theme changes outside of it.
          key={`${revision} ${themeKey(project.theme)} ${JSON.stringify(savedTheme.tokens)}`}
          reference={project.theme}
          library={savedTheme.library}
          saved={savedTheme.tokens}
          draft={tokensOfDraft(draft, project.theme)}
          pieceCount={editor.pieces.length}
          actions={themeActions}
          onCreated={() => open({ themes: "custom" })}
        />
      )}
      {piece?.content.kind === "chart" && !themes && (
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
      <DataSheet
        dock={
          docked && datasets
            ? {
                project,
                datasets,
                selected: docked,
                changes: search.changes,
                onSelect: openTable,
                onChangesView: (changes) => openTable(docked.id, changes),
                onAdd: openFiles,
              }
            : undefined
        }
        onHide={closeData}
      />
      {isDialogOpen && (
        <DataDialog
          projectId={project.id}
          isDragging={isDragging}
          onOpen={openTable}
          onClose={closeData}
        />
      )}
      {search.export && datasets && editor.pieces.length > 0 && (
        <ExportDialog
          projectId={project.id}
          pieces={editor.pieces}
          previews={previews}
          onRename={editor.rename}
          onClose={() => open({ export: undefined })}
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
