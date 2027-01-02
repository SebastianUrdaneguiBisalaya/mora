import type {
  AgentActivity,
  Dataset,
  ExportFormat,
  Format,
  Id,
  Piece,
  Project,
  ThemeTokens,
} from "@mora/core";
import type { DataEngine } from "@mora/data-engine";
import type { Database } from "@mora/database";
import type { ReportContent } from "@mora/design-system";

/** A table to add to a project. */
export interface ImportRequest {
  projectId: Id;
  origin: { path: string; sheet: string | null } | { text: string };
  /** With `null`, the one of the file. */
  name: string | null;
}

/** A piece before having an id and a place on the canvas. */
export interface NewPiece extends Pick<
  Piece,
  "projectId" | "format" | "content"
> {
  /** With `null`, the app gives it one. */
  name: string | null;
}

/** Pieces of one project to write to files. */
export interface ExportRequest {
  project: Project;
  pieces: readonly Piece[];
  format: ExportFormat;
  folder: string;
}

/** A file that was asked for, and how it ended. */
export interface ExportedFile {
  name: string;
  status: string;
}

/** What a project gives to its reports. */
export interface ReportStyle {
  tokens: ThemeTokens;
  brand: ReportContent["brand"];
  /** Source line of the brand. Empty if there is none. */
  source: string;
}

/**
 * What the app does for the tools. Everything that changes something goes
 * through here, so the user sees it at once and can undo it.
 */
export interface AgentHost {
  database: () => Promise<Database>;
  engine: () => DataEngine;
  /** The name the user sees, also in the pieces that have none. */
  nameOf: (piece: Piece) => string;
  createProject: (name: string) => Promise<Project>;
  /** Fails with an `AgentError` if the table cannot be read. */
  importTable: (request: ImportRequest) => Promise<Dataset>;
  /** With the theme as the user sees it, even if it is not saved yet. */
  reportStyle: (project: Project) => Promise<ReportStyle>;
  /** Stores a PNG or JPEG of this computer. Fails with an `AgentError` if it is not one. */
  addImage: (path: string) => Promise<Id>;
  createPiece: (piece: NewPiece) => Promise<Piece>;
  updatePiece: (
    piece: Piece,
    changes: {
      name?: string;
      format?: Format;
      /** From what the piece has when its turn comes: the user may be editing it. */
      content?: (current: Piece["content"]) => Piece["content"];
    },
  ) => Promise<Piece>;
  deletePiece: (piece: Piece) => Promise<void>;
  /** Never replaces a file that is already there. */
  exportPieces: (request: ExportRequest) => Promise<readonly ExportedFile[]>;
  /** Tells the user what an agent did. */
  record: (activity: AgentActivity) => Promise<void>;
}
