import type { TFunction } from "i18next";
import { z } from "zod";

import { contrast, fontFamily, mix } from "@mora/chart-themes";
import type { Chart, ChartChannel, Color, Size, ThemeTokens } from "@mora/core";
import type { Formatter } from "@mora/i18n";

import type { EChartsType } from "./chart-specs";
import { columnNameOf } from "./encodings";
import { displayCell } from "./formats";
import type { FieldReader } from "./marks";
import { textWidth, wrapLines } from "./text-width";

/** What the charts of ECharts are drawn with. */
export interface EChartsContext {
  chart: Chart & { type: EChartsType };
  readers: readonly FieldReader[];
  size: Size;
  tokens: ThemeTokens;
  formatter: Formatter;
  t: TFunction;
}

/** An option of ECharts, and whether a name did not fit in it. */
export interface EChartsOption {
  option: Record<string, unknown>;
  hasHiddenLabels: boolean;
  /**
   * Lines of text it should have, if ECharts can hide the names that overlap.
   * It does not say when it does.
   */
  expectedLines?: number;
}

const FONT_SIZE = 12;
const LEAST_FONT_SIZE = 8;
const LINE = 1.25;
/** Between a mark and its name. */
const GAP = 8;
/** Before a value. It never stays alone at the end of a line. */
const SEPARATOR = " ·\u00a0";
/** Around the names that have lines behind. ECharts counts it as their size. */
const OUTLINE = 3;
const ANIMATION = { animation: false, silent: true } as const;

// What Flint calculates. Its types do not say it, so it is checked here.
const named = z.object({ name: z.string(), value: z.number() });
const funnelSchema = z.object({
  series: z.tuple([z.object({ data: z.array(named) })]),
});
interface Branch {
  name: string;
  value?: number;
  children?: Branch[];
}
const branchSchema: z.ZodType<Branch> = z.lazy(() =>
  z.object({
    name: z.string(),
    value: z.number().optional(),
    children: z.array(branchSchema).optional(),
  }),
);
const branchesSchema = z.object({
  series: z.tuple([z.object({ data: z.array(branchSchema) })]),
});
const parallelSchema = z.object({
  parallelAxis: z.array(
    z.object({
      name: z.string(),
      min: z.number().optional(),
      max: z.number().optional(),
    }),
  ),
  series: z.array(
    z.object({
      name: z.string().optional(),
      data: z.array(z.array(z.number().nullable())),
    }),
  ),
});
const gaugeSchema = z.object({
  series: z.array(
    z.object({ min: z.number(), max: z.number(), data: z.tuple([named]) }),
  ),
});
const flowSchema = z.object({
  series: z.tuple([
    z.object({
      data: z.array(
        z.object({ name: z.string(), symbolSize: z.number().optional() }),
      ),
      links: z.array(
        z.object({
          source: z.string(),
          target: z.string(),
          value: z.number(),
          lineStyle: z.object({ width: z.number() }).optional(),
        }),
      ),
    }),
  ]),
});

