import type { TFunction } from "i18next";

import { createFormatter } from "@mora/i18n";

import type { DrawableChartType } from "./chart-specs";
import {
  type ChartPreferences,
  localizeSuffixes,
  shortenedAs,
} from "./formats";
import { textWidth } from "./text-width";

/** Words that Flint writes by itself in some charts, always in English. */
const wordsOf = (
  type: DrawableChartType,
  { t, language }: { t: TFunction; language: string },
): Record<string, string> => {
  switch (type) {
    case "candlestick":
      return { Price: t("chart.price") };
    case "sparkline":
      return { Average: t("chart.average"), Median: t("chart.median") };
    case "cumulative":
      return { "Cumulative proportion": t("chart.cumulative") };
    case "histogram":
      return { "Count of Records": t("steps.aggregations.count") };
    case "waterfall":
      return {
        Type: t("chart.type"),
        increase: t("chart.increase"),
        decrease: t("chart.decrease"),
        total: t("chart.total"),
      };
    case "bullet":
      return {
        "Below target": t("chart.below"),
        "Meets target": t("chart.meets"),
      };
    case "calendar": {
      const english = new Intl.DateTimeFormat("en", {
        weekday: "short",
        timeZone: "UTC",
      });
      const local = new Intl.DateTimeFormat(language, {
        weekday: "short",
        timeZone: "UTC",
      });
      return Object.fromEntries(
        Array.from({ length: 7 }, (_, day) => {
          const date = Date.UTC(2026, 0, 4 + day);
          return [english.format(date), local.format(date)];
        }),
      );
    }
    default:
      return {};
  }
};

/** A number as Flint prints it: `1,234.5`, `12.5%` or `1.2M`. */
const NUMBER = /(\d[\d,]*(?:\.\d+)?)([kKMBT](?!\p{L})|%)?/gu;
const ONLY_NUMBER = /^\(?[-−]?\d[\d,]*(?:\.\d+)?(?:[kKMBT]|%)?\)?$/u;

/** Charts whose numbers Flint prints as text, without asking Vega for them. */
const PRINTS_NUMBERS = new Set<DrawableChartType>([
  "table",
  "bar-table",
  "indicator",
  "radar",
]);

/**
 * Longest a text can be before it is cut with an ellipsis. Names are always
 * whole, so none applies: if the chart grows, it is laid out again.
 */
const LIMITS = new Set(["labelLimit", "titleLimit", "limit"]);

export type Json =
  null | boolean | number | string | Json[] | { [key: string]: Json };

/**
 * Translates what Flint writes in English inside a specification. It happens
 * before drawing and not in the SVG, so Vega makes room for the new words.
 */
