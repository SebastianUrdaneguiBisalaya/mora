import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useBrands } from "#features/brands";
import { ConfirmDialog } from "#shared/components/confirm-dialog";
import { useElementWidth } from "#shared/hooks/use-element-width";
import type { Project } from "@mora/core";
import type { ProjectSummary } from "@mora/database";

import { CARD_HEIGHT, ProjectCard } from "./project-card";
import { RenameDialog } from "./rename-dialog";
import { useDeleteProject, useDuplicateProject } from "./use-project-mutations";

const MIN_CARD_WIDTH = 340;
const COLUMN_GAP = 24;
const ROW_GAP = 32;

/** The projects, in as many columns as fit. Only the rows in sight exist. */
export function ProjectGrid({
  projects,
  onEndReached,
}: {
  projects: readonly ProjectSummary[];
  /** The last row is near. Without it, there is nothing else to read. */
  onEndReached: (() => void) | undefined;
}) {
  const { data: brands = [] } = useBrands();
  const { t } = useTranslation();
  const duplicate = useDuplicateProject();
  const remove = useDeleteProject();
  const [dialog, setDialog] = useState<{
    kind: "rename" | "delete";
    project: Project;
    open: boolean;
  } | null>(null);
  // It stays while the dialog closes, so its text does not disappear first.
  const closeDialog = () =>
    setDialog((current) => current && { ...current, open: false });

  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const width = useElementWidth(grid);
  const columns = Math.max(
    1,
    Math.floor((width + COLUMN_GAP) / (MIN_CARD_WIDTH + COLUMN_GAP)),
  );
  const rowCount = width === 0 ? 0 : Math.ceil(projects.length / columns);
  // Its functions are used only here, so the compiler can skip this component.
  // oxlint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scroller.current,
    estimateSize: () => CARD_HEIGHT,
    gap: ROW_GAP,
    overscan: 2,
  });
  const rows = virtualizer.getVirtualItems();

  const isNearEnd = rowCount > 0 && rows.at(-1)?.index === rowCount - 1;
  useEffect(() => {
    if (isNearEnd) onEndReached?.();
  }, [isNearEnd, onEndReached]);

  return (
    <div
      ref={scroller}
      // Reaches the edges of the screen, so cards are not cut before them.
      className="-mx-10 -mb-8 min-h-0 flex-1 overflow-y-auto px-10 pb-8"
    >
      <div
        ref={grid}
        className="relative"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {rows.map((row) => (
          <div
            key={row.key}
            className="absolute inset-x-0 top-0 grid"
            style={{
              transform: `translateY(${row.start}px)`,
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              columnGap: COLUMN_GAP,
            }}
          >
            {projects
              .slice(row.index * columns, (row.index + 1) * columns)
              .map((summary) => {
                const { project } = summary;
                return (
                  <ProjectCard
                    key={project.id}
                    summary={summary}
                    brand={brands.find(({ id }) => id === project.brandId)}
                    onRename={() =>
                      setDialog({ kind: "rename", project, open: true })
                    }
                    onDuplicate={() => duplicate.mutate(project)}
                    onDelete={() =>
                      setDialog({ kind: "delete", project, open: true })
                    }
                  />
                );
              })}
          </div>
        ))}
      </div>
      {dialog?.kind === "rename" && (
        <RenameDialog
          // A new form for each project.
          key={dialog.project.id}
          project={dialog.project}
          open={dialog.open}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === "delete" && (
        <ConfirmDialog
          title={t("projects.deleteTitle", { name: dialog.project.name })}
          description={t("projects.deleteDescription")}
          action={t("projects.deleteAction")}
          open={dialog.open}
          onConfirm={() => remove.mutate(dialog.project)}
          onClose={closeDialog}
        />
      )}
    </div>
  );
}