/** The tools that every chart shares. */
const toolsOf = ({ chart, readers, tokens, formatter }: EChartsContext) => {
  const { seriesColors, textColor, background, textFont } = tokens;
  const font = fontFamily(textFont);
  const widthOf = (text: string, fontSize = FONT_SIZE, fontWeight = 400) =>
    textWidth(text, { font, fontSize, fontWeight });
  const readerOf = (channel: ChartChannel) => {
    const encoding = chart.encodings[channel];
    return readers.find(
      ({ column }) => encoding && column === columnNameOf(encoding),
    );
  };
  return {
    widthOf,
    readerOf,
    muted: mix(textColor, background, 0.66),
    text: { fontFamily: font, fontSize: FONT_SIZE, color: textColor },
    wrap: (text: string, width: number, fontSize = FONT_SIZE) =>
      wrapLines(text, width, (line) => widthOf(line, fontSize)).map((line) =>
        // A value in a line of its own is already separated from its name.
        line.startsWith(SEPARATOR.trim()) ? line.slice(2) : line,
      ),
    /**
     * Room for some names: `wanted` at most, unless a single word needs more,
     * because a word is only divided when nothing else is possible.
     */
    roomFor: (
      names: readonly string[],
      wanted: number,
      most: number,
      fontSize = FONT_SIZE,
    ) => {
      const widest = (texts: readonly string[]) =>
        Math.max(0, ...texts.map((text) => widthOf(text, fontSize))) + 1;
      const word = widest(names.flatMap((name) => name.split(" ")));
      return Math.min(widest(names), Math.max(wanted, word), most);
    },
    /** With more marks than colors, they start again, paler each time. */
    colorAt: (index: number): Color => {
      const color = seriesColors[index % seriesColors.length] ?? textColor;
      const round = Math.floor(index / seriesColors.length);
      return round === 0 ? color : mix(color, background, 0.75 ** round);
    },
    /** The color of a text over another one. */
    inkOn: (fill: Color): Color =>
      contrast(textColor, fill) >= contrast(background, fill)
        ? textColor
        : background,
    print: (value: number, type: FieldReader["type"] = "number") =>
      displayCell(value, type, formatter),
    showValues:
      typeof chart.options.showValues === "boolean"
        ? chart.options.showValues
        : tokens.directLabels,
  };
};
type Tools = ReturnType<typeof toolsOf>;

const sumOf = ({ value, children }: Branch): number =>
  children
    ? children.reduce((sum, child) => sum + sumOf(child), 0)
    : (value ?? 0);

/** The last branches, in groups of the same parent. */
const endsOf = ({ children = [] }: Branch): Branch[][] =>
  [
    children.filter((child) => !child.children),
    ...children.flatMap(endsOf),
  ].filter((ends) => ends.length > 0);

/** The branches that have others. */
const innersOf = (branch: Branch): Branch[] =>
  branch.children ? [branch, ...branch.children.flatMap(innersOf)] : [];

const depthOf = ({ children }: Branch): number =>
  children ? 1 + Math.max(0, ...children.map(depthOf)) : 1;

/** Lines of a name that fit in a room, with a smaller letter if needed. */
const fitName = (
  name: string,
  value: string | null,
  room: Size,
  { widthOf }: Tools,
  weight = 400,
): { lines: string[]; fontSize: number } | null => {
  for (let fontSize = FONT_SIZE; fontSize >= LEAST_FONT_SIZE; fontSize -= 1) {
    const widest = Math.max(
      ...name.split(" ").map((word) => widthOf(word, fontSize, weight)),
    );
    if (widest > room.width) continue;
    const lines = wrapLines(name, room.width, (line) =>
      widthOf(line, fontSize, weight),
    );
    const withValue =
      value !== null && widthOf(value, fontSize) <= room.width
        ? [...lines, value]
        : lines;
    for (const option of [withValue, lines])
      if (option.length * fontSize * LINE <= room.height)
        return { lines: option, fontSize };
  }
  return null;
};

const label = (fitted: ReturnType<typeof fitName>, color: Color) =>
  fitted
    ? {
        show: true,
        formatter: () => fitted.lines.join("\n"),
        fontSize: fitted.fontSize,
        lineHeight: fitted.fontSize * LINE,
        color,
      }
    : { show: false };

const funnel = (flint: unknown, context: EChartsContext): EChartsOption => {
  const tools = toolsOf(context);
  const { chart, size, tokens } = context;
  const { data } = funnelSchema.parse(flint).series[0];
  const first = Math.max(...data.map(({ value }) => value));
  const type = tools.readerOf("size")?.type;
  const nameOf = (name: string, value: number) =>
    [
      name,
      tools.showValues ? tools.print(value, type) : "",
      chart.options.showShare === true && first > 0
        ? tools.print(value / first, "percentage")
        : "",
    ]
      .filter(Boolean)
      .join(SEPARATOR);
  const names = data.map(({ name, value }) => nameOf(name, value));
  const room = tools.roomFor(names, size.width * 0.4, size.width * 0.6);
  const line = 12;
  return {
    hasHiddenLabels: false,
    option: {
      series: [
        {
          ...ANIMATION,
          type: "funnel",
          sort: "descending",
          left: 0,
          top: 0,
          bottom: 0,
          width: size.width - room - line - GAP,
          // A stage without anything is still a line.
          minSize: "1%",
          gap: 2,
          data: data.map(({ name, value }, index) => ({
            name,
            value,
            itemStyle: { color: tools.colorAt(index), borderWidth: 0 },
            label: {
              ...tools.text,
              position: "right",
              lineHeight: FONT_SIZE * LINE,
              formatter: () =>
                tools.wrap(names[index] ?? name, room).join("\n"),
            },
            labelLine: {
              length: line,
              lineStyle: { color: tokens.gridColor, width: 1 },
            },
          })),
        },
      ],
    },
  };
};