export const translateSpec = (
  spec: Json,
  {
    type,
    t,
    preferences,
    ownTexts,
  }: {
    type: DrawableChartType;
    t: TFunction;
    preferences: ChartPreferences;
    /** Texts of the user's data. A word that is also there stays as it is. */
    ownTexts: ReadonlySet<string>;
  },
): Json => {
  const words = new Map(
    Object.entries(wordsOf(type, { t, language: preferences.language }))
      .filter(([word]) => !ownTexts.has(word))
      // Some themes write their titles in capital letters.
      .flatMap(([word, translated]) => [
        [word.toUpperCase(), translated.toUpperCase()],
        [word, translated],
      ]),
  );
  const formatter = createFormatter({ ...preferences, timeZone: "UTC" });
  const number = (text: string) =>
    text.replace(NUMBER, (_, digits: string, suffix: string | undefined) => {
      const decimals = digits.split(".")[1]?.length ?? 0;
      const value = Number(digits.replaceAll(",", ""));
      const options = {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      };
      return suffix === "%"
        ? formatter.number(value / 100, { style: "percent", ...options })
        : `${formatter.number(value, options)}${shortenedAs(suffix, preferences)}`;
    });

  const printed = (text: string): string => {
    const [, share, goal] = /^(\d+%) of (.+)$/.exec(text) ?? [];
    if (type === "indicator" && share && goal)
      return t("chart.ofGoal", { share: number(share), goal: number(goal) });
    return ONLY_NUMBER.test(text) ? number(text) : text;
  };
  /** What Flint puts in place of the values that do not fit. */
  const others = (text: string) =>
    ownTexts.has(text)
      ? text
      : text
          .replace(
            /\bOthers \((\+?\d+)\)/g,
            (_, count: string) => `${t("chart.others")} (${count})`,
          )
          // In a legend it comes cut in lines: `"...26","items","omitted"`.
          .replace(
            /\.\.\.(\d+)(?: |", ?")items(?: |", ?")omitted/g,
            (_, count: string) => t("chart.omitted", { values: number(count) }),
          );
  const dataRows = (node: Json): Json => {
    if (typeof node === "string") return others(node);
    if (Array.isArray(node)) return node.map(dataRows);
    if (node === null || typeof node !== "object") return node;
    return Object.fromEntries(
      Object.entries(node).map(([name, value]) => [name, dataRows(value)]),
    );
  };
  const expression = (text: string) =>
    localizeSuffixes(
      text
        .replace(
          /(["'])([A-Za-z ]+)\1/g,
          (quoted, quote: string, word: string) => {
            const translated = words.get(word);
            return translated === undefined
              ? quoted
              : `${quote}${translated}${quote}`;
          },
        )
        // The value of a bar table, which has no format of its own.
        .replace(/^(datum\["__bt_val"\]) \+ ''$/, "format($1, ',.2~f')"),
      preferences,
    );

  /**
   * The name of an indicator gets two lines, and Flint cuts the rest. It is
   * written whole in those lines, with a smaller letter.
   */
  const wholeCaption = (mark: { [key: string]: Json }) => {
    const { text, limit, fontSize, fontWeight } = mark;
    if (typeof text !== "string" || !text.endsWith("…")) return mark;
    const start = text.slice(0, -1).replaceAll("\n", " ").trimEnd();
    const whole = [...ownTexts].find((own) => own.startsWith(start));
    if (
      whole === undefined ||
      whole === text ||
      typeof limit !== "number" ||
      typeof fontSize !== "number"
    )
      return mark;
    const spaces = [...whole.matchAll(/ /g)].map(({ index }) => index);
    const middle = spaces.toSorted(
      (a, b) => Math.abs(a - whole.length / 2) - Math.abs(b - whole.length / 2),
    )[0];
    const lines =
      middle === undefined
        ? [whole]
        : [whole.slice(0, middle), whole.slice(middle + 1)];
    const widest = Math.max(
      ...lines.map((line) =>
        textWidth(line, { fontSize, fontWeight: Number(fontWeight) || 400 }),
      ),
    );
    return {
      ...mark,
      text: lines.join("\n"),
      fontSize: fontSize * Math.min(1, limit / widest),
    };
  };

  const visit = (node: Json, key: string): Json => {
    if (typeof node === "string") {
      const word = words.get(node);
      if (word !== undefined) return word;
      if ((key === "text" || key === "value") && PRINTS_NUMBERS.has(type))
        return ownTexts.has(node) ? node : printed(node);
      return expression(others(node));
    }
    if (Array.isArray(node)) return node.map((item) => visit(item, key));
    if (node === null || typeof node !== "object") return node;
    const mark = type === "indicator" ? wholeCaption(node) : node;
    const entries = Object.entries(mark).map(
      ([name, value]): [string, Json] => {
        const isData =
          name === "datasets" || (name === "values" && key === "data");
        if (LIMITS.has(name) && type !== "table") return [name, 0];
        if (!isData || typeof value !== "object")
          return [name, visit(value, name)];
        return [name, type === "table" ? tableCells(value) : dataRows(value)];
      },
    );
    const translated = Object.fromEntries(entries);
    return translated.field === "density" && translated.title === undefined
      ? { ...translated, title: t("chart.density") }
      : translated;
  };

  /** Flint prints a table as rows of text, with the numbers on the right. */
  const tableCells = (rows: Json): Json =>
    Array.isArray(rows)
      ? rows.map((row) => {
          if (row === null || typeof row !== "object" || Array.isArray(row))
            return row;
          const { text, align, header } = row;
          if (typeof text !== "string" || header) return row;
          const more = /^\+(\d+) more rows$/.exec(text);
          if (more && !ownTexts.has(text))
            return {
              ...row,
              text: `+${t("chart.more", { rows: number(more[1] ?? "") })}`,
            };
          return align === "right" ? { ...row, text: printed(text) } : row;
        })
      : rows;

  return visit(spec, "");
};
