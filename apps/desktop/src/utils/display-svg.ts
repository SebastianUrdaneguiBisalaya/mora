import dm from "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?inline";
import manrope from "@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?inline";
import serif from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2?inline";

import { embedFonts, type Faces } from "@mora/chart-export/fonts";

/** Pass the same Vite assets to the editor and standalone documents. */
export const faces: Faces = {
  "DM Sans Variable": dm,
  "Manrope Variable": manrope,
  "Source Serif 4 Variable": serif,
};

/** SVG images are isolated documents, so include the local fonts they use. */
export function displaySvg(svg: string) {
  return "data:image/svg+xml," + encodeURIComponent(embedFonts(svg, faces));
}