const UPPER = 22;

/** `roomOf` is the size that each part got, by its path, once it was drawn. */
const treemap = (
  flint: unknown,
  context: EChartsContext,
  roomOf?: (path: string) => Size | undefined,
): EChartsOption => {
  const tools = toolsOf(context);
  const { tokens } = context;
  const { data } = branchesSchema.parse(flint).series[0];
  const type = tools.readerOf("size")?.type;
  let hasHiddenLabels = false;
  const nodeOf = (branch: Branch, color: Color, path: string): object => {
    const { name, children } = branch;
    const room = roomOf?.(path);
    const value = tools.showValues ? tools.print(sumOf(branch), type) : null;
    const isGroup = children !== undefined;
    const fitted =
      room &&
      fitName(
        name,
        isGroup ? null : value,
        {
          width: room.width - GAP,
          height: isGroup ? UPPER : room.height - GAP,
        },
        tools,
        isGroup ? 700 : 400,
      );
    if (room && !fitted) hasHiddenLabels = true;
    const written = label(fitted ?? null, tools.inkOn(color));
    return {
      name,
      value: sumOf(branch),
      itemStyle: { color, borderColor: color, borderWidth: 0, gapWidth: 1 },
      label: isGroup ? { show: false } : written,
      // It keeps its place even when its name does not fit.
      upperLabel: isGroup
        ? {
            ...written,
            show: true,
            height: UPPER,
            ...(!fitted && { formatter: () => "" }),
          }
        : { show: false },
      ...(children && {
        children: children.map((child, index) =>
          nodeOf(
            child,
            // Enough to tell them apart, and still the color of their group.
            mix(color, tokens.background, index % 2 === 0 ? 0.88 : 0.76),
            `${path}\n${child.name}`,
          ),
        ),
      }),
    };
  };
  return {
    option: {
      series: [
        {
          ...ANIMATION,
          type: "treemap",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          visibleMin: 0,
          childrenVisibleMin: 0,
          label: {
            ...tools.text,
            // The names already fit, so ECharts has nothing to cut.
            overflow: "none",
            padding: 0,
            position: [GAP / 2, GAP / 2],
            align: "left",
            verticalAlign: "top",
          },
          upperLabel: {
            ...tools.text,
            overflow: "none",
            fontWeight: 700,
            padding: [0, GAP / 2],
          },
          levels: [{ itemStyle: { gapWidth: 2, borderWidth: 0 } }],
          data: data.map((branch, index) =>
            nodeOf(branch, tools.colorAt(index), branch.name),
          ),
        },
      ],
    },
    get hasHiddenLabels() {
      return hasHiddenLabels;
    },
  };
};

