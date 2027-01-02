import { MutationObserver, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useDataEngine } from "#features/data";
import { projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { usePreferences } from "#providers/preferences-provider";
import { exportNames } from "@mora/chart-export";
import type { ExportFormat, Format, Id, Piece, Project } from "@mora/core";
import { nextFrame, reformat } from "@mora/design-system";

import { exportOptions } from "./export-files";
import { readCanvasImage } from "./image-import";
import { isOpen, journalOf, notifyEditor } from "./journals";
import {
  addPiece,
  type PieceEdit,
  piecesKey,
  piecesScope,
  removePiece,
  updatePiece,
} from "./piece-edits";
import { nameOf, newName } from "./piece-names";
import { useFormatLabel } from "./piece-tools";
import { contextOf, identity, preview, thumbnail, withDraft } from "./preview";
import { tokensOfDraft } from "./themes";
import { useExport } from "./use-export";

const styleOf = async (project: Project) =>
  withDraft(
    await identity(project),
    tokensOfDraft(project.themeDraft, project.theme),
  );

/**
 * Changes to the pieces of any project from outside its editor. They go in its
 * journal, in order with those of the user, so an open canvas shows them at
 * once and they are undone like any other.
 */
export const usePieceActions = () => {
  const { t } = useTranslation();
  const client = useQueryClient();
  const engine = useDataEngine();
  const preferences = usePreferences();
  const describe = useFormatLabel();
  const { mutateAsync: writeFiles } = useExport();

  const contextsFor = async (project: Project) => {
    const [datasets, style] = await Promise.all([
      (await getDatabase()).datasets.listByProject(project.id),
      styleOf(project),
    ]);
    return (piece: Piece) =>
      contextOf(piece, project, datasets, engine, preferences, style);
  };

  /** An open editor already does it. Otherwise, the list would show the old one. */
  const drawThumbnail = async (projectId: Id) => {
    const db = await getDatabase();
    const project = await db.projects.get(projectId);
    if (!project || isOpen(projectId)) return;
    const pieces = await db.pieces.listByProject(projectId);
    const contextFor = await contextsFor(project);
    // One that cannot be drawn leaves the project without a picture, as in the editor.
    const drawings = await Promise.all(
      pieces.map((piece) => preview(piece, contextFor(piece))),
    ).catch(() => []);
    const urls = drawings.map(({ url }) => url);
    const svg = urls.length > 0 ? await thumbnail(pieces, urls) : null;
    await db.projects.saveThumbnail(projectId, svg);
    await client.invalidateQueries({ queryKey: [...projectsKey, "list"] });
  };

  const run = async (projectId: Id, edit: PieceEdit) => {
    // Not `useDataMutation`: the order to wait for depends on the project.
    const id = await new MutationObserver(client, {
      scope: { id: piecesScope(projectId) },
      mutationFn: async () => {
        const { selection, command } = await edit(await getDatabase());
        journalOf(projectId).record(command);
        return selection;
      },
    }).mutate();
    await Promise.all(
      [piecesKey(projectId), projectsKey].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
    notifyEditor(projectId);
    // Only a picture: the change is already done.
    new MutationObserver(client, {
      scope: { id: `thumbnail-${projectId}` },
      mutationFn: () => drawThumbnail(projectId),
    })
      .mutate()
      .catch(console.error);
    return id;
  };

  const runAndRead = async (projectId: Id, edit: PieceEdit) => {
    const id = await run(projectId, edit);
    const piece = id && (await (await getDatabase()).pieces.get(id));
    if (!piece) throw new Error("Missing piece");
    return piece;
  };

  return {
    isOpen,

    create: ({
      projectId,
      name,
      format,
      content,
    }: Pick<Piece, "projectId" | "name" | "content" | "format">) =>
      runAndRead(projectId, async (db) => {
        const pieces = await db.pieces.listByProject(projectId);
        const { width, height, ...place } = nextFrame(pieces);
        const draft = {
          projectId,
          name: name ?? newName({ content, format }, pieces, t),
          format: { kind: "x" } as const,
          frame: { ...place, width, height },
          content,
        };
        // It only reads the format, the frame and the content.
        const sized = reformat(
          { ...draft, id: "", createdAt: "", updatedAt: "" },
          format,
        );
        return addPiece({ ...draft, format, frame: sized.frame })(db);
      }),

    update: (
      { id, projectId }: Piece,
      {
        name,
        format,
        content,
      }: {
        name?: string;
        format?: Format;
        content?: (current: Piece["content"]) => Piece["content"];
      },
    ) =>
      runAndRead(
        projectId,
        updatePiece(id, (current) => {
          const changed = {
            ...current,
            name: name ?? current.name,
            content: content ? content(current.content) : current.content,
          };
          return format ? reformat(changed, format) : changed;
        }),
      ),

    remove: async ({ id, projectId }: Piece) => {
      await run(projectId, removePiece(id));
    },

    /** What a report takes from its project. */
    reportStyle: async (project: Project) => {
      const { theme, brand, source } = await styleOf(project);
      const stored = project.brandId
        ? await (await getDatabase()).brands.get(project.brandId)
        : null;
      const logo =
        stored?.logoId && brand?.logo
          ? { imageId: stored.logoId, size: brand.logo.size }
          : null;
      return {
        tokens: theme.tokens,
        brand: brand && { name: brand.name, logo },
        source,
      };
    },

    /** Stores the bytes of an image as if the user had chosen it. */
    addImage: async (bytes: ArrayBuffer, name: string) => {
      const isPng = new Uint8Array(bytes)[0] === 0x89;
      const file = new File([bytes], name, {
        type: isPng ? "image/png" : "image/jpeg",
      });
      const image = await readCanvasImage(file, t("data.importing", { name }));
      return (await (await getDatabase()).images.create(image)).id;
    },

    /** Writes pieces to files with their toast. It never replaces one. */
    exportPieces: async ({
      project,
      pieces,
      format,
      folder,
    }: {
      project: Project;
      pieces: readonly Piece[];
      format: ExportFormat;
      folder: string;
    }) => {
      const names = exportNames(
        pieces.map((piece) => ({
          title: nameOf(piece, t),
          place: describe(piece.format).name,
        })),
      );
      const contextFor = await contextsFor(project);
      const options = exportOptions[format];
      const { files } = await writeFiles({
        id: crypto.randomUUID(),
        folder,
        formats: null,
        jobs: pieces.map((piece, index) => ({
          ...options,
          piece,
          name: `${names[index]?.fileName ?? piece.id}.${options.format}`,
          context: () => contextFor(piece),
        })),
      });
      return files;
    },
  };
};
