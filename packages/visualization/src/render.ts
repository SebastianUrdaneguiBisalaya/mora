import {
  assembleVegaLite,
  injectCanvasFurnitureSVG,
  readCanvasFurniture,
  readCanvasPatterns,
  withBundledBoundaries,
} from "flint-chart";
import type {
  ChartAssemblyInput,
  ChartWarning as FlintWarning,
} from "flint-chart/core";
import type { TFunction } from "i18next";
import { type Loader, loader as createLoader, parse, View } from "vega";
import { expressionInterpreter } from "vega-interpreter";
import { compile, type TopLevelSpec } from "vega-lite";

import { type ChartTheme, moraThemes } from "@mora/chart-themes";
import type { Chart, Frame, Language, Size, ThemeTokens } from "@mora/core";
import { createFormatter, createTranslator } from "@mora/i18n";

import { isDrawable, isECharts } from "./chart-specs";
import { addLine } from "./combined";
import { cropMap } from "./crop-map";
import { centerMap, withoutEmptyLegend } from "./empty-map";
import { assigned, checkChart, columnNameOf } from "./encodings";
import {
  type ChartData,
  type DrawableChart,
  drawableRows,
  restoreTitles,
  toFlintInput,
} from "./flint-input";
import {
  chartLocale,
  type ChartPreferences,
  displayCell,
  localizeFormats,
} from "./formats";
import { type ChartMark, type FieldReader, marksOf } from "./marks";
import { ownMapId } from "./places";
import { ChartError } from "./problems";
import { simplifyMap } from "./simplify";
import { loadTypefaces, shareTextWidths } from "./text-width";
import { type ChartWarning, toWarnings } from "./warnings";
import { translateSpec } from "./words";

/** A chart as a static SVG of the size that was asked for. */
export interface RenderedChart {
  svg: string;
  /** Room the drawing takes inside that size. The rest is empty. */
  drawn: Frame;
  /** Where the data is, to anchor notes to it. */
  marks: ChartMark[];
  warnings: ChartWarning[];
}

shareTextWidths();

/** Times a chart is laid out again because it came out larger than asked. */
const MAX_ATTEMPTS = 3;
/** A chart this close to its size is only scaled. */
const NEARLY = 1.02;

const translators = new Map<Language, TFunction>();
const translatorOf = (language: Language): TFunction => {
  const known = translators.get(language);
  if (known) return known;
  const translator = createTranslator();
  // The texts are in memory, so it is ready when `init` returns.
  void translator.init({ lng: language, initAsync: false });
  translators.set(language, translator.t);
  return translator.t;
};

/** Serves the boundaries that come with the app. Nothing is ever downloaded. */
const offlineLoader = (): Loader =>
  withBundledBoundaries({
    ...createLoader(),
    load: (uri: string) =>
      Promise.reject(new Error(`Charts cannot load ${uri}`)),
  });

/** A chart as it came out, of any size. */
interface Drawing {
  svg: string;
  marks: ChartMark[];
}

/** Vega moves everything to leave room for what is around the plot. */
const ORIGIN = /<g [^>]*transform="translate\(([-\d.]+),([-\d.]+)\)"/;

const drawSpec = async (
  spec: TopLevelSpec,
  preferences: ChartPreferences,
  readers: readonly FieldReader[],
): Promise<Drawing> => {
  const errors: unknown[] = [];
  const ignore = () => logger;
  const logger = {
    level: () => 0,
    error: (...messages: unknown[]) => {
      errors.push(...messages);
      return logger;
    },
    warn: ignore,
    info: ignore,
    debug: ignore,
  };
  // With `ast` and the interpreter, Vega does not need `eval`, which the CSP forbids.
  const runtime = parse(compile(spec, { logger }).spec, {}, { ast: true });
  const view = new View(runtime, {
    renderer: "none",
    expr: expressionInterpreter,
    loader: offlineLoader(),
    locale: chartLocale(preferences),
    logger,
  });
  try {
    view.locale(localizeFormats(view.locale(), preferences));
    await view.runAsync();
    const svg = await view.toSVG();
    if (errors.length > 0)
      throw new Error("Vega could not draw the chart", { cause: errors[0] });
    const [, x = 0, y = 0] = (ORIGIN.exec(svg) ?? []).map(Number);
    return { svg, marks: marksOf(view.scenegraph(), readers, { x, y }) };
  } finally {
    view.finalize();
  }
};