const sunburst = (flint: unknown, context: EChartsContext): EChartsOption => {
  const tools = toolsOf(context);
  const { size, tokens } = context;
  const { data } = branchesSchema.parse(flint).series[0];
  const type = tools.readerOf("size")?.type;
  const total = data.reduce((sum, branch) => sum + sumOf(branch), 0);
  const rings = Math.max(1, ...data.map(depthOf));
  const outer = Math.min(size.width, size.height) / 2;
  const inner = outer * 0.16;
  const ring = (outer - inner) / rings;
  let hasHiddenLabels = false;
  const nodeOf = (branch: Branch, color: Color, level: number): object => {
    const angle = (sumOf(branch) / Math.max(total, 1e-9)) * Math.PI * 2;
    // Measured near the center, where its slice is narrower.
    const start = inner + ring * level;
    const fitted = fitName(
      branch.name,
      tools.showValues ? tools.print(sumOf(branch), type) : null,
      { width: ring - GAP, height: angle * (start + ring * 0.3) },
      tools,
    );
    if (!fitted) hasHiddenLabels = true;
    return {
      name: branch.name,
      value: sumOf(branch),
      itemStyle: {
        color,
        borderColor: tokens.background,
        borderWidth: 1,
      },
      label: label(fitted, tools.inkOn(color)),
      ...(branch.children && {
        children: branch.children.map((child) =>
          nodeOf(child, mix(color, tokens.background, 0.8), level + 1),
        ),
      }),
    };
  };
  const nodes = data.map((branch, index) =>
    nodeOf(branch, tools.colorAt(index), 0),
  );
  return {
    hasHiddenLabels,
    option: {
      series: [
        {
          ...ANIMATION,
          type: "sunburst",
          center: ["50%", "50%"],
          radius: [inner, outer],
          nodeClick: false,
          // In the order of the data, like the other charts.
          sort: undefined,
          label: { ...tools.text, rotate: "radial", minAngle: 0 },
          data: nodes,
        },
      ],
    },
  };
};

const tree = (flint: unknown, context: EChartsContext): EChartsOption => {
  const tools = toolsOf(context);
  const { size, tokens, t } = context;
  const { data } = branchesSchema.parse(flint).series[0];
  const branches = data[0]?.children ?? [];
  const reader = tools.readerOf("size");
  const nameOf = (branch: Branch) =>
    reader && tools.showValues && !branch.children
      ? `${branch.name}${SEPARATOR}${tools.print(sumOf(branch), reader.type)}`
      : branch.name;
  const root = t("chart.total");
  const levels = Math.max(1, ...branches.map(depthOf));
  const endGroups = endsOf({ name: root, children: branches });
  const endNames = endGroups.flat().map(nameOf);
  const innerNames = branches.flatMap(innersOf).map(nameOf);

  /** The room of the names with a font, and if they all fit in it. */
  const plan = (fontSize: number, share: number) => {
    const room = tools.roomFor(
      endNames,
      size.width * share,
      size.width * 0.5,
      fontSize,
    );
    const left = tools.widthOf(root, fontSize) + GAP * 2;
    // The names of the branches stand before them, as far as the previous
    // level. A long word goes on over its lines, but never out of the chart.
    const between = Math.max(
      1,
      (size.width - left - room - GAP * 2) / levels - GAP * 2,
    );
    const inner = tools.roomFor(innerNames, between, between + left, fontSize);
    const line = fontSize * LINE;
    // ECharts leaves twice the space between the ends of different branches.
    const rows = endNames.length + endGroups.length - 2;
    const space = (size.height - line * 2) / Math.max(1, rows);
    const fits = endGroups.every((ends) => {
      const lines = ends.map(
        (end) => tools.wrap(nameOf(end), room, fontSize).length,
      );
      return lines.every(
        (count, index) =>
          index === 0 ||
          ((count + (lines[index - 1] ?? 0)) / 2) * line + OUTLINE <= space,
      );
    });
    return { fontSize, room, left, inner, fits: fits && inner <= between + 1 };
  };
  let chosen = plan(FONT_SIZE, 0.35);
  for (
    let fontSize = FONT_SIZE;
    !chosen.fits && fontSize >= LEAST_FONT_SIZE;
    fontSize -= 1
  ) {
    chosen = plan(fontSize, 0.35);
    if (!chosen.fits) chosen = plan(fontSize, 0.5);
  }
  const { fontSize, room, left, inner } = chosen;
  const linesOf = (branch: Branch) =>
    tools.wrap(nameOf(branch), branch.children ? inner : room, fontSize);
  const countLines = (branch: Branch): number =>
    linesOf(branch).length +
    (branch.children ?? []).reduce((sum, child) => sum + countLines(child), 0);
  const nodeOf = (branch: Branch, color: Color): object => ({
    name: branch.name,
    value: sumOf(branch),
    itemStyle: { color, borderColor: color },
    lineStyle: { color },
    label: { formatter: () => linesOf(branch).join("\n") },
    ...(branch.children && {
      children: branch.children.map((child) => nodeOf(child, color)),
    }),
  });
  const side = { ...tools.text, fontSize, lineHeight: fontSize * LINE };
  return {
    hasHiddenLabels: false,
    expectedLines: branches.reduce(
      (sum, branch) => sum + countLines(branch),
      1,
    ),
    option: {
      series: [
        {
          ...ANIMATION,
          type: "tree",
          layout: "orthogonal",
          orient: "LR",
          left,
          right: room + GAP * 2,
          top: fontSize * LINE,
          bottom: fontSize * LINE,
          symbol: "circle",
          symbolSize: 7,
          initialTreeDepth: -1,
          expandAndCollapse: false,
          lineStyle: {
            width: Math.max(1, tokens.lineWidth / 2),
            curveness: 0.5,
          },
          label: {
            ...side,
            position: "left",
            align: "right",
            verticalAlign: "middle",
            distance: GAP,
            // The branches pass behind it.
            textBorderColor: tokens.background,
            textBorderWidth: OUTLINE,
          },
          leaves: {
            label: { ...side, position: "right", align: "left" },
          },
          labelLayout: { hideOverlap: true },
          data: [
            {
              name: root,
              itemStyle: { color: tools.muted, borderColor: tools.muted },
              children: branches.map((branch, index) =>
                nodeOf(branch, tools.colorAt(index)),
              ),
            },
          ],
        },
      ],
    },
  };
};

