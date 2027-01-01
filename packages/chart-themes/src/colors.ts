import { colord, extend } from "colord";
import a11y from "colord/plugins/a11y";

import type { Color } from "@mora/core";

extend([a11y]);

/** Least contrast with the background that WCAG asks for. */
export const MIN_CONTRAST = { text: 4.5, series: 3 } as const;

/** Contrast between two colors, from 1 (the same) to 21 (black on white). */
export const contrast = (one: Color, other: Color): number =>
  colord(one).contrast(other);

/** `amount` of a color, from 0 to 1, over another one. */
export const mix = (color: Color, over: Color, amount: number): Color => {
  const [top, below] = [colord(color).toRgb(), colord(over).toRgb()];
  const blend = (a: number, b: number) => a * amount + b * (1 - amount);
  return colord({
    r: blend(top.r, below.r),
    g: blend(top.g, below.g),
    b: blend(top.b, below.b),
  }).toHex();
};
