import type { Format, Size } from "@mora/core";

/** How the parts of a piece are arranged in a format. */
export interface Layout {
  /** Pixels of the finished piece. */
  size: Size;
  /**
   * Pixels of each unit. Texts and spaces always have the same units, so this
   * is what makes them larger where the piece is seen smaller.
   */
  scale: number;
  /** Size of the title of a chart, in units. */
  titleSize: number;
}

const FIXED = {
  x: { size: { width: 1600, height: 900 }, scale: 1.76, titleSize: 25 },
  linkedin: { size: { width: 1200, height: 627 }, scale: 1.32, titleSize: 25 },
  instagram: { size: { width: 1080, height: 1350 }, scale: 2.2, titleSize: 28 },
  // A4 at 150 dots per inch.
  a4: { size: { width: 1240, height: 1754 }, scale: 2, titleSize: 25 },
} as const satisfies Record<Exclude<Format["kind"], "custom">, Layout>;

/** Side of a square piece whose units are pixels. */
const REFERENCE = 600;
/** A piece narrower than this, in units, would break its title word by word. */
const MIN_WIDTH = 320;

/** The size of a format and how its parts are arranged. */
export const layoutOf = (format: Format): Layout => {
  if (format.kind !== "custom") return FIXED[format.kind];
  const { width, height } = format.size;
  return {
    size: format.size,
    scale: Math.min(Math.sqrt(width * height) / REFERENCE, width / MIN_WIDTH),
    titleSize: 25,
  };
};