const parallel = (flint: unknown, context: EChartsContext): EChartsOption => {
  const tools = toolsOf(context);
  const { size, tokens, readers } = context;
  const { parallelAxis, series } = parallelSchema.parse(flint);
  const groups = series.flatMap(({ name }) =>
    name === undefined ? [] : [name],
  );
  const hasLegend = groups.length > 1;
  const readerAt = (key: string) => readers.find((item) => item.key === key);
  const scales = parallelAxis.map(({ name, min = 0, max = 1 }) => {
    const reader = readerAt(name);
    const print = (value: number) => tools.print(value, reader?.type);
    return { name, title: reader?.title ?? name, min, max, print };
  });
  // The names are centered on their axes, so they share the width.
  const between = size.width / Math.max(scales.length, 1);
  const titles = scales.map(({ title }) => tools.wrap(title, between - GAP));
  const side = between / 2;
  const line = FONT_SIZE * LINE;
  const head = Math.max(...titles.map(({ length }) => length)) * line + GAP * 2;

  // ECharts does not say how many rows a legend will have.
  const icon = 14;
  let rows = hasLegend ? 1 : 0;
  let used = 0;
  const legendNames = groups.map((name) =>
    tools.wrap(name, size.width - icon * 2).join("\n"),
  );
  for (const name of legendNames) {
    const width =
      Math.max(...name.split("\n").map((text) => tools.widthOf(text))) +
      icon +
      GAP * 3;
    if (used > 0 && used + width > size.width) {
      rows += 1;
      used = 0;
    }
    used += width;
  }
  const legend = rows * (line + GAP);
  const lines = series.reduce((sum, { data }) => sum + data.length, 0);
  return {
    hasHiddenLabels: false,
    option: {
      ...(hasLegend && {
        legend: {
          data: groups,
          formatter: (name: string) =>
            legendNames[groups.indexOf(name)] ?? name,
          selectedMode: false,
          top: 0,
          left: 0,
          itemWidth: icon,
          itemHeight: 4,
          itemGap: GAP * 2,
          padding: 0,
          icon: "roundRect",
          textStyle: { ...tools.text, color: tools.muted },
        },
      }),
      parallel: {
        left: side,
        right: side,
        top: legend + head,
        bottom: line,
      },
      parallelAxis: scales.map(({ min, max, print }, index) => ({
        dim: index,
        name: titles[index]?.join("\n") ?? "",
        nameLocation: "end",
        nameGap: GAP * 1.5,
        nameTextStyle: { ...tools.text, lineHeight: line },
        min,
        max,
        silent: true,
        axisLine: { lineStyle: { color: tools.muted } },
        axisTick: { lineStyle: { color: tools.muted } },
        axisLabel: {
          ...tools.text,
          fontSize: FONT_SIZE - 1,
          color: tools.muted,
          textBorderColor: tokens.background,
          textBorderWidth: OUTLINE,
          formatter: print,
        },
        splitLine: { show: false },
      })),
      series: series.map(({ name, data }, index) => ({
        animation: false,
        silent: true,
        type: "parallel",
        name,
        itemStyle: { color: tools.colorAt(index) },
        lineStyle: {
          color: tools.colorAt(index),
          width: Math.max(1, tokens.lineWidth / 2),
          opacity: lines > 200 ? 0.25 : lines > 60 ? 0.45 : 0.7,
        },
        data: data.map((row) => row.map((value) => value ?? "-")),
      })),
    },
  };
};

