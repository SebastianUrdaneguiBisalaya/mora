import type { ThemeTokens } from "@mora/core";

const shared = {
  titleFont: "DM Sans",
  textFont: "Manrope",
  background: "#ffffff",
  textColor: "#171717",
  gridColor: "#e5e5e5",
  grid: "horizontal",
  lineWidth: 3,
  directLabels: true,
} satisfies Omit<ThemeTokens, "seriesColors">;

/**
 * Mora's themes. Every series color has enough contrast with its background,
 * so a line can be seen and the name of its series can be read next to it.
 */
export const moraThemes = {
  editorial: {
    ...shared,
    titleFont: "Source Serif 4",
    textFont: "Source Serif 4",
    seriesColors: [
      "#b3261e",
      "#5f6b73",
      "#8d959b",
      "#1f5f8b",
      "#a86a12",
      "#4b7f52",
    ],
  },
  minimalist: {
    ...shared,
    gridColor: "#f2f2f2",
    seriesColors: ["#171717", "#949494", "#545454", "#777777", "#363636"],
  },
  corporate: {
    ...shared,
    seriesColors: [
      "#1b3a6b",
      "#6f8fb8",
      "#8f959c",
      "#2a7f86",
      "#a8692a",
      "#7a5a94",
    ],
  },
  social: {
    ...shared,
    background: "#15182b",
    textColor: "#ffffff",
    gridColor: "#2b3050",
    seriesColors: [
      "#ffd166",
      "#7fc8f8",
      "#f58a7b",
      "#8ee0b0",
      "#c9a6f5",
      "#e2e6f5",
    ],
  },
  report: {
    ...shared,
    background: "#fbfaf7",
    seriesColors: [
      "#2f5d62",
      "#a7754d",
      "#8b918e",
      "#7a3b4a",
      "#5b7fa6",
      "#85862f",
    ],
  },
} satisfies Record<string, ThemeTokens>;
export type MoraThemeKey = keyof typeof moraThemes;

/** In the order they are shown. */
export const moraThemeKeys = [
  "editorial",
  "minimalist",
  "corporate",
  "social",
  "report",
] as const satisfies readonly MoraThemeKey[];
