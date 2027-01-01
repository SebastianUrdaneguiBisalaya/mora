import { fontFamily } from "@mora/chart-themes";
import type { Color } from "@mora/core";
import { textWidth } from "@mora/visualization";

import { element, escape } from "./svg";

/** How a text looks. Sizes are in units of the layout. */
export interface TextLook {
  font: string;
  size: number;
  /** Height of a line, in times its size. */
  line: number;
  weight: 400 | 600;
  color: Color;
  /** Space between letters, in times its size. */
  spacing?: number;
  /** Makes its lines about as long as each other, instead of leaving a last word alone. */
  balanced?: boolean;
}

/** A text divided in lines. */
export interface TextBlock {
  lines: string[];
  width: number;
  height: number;
  look: TextLook;
}

const widthOf = (text: string, { font, size, weight, spacing = 0 }: TextLook) =>
  textWidth(text, {
    font: fontFamily(font),
    fontSize: size,
    fontWeight: weight,
  }) +
  Array.from(text).length * spacing * size;

/** Divides a word that does not fit in a line, like a long address. */
const breakWord = (word: string, width: number, look: TextLook): string[] => {
  const parts: string[] = [];
  let part = "";
  for (const character of word) {
    if (part && widthOf(part + character, look) > width) {
      parts.push(part);
      part = "";
    }
    part += character;
  }
  return [...parts, part];
};

const fill = (text: string, width: number, look: TextLook): string[] =>
  text.split(/\r\n?|\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    // Not `\s`: a non-breaking space is there to keep two words together.
    for (const word of paragraph.split(/[ \t]+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word;
      if (widthOf(longer, look) <= width) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      const parts = breakWord(word, width, look);
      line = parts.pop() ?? "";
      lines.push(...parts);
    }
    lines.push(line);
    return lines;
  });

/** Steps to find the narrowest width. Each one halves the error. */
const BALANCE_STEPS = 8;

/**
 * Divides a text in lines that fit in a width. It is never cut: what does not
 * fit goes on in the next line. An empty text has no lines.
 */
export const wrapText = (
  text: string,
  width: number,
  look: TextLook,
): TextBlock => {
  if (!text.trim()) return { lines: [], width: 0, height: 0, look };
  let lines = fill(text.trim(), width, look);
  if (look.balanced && lines.length > 1) {
    let [tooNarrow, enough] = [0, width];
    for (let step = 0; step < BALANCE_STEPS; step += 1) {
      const middle = (tooNarrow + enough) / 2;
      const narrower = fill(text.trim(), middle, look);
      if (narrower.length > lines.length) tooNarrow = middle;
      else {
        enough = middle;
        lines = narrower;
      }
    }
  }
  return {
    lines,
    width: Math.max(...lines.map((line) => widthOf(line, look))),
    height: lines.length * look.size * look.line,
    look,
  };
};

/** From the middle of a line to where its letters stand, in times their size. */
const BASELINE = 0.35;

/** Draws a text from its top left corner. `halo` separates it from what is behind. */
export const drawText = (
  { lines, look }: TextBlock,
  x: number,
  y: number,
  halo?: Color,
): string => {
  if (lines.length === 0) return "";
  const { font, size, line, weight, color, spacing } = look;
  return element(
    "text",
    {
      "font-family": fontFamily(font),
      "font-size": size,
      "font-weight": weight,
      "letter-spacing": spacing ? spacing * size : undefined,
      fill: color,
      ...(halo && {
        stroke: halo,
        "stroke-width": 4,
        "stroke-linejoin": "round",
        "paint-order": "stroke",
      }),
    },
    lines
      .map((text, index) =>
        element(
          "tspan",
          { x, y: y + (index + 0.5) * size * line + size * BASELINE },
          // An empty line between paragraphs still takes its place.
          escape(text) || " ",
        ),
      )
      .join(""),
  );
};
