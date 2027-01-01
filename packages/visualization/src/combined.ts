import { contrast, MIN_CONTRAST } from "@mora/chart-themes";
import type { ThemeTokens } from "@mora/core";

import { columnNameOf } from "./encodings";
import type { DrawableChart } from "./flint-input";
import type { FieldReader } from "./marks";
import type { Json } from "./words";

type JsonObject = { [key: string]: Json };
const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const objectAt = (value: Json | undefined, key: string): JsonObject => {
  const inner = isObject(value) ? value[key] : undefined;
  return isObject(inner) ? inner : {};
};

/** With measures this many times apart, the small one would be a flat line. */
const FAR_APART = 10;

const CURVES: Record<string, string> = { smooth: "monotone", steps: "step" };

const most = ({ cells }: FieldReader) =>
  Math.max(0, ...[...cells.values()].map((cell) => Math.abs(Number(cell))));

const format = ({ type }: FieldReader) =>
  type === "percentage" ? ".0~%" : ",.12~g";

const isShown = (reader: FieldReader) => `isValid(datum['${reader.key}'])`;

/**
 * Adds to Flint's bars a line with another measure. Both share the axis if they
 * measure the same kind of thing, and each one has its own if they do not,
 * unless the user chose.
 */
export const addLine = (
  spec: Json,
  { encodings, options }: DrawableChart,
  readers: readonly FieldReader[],
  { seriesColors, textColor, background, lineWidth }: ThemeTokens,
): Json => {
  const readerOf = (channel: "y" | "y2") => {
    const encoding = encodings[channel];
    return readers.find(
      ({ column }) => encoding && column === columnNameOf(encoding),
    );
  };
  const [bars, line] = [readerOf("y"), readerOf("y2")];
  if (!isObject(spec) || !bars || !line) return spec;

  const layers = Array.isArray(spec.layer) ? spec.layer : [];
  const barLayer =
    layers.find((layer) => objectAt(layer, "mark").type === "bar") ?? spec;
  const encoding = objectAt(barLayer, "encoding");
  const x = encoding.x ?? null;

  const [barMost, lineMost] = [most(bars), most(line)];
  const isTwo =
    typeof options.secondAxis === "boolean"
      ? options.secondAxis
      : bars.type !== line.type ||
        Math.max(barMost, lineMost) >
          FAR_APART * Math.max(Math.min(barMost, lineMost), Number.MIN_VALUE);

  const [barColor = textColor, lineColor = textColor] = seriesColors;
  const isReadable = (color: string) =>
    contrast(color, background) >= MIN_CONTRAST.text;
  // The name of each axis has the color of its marks. If it could not be read,
  // or there is a single axis, a legend says it.
  const hasLegend = !isTwo || ![barColor, lineColor].every(isReadable);
  const measure = (
    reader: FieldReader,
    color: string,
    axis: JsonObject,
  ): JsonObject => ({
    field: reader.key,
    type: "quantitative",
    // Flint's limits only count the bars, and the line can be higher.
    scale: { zero: true, nice: true },
    axis: {
      format: format(reader),
      labels: true,
      tickCount: 6,
      // With one axis, it would only name one of the two.
      title: isTwo ? reader.title : null,
      titleColor: isReadable(color) ? color : textColor,
      ...axis,
    },
  });
  const nameOf = (reader: FieldReader) =>
    // The same column twice would be one color.
    reader === line && line.title === bars.title
      ? `${line.title} (2)`
      : reader.title;
  const color = (reader: FieldReader): Json => ({
    datum: nameOf(reader),
    type: "nominal",
    scale: {
      domain: [nameOf(bars), nameOf(line)],
      range: [barColor, lineColor],
    },
    legend: hasLegend
      ? { title: null, orient: "top", symbolType: "square" }
      : null,
  });
  const { layer: _, mark: __, encoding: ___, ...rest } = spec;
  return {
    ...rest,
    layer: [
      {
        transform: [{ filter: isShown(bars) }],
        mark: { ...objectAt(barLayer, "mark"), type: "bar" },
        encoding: {
          ...encoding,
          y: measure(bars, barColor, {}),
          color: color(bars),
        },
      },
      {
        mark: {
          type: "line",
          strokeWidth: lineWidth,
          interpolate: CURVES[String(options.curve)] ?? "linear",
          point: options.showPoints !== false && {
            filled: true,
            size: (lineWidth * 2.4) ** 2,
          },
        },
        encoding: {
          x,
          y: measure(
            line,
            lineColor,
            // A second grid would cross the first one.
            isTwo ? { orient: "right", grid: false } : {},
          ),
          color: color(line),
        },
      },
    ],
    ...(isTwo && { resolve: { scale: { y: "independent" } } }),
  };
};
