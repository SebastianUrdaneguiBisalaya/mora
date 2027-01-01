import {
  type ChartAssemblyInput,
  resolveThemeSpec,
  THEME_PRESETS,
} from "flint-chart";

import {
  type ChartTheme,
  contrast,
  fontFamily,
  MIN_CONTRAST,
  mix,
} from "@mora/chart-themes";
import { type Color, colorSchema, type ThemeTokens } from "@mora/core";

type ThemeSpec = Exclude<NonNullable<ChartAssemblyInput["theme_spec"]>, string>;

const isDrawn = (rule: unknown): boolean =>
  typeof rule === "object" && rule !== null
    ? !("presence" in rule) || rule.presence !== "omit"
    : rule !== undefined && rule !== "omit";

/** The first typeface of a CSS list, without quotes. */
const firstFont = (family: string) =>
  (family.split(",")[0] ?? "").trim().replaceAll(/['"]/g, "");

/** Flint also accepts colors that Mora does not, like transparent ones. */
const toColor = (value: unknown, otherwise: Color): Color =>
  colorSchema.safeParse(value).data ?? otherwise;

/** What Mora's tokens say about a theme of Flint. The rest of it has no token. */
const tokensOf = (spec: ThemeSpec): ThemeTokens => {
  const { ink, type, structure, marks, geometry, legend } = spec;
  const background = toColor(
    ink?.surface?.canvas ?? ink?.surface?.plot,
    "#ffffff",
  );
  const textColor = toColor(ink?.text?.primary, "#171717");
  const [horizontal, vertical] = [
    isDrawn(structure?.grid?.measure),
    isDrawn(structure?.grid?.category),
  ];
  const headline = type?.headline?.family ?? "sans-serif";
  return {
    seriesColors: (ink?.series?.categorical ?? []).map((value) =>
      toColor(value, textColor),
    ),
    background,
    textColor,
    gridColor: toColor(ink?.structure?.grid, mix(textColor, background, 0.1)),
    titleFont: firstFont(headline),
    textFont: firstFont(type?.axisLabel?.family ?? headline),
    grid: horizontal
      ? vertical
        ? "both"
        : "horizontal"
      : vertical
        ? "vertical"
        : "none",
    lineWidth: marks?.strokeWeight ?? geometry?.line?.width ?? 2,
    directLabels: legend?.placement?.includes("seriesEnd") ?? false,
  };
};

/** Flint's themes, by key and in its order: their own name and their tokens. */
export const libraryThemes: Readonly<
  Record<string, { label: string; tokens: ThemeTokens }>
> = Object.fromEntries(
  Object.entries(THEME_PRESETS).map(([key, { label, spec }]) => [
    key,
    { label, tokens: tokensOf(spec) },
  ]),
);

/** From the lightest to the color itself, for values that go from less to more. */
const RAMP = [0.18, 0.38, 0.58, 0.8, 1];

/** Enough of the text color to read it, but less than the titles. */
const SECONDARY = 0.66;

/** What only Mora's own themes say, for any tokens. */
const MORA: ThemeSpec = {
  id: "mora",
  structure: {
    axis: {
      categorical: { ticks: "omit" },
      measure: {
        line: "omit",
        ticks: "omit",
        // Bars that say their value do not need an axis that says it again.
        suppressWhenValuesPrinted: true,
      },
    },
    baseline: "full",
  },
  marks: { cornerRadius: 2, strokeCap: "round", strokeJoin: "round" },
  annotation: { axisTitles: "whenAmbiguous" },
};

const typography = ({
  titleFont,
  textFont,
}: Partial<ThemeTokens>): NonNullable<ThemeSpec["type"]> => {
  const title = titleFont && { family: fontFamily(titleFont) };
  const text = textFont && { family: fontFamily(textFont) };
  return {
    ...(title && { headline: title, display: title }),
    ...(text && {
      deck: text,
      axisLabel: text,
      axisTitle: text,
      valueLabel: text,
      keyLabel: text,
      keyTitle: text,
      annotation: text,
      footnote: text,
    }),
  };
};

/** Writes only some tokens as Flint asks for them. `all` is the whole theme. */
const specOf = (changes: Partial<ThemeTokens>, all: ThemeTokens): ThemeSpec => {
  const { seriesColors, background, textColor, gridColor, grid } = changes;
  const secondary = mix(all.textColor, all.background, SECONDARY);
  const [single = all.textColor] = all.seriesColors;
  const ramp = {
    stops: RAMP.map((amount) => mix(single, all.background, amount)),
    space: "lab" as const,
  };
  return {
    ink: {
      ...(background && {
        surface: { source: "house", canvas: background, plot: background },
      }),
      ...((textColor ?? background) && {
        text: {
          primary: all.textColor,
          secondary,
          muted: secondary,
          inverse: all.background,
        },
      }),
      ...((textColor ?? background ?? gridColor) && {
        structure: {
          axis: secondary,
          zero: secondary,
          grid: all.gridColor,
          rule: all.gridColor,
          frame: all.gridColor,
          connector: secondary,
        },
      }),
      ...((seriesColors ?? background) && {
        series: {
          single,
          categorical: all.seriesColors,
          categoricalExtended: all.seriesColors,
          // The user chose them: they are drawn as they are, only their names
          // are darkened when they could not be read.
          minContrast: { fill: 1, stroke: 1 },
          categoricalText: all.seriesColors.map((color) =>
            contrast(color, all.background) >= MIN_CONTRAST.series
              ? color
              : all.textColor,
          ),
          overflow: mix(all.textColor, all.background, 0.5),
          sequential: ramp,
          ordinal: ramp,
        },
      }),
    },
    type: typography(changes),
    ...(grid && {
      structure: {
        // As in an upright chart: with bars that go sideways, they turn too.
        grid: {
          measure: grid === "horizontal" || grid === "both" ? "full" : "omit",
          category: grid === "vertical" || grid === "both" ? "full" : "omit",
          crossMeasure:
            grid === "vertical" || grid === "both" ? "full" : "omit",
        },
      },
    }),
    ...(changes.lineWidth !== undefined && {
      marks: { strokeWeight: changes.lineWidth },
      geometry: { line: { width: changes.lineWidth } },
    }),
    ...(changes.directLabels !== undefined && {
      legend: {
        show: "always",
        placement: changes.directLabels ? ["seriesEnd", "top"] : ["top"],
        title: "whenAmbiguous",
      },
      dataLabels: {
        show: changes.directLabels ? "whenTheyFit" : "never",
        placement: "outsideMark",
      },
    }),
  };
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Joins two parts of a theme. What `over` says wins, and lists are not mixed. */
const merge = <T extends object>(base: T, over: T): T => ({
  ...base,
  ...Object.fromEntries(
    Object.entries(over).map(([key, value]: [string, unknown]) => {
      const before = Object.entries(base).find(([name]) => name === key)?.[1];
      return [
        key,
        isObject(before) && isObject(value) ? merge(before, value) : value,
      ];
    }),
  ),
});

/** The tokens that are not the same as in another theme. */
const changesFrom = (
  base: ThemeTokens,
  tokens: ThemeTokens,
): Partial<ThemeTokens> => {
  const before = new Map<string, unknown>(Object.entries(base));
  return Object.fromEntries(
    Object.entries(tokens).filter(
      ([name, value]) =>
        JSON.stringify(value) !== JSON.stringify(before.get(name)),
    ),
  );
};

/**
 * Writes a theme as Flint asks for it. One that started from a theme of Flint
 * keeps it and states only the tokens that are different.
 */
export const toFlintTheme = ({ library, tokens }: ChartTheme): ThemeSpec => {
  const base =
    library !== null && Object.hasOwn(libraryThemes, library)
      ? libraryThemes[library]?.tokens
      : undefined;
  const always: ThemeSpec = { labels: { truncation: "never" } };
  if (library === null || base === undefined)
    return merge(merge(MORA, specOf(tokens, tokens)), always);
  const changes = changesFrom(base, tokens);
  return (
    resolveThemeSpec({
      ...merge(specOf(changes, tokens), always),
      extends: library,
    }) ?? always
  );
};
