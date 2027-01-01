import type {
  Chart,
  Column,
  Format,
  Frame,
  Piece,
  PieceElement,
} from "@mora/core";
import { checkChart } from "@mora/visualization";

import { layoutOf } from "./formats";

const types = ["bar", "line", "area", "scatter"] as const;

/** Keep existing channels when switching between compatible charts. */
export function alternatives(chart: Chart, columns: Column[]) {
  return types.filter(
    (type) => checkChart({ ...chart, type }, columns).length === 0,
  );
}

/** Prefer time series, then comparisons, counting categories without a measure. */
export function firstChart(
  datasetId: string,
  columns: Column[],
): Chart | undefined {
  const measure = columns.find(
    (c) => c.type === "number" || c.type === "percentage",
  );
  const x =
    columns.find((c) => c.type === "date") ??
    columns.find((c) => c.type === "text") ??
    columns.find((c) => c !== measure) ??
    measure;
  if (!x) return undefined;
  const chart: Chart = {
    datasetId,
    type: x.type === "date" ? "line" : "bar",
    options: {},
    encodings: {
      x: { column: x.name, aggregation: null },
      y:
        measure && measure !== x
          ? { column: measure.name, aggregation: null }
          : { column: x.name, aggregation: "count" },
    },
  };
  if (!checkChart(chart, columns).length) return chart;
  const type = alternatives(chart, columns)[0];
  return type ? { ...chart, type } : undefined;
}

/** Preserve relative element positions when changing paper dimensions. */
export function reformat(piece: Piece, format: Format, frame = piece.frame) {
  const previous = layoutOf(piece.format).size;
  const size = layoutOf(format).size;
  const sx = size.width / previous.width,
    sy = size.height / previous.height;
  const { content } = piece;
  return {
    ...piece,
    format,
    frame: { ...frame, height: (frame.width * size.height) / size.width },
    content:
      content.kind === "chart"
        ? content
        : {
            ...content,
            // Keep the previous elements intact for undo.
            elements: content.elements.map((item) => {
              const { x, y, width, height } = item.frame;
              return Object.assign({}, item, {
                frame: {
                  x: x * sx,
                  y: y * sy,
                  width: width * sx,
                  height: height * sy,
                },
              });
            }),
          },
  };
}

const pixels = (value: number) =>
  Math.max(1, Math.min(10000, Math.round(value)));

/** Custom pieces resize their paper too, within the stored pixel range. */
export function resized(piece: Piece, frame: Frame) {
  if (piece.format.kind !== "custom")
    return reformat(piece, piece.format, frame);
  const { size } = piece.format;
  return reformat(
    piece,
    {
      kind: "custom",
      size: {
        width: pixels((size.width * frame.width) / piece.frame.width),
        height: pixels((size.height * frame.height) / piece.frame.height),
      },
    },
    frame,
  );
}

/** Leave room between adjacent pieces, including for their handles. */
export function nextFrame(pieces: Piece[], source?: Piece): Frame {
  const frame = source?.frame ?? { x: 0, y: 0, width: 800, height: 450 };
  return {
    ...frame,
    x: pieces.reduce((x, p) => Math.max(x, p.frame.x + p.frame.width + 80), 0),
  };
}

type ElementDraft<T> = T extends PieceElement ? Omit<T, "id" | "frame"> : never;
/** Insert into an existing composition or start a new sheet. */
export function insertElement(
  piece: Piece | undefined,
  item: ElementDraft<PieceElement>,
): Piece["content"] {
  const elements =
    piece?.content.kind === "composition" ? piece.content.elements : [];
  const { width, height } = layoutOf(piece?.format ?? { kind: "x" }).size;
  const count = elements.length + 1;
  // Reflow sheets created with these tools, preserving hand-placed report elements.
  const slot = (index: number, total: number): Frame => {
    const columns = Math.ceil(Math.sqrt(total));
    const rows = Math.ceil(total / columns);
    const w = (width * 0.9) / columns,
      h = (height * 0.9) / rows;
    return {
      x: width * 0.05 + w * ((index % columns) + 0.05),
      y: height * 0.05 + h * (Math.floor(index / columns) + 0.05),
      width: w * 0.9,
      height: h * 0.9,
    };
  };
  const automatic = elements.every(({ frame }, i) => {
    const expected = slot(i, elements.length);
    return (
      Math.abs(frame.x - expected.x) < 0.01 &&
      Math.abs(frame.y - expected.y) < 0.01 &&
      Math.abs(frame.width - expected.width) < 0.01 &&
      Math.abs(frame.height - expected.height) < 0.01
    );
  });
  const previous = automatic
    ? elements.map((element, i) =>
        Object.assign({}, element, { frame: slot(i, count) }),
      )
    : elements;
  return {
    kind: "composition",
    elements: [
      ...previous,
      { ...item, id: crypto.randomUUID(), frame: slot(count - 1, count) },
    ],
  };
}

/** The thumbnail and the initial viewport must frame the same pieces. */
export function pieceBounds(pieces: Piece[]): Frame {
  const x = Math.min(...pieces.map((p) => p.frame.x)),
    y = Math.min(...pieces.map((p) => p.frame.y));
  const width = Math.max(...pieces.map((p) => p.frame.x + p.frame.width)) - x;
  const height = Math.max(...pieces.map((p) => p.frame.y + p.frame.height)) - y;
  return { x, y, width, height };
}
