import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { createStore, useStore } from "zustand";

import { projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import { copyName } from "#utils/copy-name";
import type { ChartContent, Piece, Project, ThemeDraft } from "@mora/core";
import type { Database, Draft } from "@mora/database";
import {
  type Command,
  createHistory,
  insertElement,
  nextFrame,
} from "@mora/design-system";

import { readCanvasImage } from "./image-import";
import { nameOf, newName } from "./piece-names";

type View = {
  selection: string | null;
  tool: "select" | "text" | "format" | "image" | "shape" | "chart";
  zoom: number;
  /** Goes up when a piece changes outside the panel, which then starts again. */
  revision: number;
  /** That of the project, here at once so the canvas and the panel agree. */
  draft: ThemeDraft | null;
};
/** A change to the project. Without a command, there was nothing to do. */
export type Edit = (
  db: Database,
) => Promise<{ command: Command | null; selection: string | null }>;
type Action =
  | {
      write: Edit;
      message:
        | "created"
        | "deleted"
        | "updated"
        | "duplicated"
        | "themeApplied"
        | "themeCreated"
        | "themeUpdated"
        | "themeRenamed"
        | "themeDuplicated"
        | "themeDeleted"
        | null;
      /** Field of the panel that changes. What is typed in it is undone at once. */
      field?: string;
    }
  | "undo"
  | "redo";

const remove = (db: Database, id: string) => async () => {
  await db.pieces.delete(id);
  return null;
};
const restore = (db: Database, id: string) => async () => {
  await db.pieces.restore(id);
  return id;
};
/** An edit of a piece always has something to undo. */
type PieceEdit = (
  db: Database,
) => Promise<{ command: Command; selection: string | null }>;
const add =
  (draft: Draft<Piece>): PieceEdit =>
  async (db) => {
    const { id } = await db.pieces.create(draft);
    return {
      selection: id,
      command: { undo: remove(db, id), redo: restore(db, id) },
    };
  };
const update =
  (id: string, change: (piece: Piece) => Piece): PieceEdit =>
  async (db) => {
    const previous = await db.pieces.get(id);
    if (!previous) throw new Error("Missing piece");
    const save =
      ({ name, frame, format, content }: Piece) =>
      async () => {
        await db.pieces.update(id, { name, frame, format, content });
        return id;
      };
    const command = { undo: save(previous), redo: save(change(previous)) };
    return { selection: await command.redo(), command };
  };

/** Each mounted project owns a view and a serialized journal of successful writes. */
export function useEditor({ id: projectId, themeDraft }: Project) {
  const { t } = useTranslation();
  const [store] = useState(() =>
    createStore<View>(() => ({
      selection: null,
      tool: "select",
      zoom: 1,
      revision: 0,
      draft: themeDraft,
    })),
  );
  const view = useStore(store);
  const [history] = useState(createHistory);
  const key = ["pieces", projectId];
  const { data: pieces } = useSuspenseQuery({
    queryKey: key,
    queryFn: async () => (await getDatabase()).pieces.listByProject(projectId),
  });
  const single = pieces.length === 1 && pieces[0]?.content.kind === "chart";
  const selected = single
    ? pieces[0]
    : pieces.find((p) => p.id === view.selection);
  const mutation = useDataMutation({
    scope: "pieces-" + projectId,
    invalidates: [key, projectsKey],
    mutationFn: async (action: Action) => {
      if (typeof action === "string") return history[action]();
      const { selection, command } = await action.write(await getDatabase());
      if (command) history.record(command, action.field);
      return command ? selection : undefined;
    },
    result: (selection, action) => {
      const isField = typeof action !== "string" && action.field !== undefined;
      // The user may already be in another piece when the field is saved.
      if (selection !== undefined && !isField)
        store.setState(({ revision }) => ({
          selection,
          tool: "select",
          revision: revision + 1,
        }));
      return typeof action === "string" ||
        !action.message ||
        selection === undefined
        ? null
        : { title: t(`editor.${action.message}`) };
    },
  });
  const run = (
    write: Edit,
    message: Exclude<Action, string>["message"] = "updated",
    field?: string,
  ) => mutation.mutate({ write, message, field });
  function create(content: Piece["content"]): PieceEdit {
    const piece = { format: { kind: "x" }, content } as const;
    return add({
      ...piece,
      projectId,
      name: newName(piece, pieces, t),
      frame: nextFrame(pieces),
    });
  }
  function append(
    item: Parameters<typeof insertElement>[1],
    piece = selected,
  ): PieceEdit {
    if (piece?.content.kind === "composition")
      return update(piece.id, (current) => ({
        ...current,
        content: insertElement(current, item),
      }));
    return create(insertElement(undefined, item));
  }
  return {
    pieces,
    single,
    selected,
    view,
    setView: store.setState,
    /** The view at this moment, for changes that waited for others. */
    getView: store.getState,
    run,
    history,
    state: mutation.isPending
      ? ("saving" as const)
      : mutation.isError
        ? ("unsaved" as const)
        : ("saved" as const),
    undo: () => mutation.mutate("undo"),
    redo: () => mutation.mutate("redo"),
    change: (piece: Piece, change: (current: Piece) => Piece, quiet = false) =>
      run(update(piece.id, change), quiet ? null : "updated"),
    /** An edit from the panel, without a toast: the piece already shows it. */
    edit: (piece: Piece, field: string, changes: Partial<ChartContent>) =>
      run(
        update(piece.id, (current) =>
          current.content.kind === "chart"
            ? { ...current, content: { ...current.content, ...changes } }
            : current,
        ),
        null,
        `${piece.id} ${field}`,
      ),
    duplicate: () => {
      if (selected)
        run(
          add({
            projectId,
            name: copyName(nameOf(selected, t), (name) =>
              t("projects.copyName", { name }),
            ),
            format: selected.format,
            content: selected.content,
            frame: nextFrame(pieces, selected),
          }),
          "duplicated",
        );
    },
    deletePiece: () => {
      if (selected)
        run(async (db) => {
          const command = {
            undo: restore(db, selected.id),
            redo: remove(db, selected.id),
          };
          return { selection: await command.redo(), command };
        }, "deleted");
    },
    create: (content: Piece["content"]) => run(create(content), "created"),
    rename: (piece: Piece, name: string) =>
      run(update(piece.id, (current) => ({ ...current, name }))),
    append: (item: Parameters<typeof insertElement>[1]) =>
      run(append(item), "created"),
    image: (file: File) =>
      run(async (db) => {
        const image = await db.images.create(
          await readCanvasImage(file, t("data.importing", { name: file.name })),
        );
        try {
          const edit = await append({
            kind: "image",
            imageId: image.id,
            alternativeText: file.name,
          })(db);
          return {
            ...edit,
            command: {
              undo: async () => {
                const id = await edit.command.undo();
                await db.images.delete(image.id);
                return id;
              },
              redo: async () => {
                await db.images.restore(image.id);
                return edit.command.redo();
              },
            },
          };
        } catch (error) {
          await db.images.delete(image.id);
          throw error;
        }
      }, "created"),
  };
}

/** Shared actions for the header, tools and canvas. */
export type Editor = ReturnType<typeof useEditor>;
