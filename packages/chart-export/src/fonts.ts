import { z } from "zod";

/** A font that a drawing can carry. */
export interface Face {
  /** As the drawing names it. */
  family: string;
  /** Weights it is used for, from the first to the last. */
  weights: readonly [number, number];
  /** Its content, as a `data:` address. */
  url: string;
  /** Whether the native exporter also has it, so it does not need to travel. */
  isBundled: boolean;
}

/** Vite inlines the editor assets. Keep this package independent of its loader. */
export type Faces = readonly Face[];

const font = z.string().regex(/^data:[\w.+/-]+;base64,[a-zA-Z0-9+/]+=*$/);

/** Weights of the texts of a drawing. The ones that do not say it have 400. */
const weightsIn = (svg: string) => [
  400,
  ...Array.from(
    svg.matchAll(/font(?:-weight)?\s*[=:]\s*["']?(bold|\d{3})\b/g),
    ([, weight]) => (weight === "bold" ? 700 : Number(weight)),
  ),
];

/** The fonts that a drawing uses. */
export const facesIn = (svg: string, faces: Faces): Face[] => {
  const used = [...new Set(weightsIn(svg))];
  return faces.filter(
    ({ family, weights: [from, to] }) =>
      svg.includes(family) &&
      used.some((weight) => weight >= from && weight <= to),
  );
};

/** Include only the fonts referenced by this drawing. */
export function embedFonts(svg: string, faces: Faces) {
  const rules = facesIn(svg, faces)
    .map(
      ({ family, weights, url }) =>
        `@font-face{font-family:'${family}';font-weight:${weights.join(" ")};src:url('${font.parse(url)}')}`,
    )
    .join("");
  return svg.replace(">", () => `><style>${rules}</style>`);
}
