import type { TFunction } from "i18next";

import { MAX_NAME } from "#utils/copy-name";
import type { Piece } from "@mora/core";

/** The title a piece without a name is known by, which is the one read first. */
const titleOf = ({ content }: Piece) => {
  if (content.kind === "chart") return content.title;
  const titles = content.elements.flatMap((item) =>
    item.kind === "text" && item.role === "title" ? [item.text] : [],
  );
  const charts = content.elements.flatMap((item) =>
    item.kind === "chart" ? [item.title] : [],
  );
  return [...titles, ...charts].find((text) => text.trim()) ?? "";
};

/** What a piece is, to name it. */
const kindOf = (
  { content, format }: Pick<Piece, "content" | "format">,
  t: TFunction,
): string => {
  if (content.kind === "chart") return t("editor.chart");
  return t(format.kind === "a4" ? "export.report" : "export.piece");
};

/** The name of a piece, or its title in those stored before names existed. */
export const nameOf = (piece: Piece, t: TFunction): string =>
  piece.name ??
  (titleOf(piece).replaceAll(/\s+/g, " ").trim().slice(0, MAX_NAME).trim() ||
    kindOf(piece, t));

/** A name for a new piece that no other one has, like "Chart 2". */
export const newName = (
  piece: Pick<Piece, "content" | "format">,
  pieces: readonly Piece[],
  t: TFunction,
): string => {
  const used = new Set(pieces.map((other) => nameOf(other, t)));
  const kind = kindOf(piece, t);
  let number = 1;
  while (used.has(`${kind} ${number}`)) number += 1;
  return `${kind} ${number}`;
};