const gauge = (flint: unknown, context: EChartsContext): EChartsOption => {
  const tools = toolsOf(context);
  const { chart, size, tokens } = context;
  const { series } = gaugeSchema.parse(flint);
  const reader = tools.readerOf("value");
  const isNamed = tools.readerOf("metric") !== undefined;
  const values = series.map(({ data }) => data[0].value);
  const { scaleStart, scaleEnd } = chart.options;
  const own = series[0] ?? { min: 0, max: 1 };
  const isShare =
    reader?.type === "percentage" && values.every((value) => value <= 1);
  const max = typeof scaleEnd === "number" ? scaleEnd : isShare ? 1 : own.max;
  const least = Math.min(...values);
  const min =
    typeof scaleStart === "number"
      ? scaleStart
      : // A value below zero would stay out of the scale.
        least < 0
        ? -Math.max(max, -least)
        : 0;

  // The grid whose cells are closest to a square.
  const count = series.length;
  const sideWith = (columns: number) =>
    Math.min(size.width / columns, size.height / Math.ceil(count / columns));
  const columns = Array.from({ length: count }, (_, index) => index + 1).reduce(
    (best, one) => (sideWith(one) > sideWith(best) ? one : best),
    1,
  );
  const rows = Math.ceil(count / columns);
  const cell = { width: size.width / columns, height: size.height / rows };
  const names = series.map(({ data }) =>
    tools.wrap(
      isNamed ? data[0].name : (reader?.title ?? data[0].name),
      cell.width - GAP,
    ),
  );
  const line = FONT_SIZE * LINE;
  const nameHeight = Math.max(...names.map(({ length }) => length)) * line;
  // Below the center there is only part of the circle, and then the name.
  const radius = Math.max(
    12,
    Math.min(
      cell.width / 2 - GAP,
      (cell.height - nameHeight - line - GAP * 2) / 1.5,
    ),
  );
  const width = Math.max(4, radius * 0.16);
  const limits = [
    tools.print(min, reader?.type),
    tools.print(max, reader?.type),
  ];
  return {
    hasHiddenLabels: false,
    option: {
      series: series.map(({ data }, index) => {
        const [{ name, value }] = data;
        const column = index % columns;
        const row = Math.floor(index / columns);
        const top =
          (cell.height - radius * 1.5 - nameHeight - line - GAP) / 2 + radius;
        const text = tools.print(value, reader?.type);
        const room = (radius - width) * 1.6;
        const color = tools.colorAt(isNamed ? index : 0);
        return {
          ...ANIMATION,
          type: "gauge",
          center: [
            (column + 0.5) * cell.width,
            row * cell.height + Math.max(top, radius),
          ],
          radius,
          startAngle: 210,
          endAngle: -30,
          min,
          max,
          splitNumber: 1,
          axisLine: {
            roundCap: true,
            lineStyle: { width, color: [[1, tokens.gridColor]] },
          },
          progress: { show: true, roundCap: true, width, itemStyle: { color } },
          pointer: { show: false },
          anchor: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          detail: {
            ...tools.text,
            fontFamily: fontFamily(tokens.titleFont),
            fontWeight: 700,
            fontSize: Math.max(
              LEAST_FONT_SIZE,
              Math.min(
                radius * 0.4,
                (room / Math.max(tools.widthOf(text, 100, 700), 1)) * 100,
              ),
            ),
            offsetCenter: [0, 0],
            formatter: () => text,
          },
          title: {
            ...tools.text,
            lineHeight: line,
            offsetCenter: [0, radius * 0.5 + line + GAP + nameHeight / 2],
          },
          data: [{ name: names[index]?.join("\n") ?? name, value }],
        };
      }),
      // Where the scale starts and ends, under the ends of each arc.
      graphic: series.flatMap((_, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const top =
          (cell.height - radius * 1.5 - nameHeight - line - GAP) / 2 + radius;
        const center = {
          x: (column + 0.5) * cell.width,
          y: row * cell.height + Math.max(top, radius),
        };
        const across = (radius - width / 2) * Math.cos(Math.PI / 6);
        return limits.map((text, end) => ({
          type: "text",
          silent: true,
          x: center.x + (end === 0 ? -across : across),
          y: center.y + radius * 0.5 + GAP,
          style: {
            text,
            font: `400 ${FONT_SIZE - 1}px ${tools.text.fontFamily}`,
            fill: tools.muted,
            align: "center",
            verticalAlign: "top",
          },
        }));
      }),
    },
  };
};

