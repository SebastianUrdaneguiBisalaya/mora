import { setTextMeasurer } from "flint-chart";
import { textMetrics as vegaMetrics } from "vega";

import { fontFamily } from "@mora/chart-themes";

declare module "vega" {
  /** How Vega measures texts: with a canvas, or an estimate without one. Its types forget it. */
  export const textMetrics: {
    width: (style: TextStyle, text: string) => number;
  };
}

/** The font of a text, as Vega names its parts. */
export interface TextStyle {
  fontSize: number;
  font?: string;
  fontWeight?: string | number;
  fontStyle?: string;
}

/** Width in pixels that Vega will give to a text. */
export const textWidth = (text: string, style: TextStyle): number =>
  vegaMetrics.width(style, text);

/** Divides a word that does not fit in a line, like a long address. */
const breakWord = (
  word: string,
  width: number,
  widthOf: (text: string) => number,
): string[] => {
  const parts: string[] = [];
  let part = "";
  for (const character of word) {
    if (part && widthOf(part + character) > width) {
      parts.push(part);
      part = "";
    }
    part += character;
  }
  return [...parts, part];
};

/** Divides a text in lines that fit in a width. Nothing is ever cut. */
export const wrapLines = (
  text: string,
  width: number,
  widthOf: (text: string) => number,
): string[] =>
  text.split(/\r\n?|\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    // Not `\s`: a non-breaking space is there to keep two words together.
    for (const word of paragraph.split(/[ \t]+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word;
      if (widthOf(longer) <= width) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      const parts = breakWord(word, width, widthOf);
      line = parts.pop() ?? "";
      lines.push(...parts);
    }
    lines.push(line);
    return lines;
  });

/**
 * Makes Flint measure texts like Vega. Flint plans their room and Vega draws
 * them, and if each one measured by itself, words would overlap or be cut.
 */
export const shareTextWidths = (): void =>
  setTextMeasurer(
    (fontSize, font, fontWeight, fontStyle) => (text) =>
      textWidth(text, { fontSize, font, fontWeight, fontStyle }),
  );

/** Brings the typefaces that are not in the app, if it has any. */
let bringTypefaces: (names: readonly string[]) => Promise<void> = async () =>
  undefined;

/** Says where the typefaces of the user come from. They are brought when a drawing needs them. */
export const provideTypefaces = (bring: typeof bringTypefaces): void => {
  bringTypefaces = bring;
};

/**
 * Waits for the typefaces of a theme. A browser only loads them when a page
 * uses them, and until then it would measure the texts with another one.
 */
export const loadTypefaces = async (
  names: readonly string[],
): Promise<void> => {
  // Out of a browser, like in the tests, there is nothing to load.
  if (typeof document === "undefined") return;
  await bringTypefaces(names);
  await Promise.all(
    [400, 700].flatMap((weight) =>
      names.map((name) =>
        document.fonts.load(`${weight} 12px ${fontFamily(name)}`),
      ),
    ),
  );
};
