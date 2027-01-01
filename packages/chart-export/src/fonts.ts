import { z } from "zod";

/** Vite inlines the editor assets. Keep this package independent of its loader. */
export type Faces = Record<
  "DM Sans Variable" | "Manrope Variable" | "Source Serif 4 Variable",
  string
>;

const font = z.string().regex(/^data:[\w.+/-]+;base64,[a-zA-Z0-9+/]+=*$/);

/** Include only the fonts referenced by this drawing. */
export function embedFonts(svg: string, faces: Faces) {
  const rules = Object.entries(faces)
    .filter(([name]) => svg.includes(name))
    .map(
      ([name, url]) =>
        `@font-face{font-family:'${name}';font-weight:100 900;src:url('${font.parse(url)}') format('woff2')}`,
    )
    .join("");
  return svg.replace(">", () => `><style>${rules}</style>`);
}