const sankey = (flint: unknown, context: EChartsContext): EChartsOption => {
  const tools = toolsOf(context);
  const { chart, size, tokens } = context;
  const { data, links } = flowSchema.parse(flint).series[0];
  const reader = tools.readerOf("size");
  const isVertical = chart.options.direction === "vertical";
  const through = (name: string) => {
    const sum = (end: "source" | "target") =>
      links
        .filter((link) => link[end] === name)
        .reduce((all, { value }) => all + value, 0);
    return Math.max(sum("source"), sum("target"));
  };
  const names = new Map(
    data.map(({ name }) => [
      name,
      reader && tools.showValues
        ? `${name}${SEPARATOR}${tools.print(through(name), reader.type)}`
        : name,
    ]),
  );
  const sources = new Set(links.map(({ source }) => source));
  const targets = new Set(links.map(({ target }) => target));
  const labelOf = (name: string) => names.get(name) ?? name;
  // Names stand at the right of their node, and the last ones need their own room.
  const room = tools.roomFor(
    data.flatMap(({ name }) => (sources.has(name) ? [] : [labelOf(name)])),
    size.width * 0.3,
    size.width * 0.45,
  );
  const perLevel = Math.max(
    data.filter(({ name }) => !targets.has(name)).length,
    data.filter(({ name }) => !sources.has(name)).length,
    1,
  );
  const line = FONT_SIZE * LINE;
  const along = isVertical ? size.width : size.height;
  const widest = isVertical
    ? size.width / perLevel - GAP
    : Math.max(
        room,
        tools.roomFor([...names.values()], size.width * 0.2, size.width * 0.45),
      );
  const linesOf = (name: string) => tools.wrap(labelOf(name), widest);
  return {
    hasHiddenLabels: false,
    expectedLines: data.reduce(
      (sum, { name }) => sum + linesOf(name).length,
      0,
    ),
    option: {
      series: [
        {
          ...ANIMATION,
          type: "sankey",
          orient: isVertical ? "vertical" : "horizontal",
          left: isVertical ? GAP : 0,
          right: isVertical ? GAP : room + GAP,
          top: isVertical ? line * 2 : GAP,
          bottom: GAP,
          nodeWidth: 14,
          nodeGap: Math.min(line, (along * 0.4) / perLevel),
          draggable: false,
          label: {
            ...tools.text,
            position: isVertical ? "top" : "right",
            lineHeight: line,
            textBorderColor: tokens.background,
            textBorderWidth: OUTLINE,
          },
          labelLayout: { hideOverlap: true },
          lineStyle: { color: "source", opacity: 0.3, curveness: 0.5 },
          data: data.map(({ name }, index) => ({
            name,
            itemStyle: { color: tools.colorAt(index), borderWidth: 0 },
            label: { formatter: () => linesOf(name).join("\n") },
          })),
          links: links.map(({ source, target, value }) => ({
            source,
            target,
            value,
          })),
        },
      ],
    },
  };
};

