import { setTextMeasurer } from "flint-chart";
import { textMetrics as vegaMetrics } from "vega";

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