const ROOT = /<svg[^>]*>/;

/** Size of the drawing, which Vega writes in the first tag. */
const sizeOf = (svg: string): Size => {
  const root = ROOT.exec(svg)?.[0] ?? "";
  const read = (name: string) =>
    Number(new RegExp(` ${name}="([\\d.]+)"`).exec(root)?.[1]);
  return { width: read("width"), height: read("height") };
};

/** Gives the drawing the exact size. Its content is centered, and only shrinks. */
const fit = (
  { svg, marks }: Drawing,
  size: Size,
): Pick<RenderedChart, "svg" | "drawn" | "marks"> => {
  const drawn = sizeOf(svg);
  const width = Math.max(drawn.width, size.width);
  const height = Math.max(drawn.height, size.height);
  const x = (drawn.width - width) / 2;
  const y = (drawn.height - height) / 2;
  // As browsers do with a `viewBox` of another shape.
  const scale = Math.min(size.width / width, size.height / height);
  const left = (size.width - width * scale) / 2 - x * scale;
  const top = (size.height - height * scale) / 2 - y * scale;
  const place = (frame: Frame): Frame => ({
    x: left + frame.x * scale,
    y: top + frame.y * scale,
    width: frame.width * scale,
    height: frame.height * scale,
  });
  return {
    svg: svg.replace(ROOT, (root) =>
      root
        .replace(/ width="[^"]*"/, ` width="${size.width}"`)
        .replace(/ height="[^"]*"/, ` height="${size.height}"`)
        .replace(
          / viewBox="[^"]*"/,
          ` viewBox="${[x, y, width, height].join(" ")}"`,
        ),
    ),
    drawn: place({ x: 0, y: 0, ...drawn }),
    marks: marks.map(({ values, frame }) => ({ values, frame: place(frame) })),
  };
};

const draw = async (
  input: ChartAssemblyInput,
  chart: DrawableChart,
  preferences: ChartPreferences,
  ownTexts: ReadonlySet<string>,
  readers: readonly FieldReader[],
  tokens: ThemeTokens,
  center: number | null,
): Promise<Drawing & { warnings: FlintWarning[] }> => {
  const t = translatorOf(preferences.language);
  const { _warnings: warnings = [], ...flat } = assembleVegaLite(input);
  const centered = centerMap(flat, center);
  const { width, height } = input.chart_spec.baseSize ?? {
    width: 1,
    height: 1,
  };
  const assembled =
    chart.type === "choropleth" && chart.options["onlyWithData"] === true
      ? cropMap(centered, width / height)
      : centered;
  const drawable =
    chart.type === "choropleth"
      ? withoutEmptyLegend(assembled)
      : chart.type === "combined"
        ? addLine(assembled, chart, readers, tokens)
        : assembled;
  const spec = translateSpec(drawable, {
    type: chart.type,
    t,
    preferences,
    ownTexts,
  });
  const { svg, marks } = await drawSpec(
    // Flint's specification is valid, but it does not have a type.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    spec as unknown as TopLevelSpec,
    preferences,
    readers,
  );
  return {
    svg: injectCanvasFurnitureSVG(
      svg,
      readCanvasFurniture(spec),
      readCanvasPatterns(spec),
    ),
    marks,
    warnings,
  };
};

/**
 * Draws a chart. `data` is the result of running `chartSteps` after the steps
 * of the project.
 *
 * `theme` comes from `resolveTheme`. It changes the look, never the data or the
 * type of the chart.
 *
 * Throws a `ChartError` if a column is missing or does not fit.
 */
