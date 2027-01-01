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

/**
 * Makes Flint measure texts like Vega. Flint plans their room and Vega draws
 * them, and if each one measured by itself, words would overlap or be cut.
 */
export const shareTextWidths = (): void =>
  setTextMeasurer(
    (fontSize, font, fontWeight, fontStyle) => (text) =>
      textWidth(text, { fontSize, font, fontWeight, fontStyle }),
  );

/**
 * Waits for the typefaces of a theme. A browser only loads them when a page
 * uses them, and until then it would measure the texts with another one.
 */
export const loadTypefaces = async (
  names: readonly string[],
): Promise<void> => {
  // Out of a browser, like in the tests, there is nothing to load.
  if (typeof document === "undefined") return;
  await Promise.all(
    [400, 700].flatMap((weight) =>
      names.map((name) =>
        document.fonts.load(`${weight} 12px ${fontFamily(name)}`),
      ),
    ),
  );
};
