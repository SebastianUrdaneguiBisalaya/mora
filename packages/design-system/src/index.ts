/** Editorial composition: formats, text blocks, annotations and branding. */
export type { PieceBrand, PieceImage } from "./chart-block";
export {
  composePiece,
  type ComposedChart,
  type ComposedPiece,
  type PieceContext,
} from "./compose";
export { type Layout, layoutOf } from "./formats";
export { findMark, type PlacedNote } from "./notes";
export { arrangeReport, type ReportContent } from "./report";
export { createHistory, type Command } from "./history";
export {
  alternatives,
  firstChart,
  reformat,
  resized,
  insertElement,
  nextFrame,
  pieceBounds,
} from "./pieces";