export const renderChart = async (
  chart: Chart,
  data: ChartData,
  size: Size,
  preferences: ChartPreferences,
  theme: ChartTheme = { library: null, tokens: moraThemes.editorial },
): Promise<RenderedChart> => {
  const { type } = chart;
  if (!isDrawable(type)) throw new ChartError([{ reason: "unsupported-type" }]);
  // The data is already calculated, so each encoding names its final column.
  const calculated: DrawableChart = {
    ...chart,
    type,
    encodings: Object.fromEntries(
      assigned(chart).map(([channel, encoding]) => [
        channel,
        { column: columnNameOf(encoding), aggregation: null },
      ]),
    ),
  };
  const problems = checkChart(calculated, data.columns);
  if (problems.length > 0) throw new ChartError(problems);
  const needsMap = ownMapId(chart) !== null;
  const map = needsMap ? data.map : null;
  if (needsMap && !map) throw new ChartError([{ reason: "missing-map" }]);
  const center = map?.shapes.center ?? null;

  const t = translatorOf(preferences.language);
  const formatter = createFormatter({ ...preferences, timeZone: "UTC" });
  const titles = Object.fromEntries(
    assigned(chart).flatMap(([, encoding]) => {
      const { aggregation, column } = encoding;
      // The sum of the sales is still the sales.
      const title =
        aggregation === null || aggregation === "sum"
          ? column
          : t("steps.aggregateName", {
              aggregation: t(`steps.aggregations.${aggregation}`),
              column,
            });
      return [[columnNameOf(encoding), title]];
    }),
  );
  const rows = drawableRows(calculated, data);
  if (rows.length === 0) throw new ChartError([{ reason: "no-data" }]);
  const ownTexts = new Set(
    [
      ...data.columns.map(({ name }) => titles[name] ?? name),
      ...data.rows.flat(),
    ].filter((cell) => typeof cell === "string"),
  );

  await loadTypefaces([theme.tokens.titleFont, theme.tokens.textFont]);
  const prepared = await toFlintInput(
    calculated,
    { columns: data.columns, rows, titles, map },
    size,
    {
      language: preferences.language,
      boundaries: t("chart.boundaries"),
      empty: t("chart.empty"),
      rankedBy: (column) => t("chart.rankedBy", { column }),
      display: (cell, kind) => displayCell(cell, kind, formatter),
    },
    theme,
  );
  let { input } = prepared;
  const { readers } = prepared;
  if (isECharts(type)) {
    // It is large, so it is only loaded when one of its charts is drawn.
    const { drawECharts } = await import("./echarts");
    const { svg, marks, warnings } = drawECharts({
      chart: { ...calculated, type },
      input,
      readers,
      size,
      tokens: theme.tokens,
      formatter,
      t,
    });
    return {
      svg: restoreTitles(svg),
      drawn: { x: 0, y: 0, ...size },
      marks,
      warnings,
    };
  }
  let drawn = await draw(
    input,
    calculated,
    preferences,
    ownTexts,
    readers,
    theme.tokens,
    center,
  );
  for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { width, height } = sizeOf(drawn.svg);
    if (width <= size.width * NEARLY && height <= size.height * NEARLY) break;
    const asked = input.chart_spec.baseSize ?? size;
    const ratio = {
      width: Math.min(1, size.width / width),
      height: Math.min(1, size.height / height),
    };
    // Some charts get their height from their width, so both have to shrink.
    const least = Math.min(ratio.width, ratio.height);
    const isLast = attempt === MAX_ATTEMPTS - 1;
    const smaller = {
      width: Math.floor(asked.width * (isLast ? least : ratio.width)),
      height: Math.floor(asked.height * (isLast ? least : ratio.height)),
    };
    input = {
      ...input,
      chart_spec: {
        ...input.chart_spec,
        baseSize: smaller,
        canvasSize: smaller,
      },
    };
    // Each attempt depends on the size of the previous one.
    // oxlint-disable-next-line no-await-in-loop
    drawn = await draw(
      input,
      calculated,
      preferences,
      ownTexts,
      readers,
      theme.tokens,
      center,
    );
  }

  const isMap = type === "choropleth" || type === "point-map";
  const svg = isMap ? simplifyMap(drawn.svg, sizeOf(drawn.svg)) : drawn.svg;
  const fieldOf = (channel: string) => {
    const encoding = input.chart_spec.encodings[channel];
    return typeof encoding === "object" &&
      encoding !== null &&
      "field" in encoding &&
      typeof encoding.field === "string"
      ? encoding.field
      : undefined;
  };
  const fitted = fit({ svg, marks: drawn.marks }, size);
  return {
    ...fitted,
    svg: restoreTitles(fitted.svg),
    warnings: toWarnings(
      [...prepared.warnings, ...drawn.warnings],
      (field) => input.field_display_names?.[field],
      fieldOf,
      t,
    ),
  };
};
