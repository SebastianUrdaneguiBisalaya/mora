import type { Id, Piece } from "@mora/core";
import type { Database, Draft } from "@mora/database";
import type { Command } from "@mora/design-system";

/** A change to the project. Without a command, there was nothing to do. */
export type Edit = (
  db: Database,
) => Promise<{ command: Command | null; selection: string | null }>;

/** An edit of a piece always has something to undo. */
export type PieceEdit = (
  db: Database,
) => Promise<{ command: Command; selection: string | null }>;

/** Query of the pieces of a project. */
export const piecesKey = (projectId: Id) => ["pieces", projectId] as const;

/** Changes to the pieces of a project wait for each other, whoever asks for them. */
export const piecesScope = (projectId: Id) => `pieces-${projectId}`;

const remove = (db: Database, id: Id) => async () => {
  await db.pieces.delete(id);
  return null;
};
const restore = (db: Database, id: Id) => async () => {
  await db.pieces.restore(id);
  return id;
};

export const addPiece =
  (draft: Draft<Piece>): PieceEdit =>
  async (db) => {
    const { id } = await db.pieces.create(draft);
    return {
      selection: id,
      command: { undo: remove(db, id), redo: restore(db, id) },
    };
  };

export const updatePiece =
  (id: Id, change: (piece: Piece) => Piece): PieceEdit =>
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

export const removePiece =
  (id: Id): PieceEdit =>
  async (db) => {
    const command = { undo: restore(db, id), redo: remove(db, id) };
    return { selection: await command.redo(), command };
  };
