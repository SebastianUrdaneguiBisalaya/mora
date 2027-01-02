import dm from "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?inline";
import manrope from "@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?inline";
import serif from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2?inline";

import { ownFaces } from "#lib/typefaces";
import { embedFonts, type Face, type Faces } from "@mora/chart-export/fonts";

/** Pass the same Vite assets to the editor and standalone documents. */
const included = Object.entries({
  "DM Sans Variable": dm,
  "Manrope Variable": manrope,
  "Source Serif 4 Variable": serif,
}).map(([family, url]): Face => ({
  family,
  weights: [100, 900],
  url,
  isBundled: true,
}));

/** Every typeface a drawing can have: the ones of the app and of the user. */
export const allFaces = (): Faces => [...included, ...ownFaces()];

/** SVG images are isolated documents, so include the local fonts they use. */
export function displaySvg(svg: string) {
  return (
    "data:image/svg+xml," + encodeURIComponent(embedFonts(svg, allFaces()))
  );
}
