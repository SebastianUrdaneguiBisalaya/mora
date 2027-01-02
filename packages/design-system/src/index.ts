/** Editorial composition: formats, text blocks, annotations and branding. */
export type { PieceBrand, PieceImage } from "./chart-block";
export {
  composePiece,
  type ComposedChart,
  type ComposedPiece,
  type PieceContext,
} from "./compose";
export { type Layout, layoutOf } from "./formats";
export { anchorsOf, findMark, offsetFor, type PlacedNote } from "./notes";
export {
  type ArrangedReport,
  arrangeReport,
  fitText,
  type ReportContent,
} from "./report";
export { createHistory, type Command } from "./history";
export {
  encodeSvgBase64,
  MAX_SVG_BYTES,
  sanitizeSvg,
  type SvgDom,
  SvgError,
  type SvgErrorCode,
} from "./sanitize-svg";
export {
  reformat,
  resized,
  insertElement,
  nextFrame,
  pieceBounds,
} from "./pieces";

export { escape, element } from "./svg";