const network = (flint: unknown, context: EChartsContext): EChartsOption => {
  const tools = toolsOf(context);
  const { chart, size, tokens } = context;
  const { data, links } = flowSchema.parse(flint).series[0];
  const isFree = chart.options.arrangement === "free";
  const shortest = Math.min(size.width, size.height);
  const room = tools.roomFor(
    data.map(({ name }) => name),
    shortest * 0.28,
    shortest * 0.34,
  );
  const names = data.map(({ name }) => tools.wrap(name, room));
  const lines = Math.max(1, ...names.map(({ length }) => length));
  // Flint's nodes are for a chart of this size.
  const scale = Math.min(1, shortest / 420);
  const margin = room + GAP + 23 * scale;
  // Around the circle the names are turned, and ECharts sees them overlap
  // before they do.
  const around = Math.PI * (shortest - margin * 2);
  const hasRoom = !isFree && around / data.length >= lines * FONT_SIZE * LINE;
  return {
    hasHiddenLabels: false,
    expectedLines: names.reduce((sum, { length }) => sum + length, 0),
    option: {
      series: [
        {
          ...ANIMATION,
          type: "graph",
          layout: isFree ? "force" : "circular",
          circular: { rotateLabel: true },
          // Starting from a circle, the same data always gives the same drawing.
          force: {
            initLayout: "circular",
            layoutAnimation: false,
            repulsion: 180,
            edgeLength: [50, 130],
            gravity: 0.08,
          },
          left: margin,
          right: margin,
          top: isFree ? GAP * 4 : margin,
          bottom: isFree ? GAP * 4 : margin,
          roam: false,
          label: {
            ...tools.text,
            show: true,
            position: "right",
            lineHeight: FONT_SIZE * LINE,
            textBorderColor: tokens.background,
            textBorderWidth: OUTLINE,
            fontSize: lines > 3 ? FONT_SIZE - 2 : FONT_SIZE,
          },
          labelLayout: { hideOverlap: !hasRoom },
          lineStyle: {
            color: "source",
            opacity: 0.5,
            curveness: isFree ? 0 : 0.3,
          },
          data: data.map(({ name, symbolSize = 20 }, index) => ({
            name,
            symbolSize: symbolSize * scale,
            itemStyle: { color: tools.colorAt(index) },
            label: { formatter: () => (names[index] ?? [name]).join("\n") },
          })),
          links: links.map(({ source, target, value, lineStyle }) => ({
            source,
            target,
            value,
            lineStyle: {
              width: ((lineStyle?.width ?? 1.4) * tokens.lineWidth) / 3,
            },
          })),
        },
      ],
    },
  };
};

const BUILDERS = {
  funnel,
  treemap,
  sunburst,
  tree,
  "parallel-coordinates": parallel,
  gauge,
  sankey,
  network,
} satisfies Record<
  EChartsType,
  (
    flint: unknown,
    context: EChartsContext,
    roomOf?: (path: string) => Size | undefined,
  ) => EChartsOption
>;

/**
 * Writes the option of a chart. Flint adds the rows up and groups them; its
 * colors, texts and sizes are replaced, because its themes do not work there.
 */
export const echartsOption = (
  flint: unknown,
  context: EChartsContext,
  roomOf?: (path: string) => Size | undefined,
): EChartsOption => BUILDERS[context.chart.type](flint, context, roomOf);

/** Links that go from a place back to itself, through any others. */
export const hasCircularFlow = (flint: unknown): boolean => {
  const { links } = flowSchema.parse(flint).series[0];
  const next = new Map<string, string[]>();
  const pending = new Map<string, number>();
  for (const { source, target } of links) {
    next.set(source, [...(next.get(source) ?? []), target]);
    pending.set(source, pending.get(source) ?? 0);
    pending.set(target, (pending.get(target) ?? 0) + 1);
  }
  // Takes out what nothing flows into, again and again. A circle always stays.
  const free = [...pending].filter(([, count]) => count === 0);
  let removed = 0;
  for (let item = free.pop(); item; item = free.pop()) {
    removed += 1;
    for (const target of next.get(item[0]) ?? []) {
      const count = (pending.get(target) ?? 0) - 1;
      pending.set(target, count);
      if (count === 0) free.push([target, 0]);
    }
  }
  return removed < pending.size;
};
