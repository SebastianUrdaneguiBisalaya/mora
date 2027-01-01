import { withStyle } from "@mora/chart-themes";
import type { Frame, Id, Piece, PieceElement, Size } from "@mora/core";
import { loadTypefaces } from "@mora/visualization";

import {
  type ChartBlock,
  type ChartContext,
  drawChartBlock,
  insideReport,
  type PieceImage,
  wholePiece,
} from "./chart-block";
import { layoutOf } from "./formats";
import { textLook } from "./looks";
import { element } from "./svg";
import { drawText, wrapText } from "./text";

/** What is needed to draw a piece, apart from the piece itself. */
export interface PieceContext extends ChartContext {
  /** The images it uses, by id. One that is missing leaves its place empty. */
  images: Readonly<Record<Id, PieceImage>>;
}

/** A chart of a finished piece. Every frame is in pixels of the piece. */
export interface ComposedChart extends Omit<ChartBlock, "svg"> {
  /** `null` if the chart is the whole piece. */
  elementId: Id | null;
}

/** A finished piece, the same in the editor and in every export. */
export interface ComposedPiece {
  svg: string;
  size: Size;
  /** Pixels of each unit, in which the offset of a note is stored. */
  scale: number;
  charts: ComposedChart[];
}

const scaled = (frame: Frame, scale: number, from = { x: 0, y: 0 }): Frame => ({
  x: from.x + frame.x * scale,
  y: from.y + frame.y * scale,
  width: frame.width * scale,
  height: frame.height * scale,
});

const inPixels = (
  { plot, marks, notes, ...block }: ChartBlock,
  elementId: Id | null,
  scale: number,
  corner = { x: 0, y: 0 },
): ComposedChart => ({
  elementId,
  plot: scaled(plot, scale, corner),
  marks: marks.map(({ values, frame }) => ({
    values,
    frame: scaled(frame, scale, corner),
  })),
  notes: notes.map(({ id, frame, target }) => ({
    id,
    frame: scaled(frame, scale, corner),
    target: scaled(target, scale, corner),
  })),
  missingNotes: block.missingNotes,
  columns: block.columns,
  warnings: block.warnings,
  problems: block.problems,
});

/** Every typeface of the piece, which must be ready before measuring its texts. */
const typefacesOf = ({ content }: Piece, { theme }: PieceContext) => {
  const styles =
    content.kind === "chart"
      ? [content.style]
      : content.elements.flatMap((item) =>
          item.kind === "chart" ? [item.style] : [],
        );
  return [{}, ...styles].flatMap((style) => {
    const { titleFont, textFont } = withStyle(theme, style).tokens;
    return [titleFont, textFont];
  });
};

type Shape = Extract<PieceElement, { kind: "shape" }>;

const drawShape = ({ shape, color }: Shape, { x, y, width, height }: Frame) => {
  switch (shape) {
    case "rectangle":
      return element("rect", { x, y, width, height, fill: color });
    case "ellipse":
      return element("ellipse", {
        cx: x + width / 2,
        cy: y + height / 2,
        rx: width / 2,
        ry: height / 2,
        fill: color,
      });
    default:
      return element("line", {
        x1: x,
        y1: y,
        x2: x + width,
        y2: y + height,
        stroke: color,
        "stroke-width": 1.5,
        "stroke-linecap": "round",
      });
  }
};

/**
 * Turns a piece into one SVG of the size of its format.
 *
 * A chart that cannot be drawn leaves its room empty and says why in
 * `problems`. Any other failure is thrown.
 */
export const composePiece = async (
  piece: Piece,
  context: PieceContext,
): Promise<ComposedPiece> => {
  const { content } = piece;
  const { size, scale, titleSize } = layoutOf(piece.format);
  const units = { width: size.width / scale, height: size.height / scale };
  const { tokens } = context.theme;
  await loadTypefaces([...new Set(typefacesOf(piece, context))]);

  const finish = (
    drawing: string,
    title: string,
    charts: ComposedChart[],
  ): ComposedPiece => ({
    svg: element(
      "svg",
      {
        xmlns: "http://www.w3.org/2000/svg",
        "xmlns:xlink": "http://www.w3.org/1999/xlink",
        role: "img",
        "aria-label": title || undefined,
        width: size.width,
        height: size.height,
        // Not rounded: it must have exactly the shape of the piece.
        viewBox: `0 0 ${units.width} ${units.height}`,
      },
      drawing,
    ),
    size,
    scale,
    charts,
  });

  if (content.kind === "chart") {
    const { svg, ...block } = await drawChartBlock(
      content,
      units,
      wholePiece(titleSize),
      context,
      "c0-",
    );
    return finish(svg, content.title, [
      inPixels({ svg, ...block }, null, scale),
    ]);
  }

  const drawn = await Promise.all(
    content.elements.map(async (item, index) => {
      const frame = scaled(item.frame, 1 / scale);
      const { x, y, width, height } = frame;
      switch (item.kind) {
        case "chart": {
          const block = await drawChartBlock(
            item,
            frame,
            insideReport,
            context,
            `c${index}-`,
          );
          return {
            svg: element("g", { transform: `translate(${x} ${y})` }, block.svg),
            chart: inPixels(block, item.id, scale, item.frame),
          };
        }
        case "text":
          return {
            svg: drawText(
              wrapText(item.text, width, textLook(item.role, tokens)),
              x,
              y,
            ),
          };
        case "shape":
          return { svg: drawShape(item, frame) };
        default: {
          const image = context.images[item.imageId];
          return {
            svg: image
              ? element("image", {
                  x,
                  y,
                  width,
                  height,
                  href: image.url,
                  role: "img",
                  "aria-label": item.alternativeText || undefined,
                })
              : "",
          };
        }
      }
    }),
  );
  const title = content.elements.find(
    (item) => item.kind === "text" && item.role === "title",
  );
  return finish(
    element("rect", { ...units, fill: tokens.background }) +
      drawn.map(({ svg }) => svg).join(""),
    title?.kind === "text" ? title.text : "",
    drawn.flatMap(({ chart }) => (chart ? [chart] : [])),
  );
};
