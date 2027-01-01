import dm from "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?inline";
import manrope from "@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?inline";
import serif from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2?inline";

const faces = {
  "DM Sans Variable": dm,
  "Manrope Variable": manrope,
  "Source Serif 4 Variable": serif,
};

/** SVG images are isolated documents, so include the local fonts they use. */
export function displaySvg(svg: string) {
  const rules = Object.entries(faces)
    .filter(([name]) => svg.includes(name))
    .map(
      ([name, url]) =>
        `@font-face{font-family:'${name}';font-weight:100 900;src:url('${url}') format('woff2')}`,
    )
    .join("");
  return (
    "data:image/svg+xml," +
    encodeURIComponent(svg.replace(">", () => `><style>${rules}</style>`))
  );
}
