import type {
  Brand,
  Color,
  Theme,
  ThemeReference,
  ThemeTokens,
} from "@mora/core";

import { contrast, MIN_CONTRAST, mix } from "./colors";
import { type MoraThemeKey, moraThemes } from "./presets";

/**
 * A theme ready to draw with. It is also what a custom one stores besides its
 * name, so any theme can be the start of a new one.
 */
export type ChartTheme = Pick<Theme, "library" | "tokens">;

/** Themes that this package does not have. */
export interface AvailableThemes {
  /** The library's themes, by key. `packages/visualization` has them. */
  library: Readonly<Record<string, { tokens: ThemeTokens }>>;
  /** Those of the user. */
  custom: readonly Theme[];
}

const isMora = (key: string): key is MoraThemeKey =>
  Object.hasOwn(moraThemes, key);

/**
 * Finds a theme. If it no longer exists, like a custom one that was deleted,
 * it gives Mora's first one, so its projects can still be opened.
 */
export const resolveTheme = (
  reference: ThemeReference,
  { library, custom }: AvailableThemes,
): ChartTheme => {
  const missing: ChartTheme = { library: null, tokens: moraThemes.editorial };
  if (reference.origin === "mora")
    return isMora(reference.key)
      ? { library: null, tokens: moraThemes[reference.key] }
      : missing;
  if (reference.origin === "library") {
    const { key } = reference;
    const theme = Object.hasOwn(library, key) ? library[key] : undefined;
    return theme ? { library: key, tokens: theme.tokens } : missing;
  }
  const theme = custom.find(({ id }) => id === reference.id);
  return theme ? { library: theme.library, tokens: theme.tokens } : missing;
};

/** A theme with the changes of one chart. */
export const withStyle = (
  { library, tokens }: ChartTheme,
  style: Partial<ThemeTokens>,
): ChartTheme => ({ library, tokens: { ...tokens, ...style } });

/** In order of preference. On any background, white or black can be read. */
const INKS = ["#171717", "#ffffff"] as const;
const LAST_INK = "#000000";

/**
 * Changes the background. If the text could no longer be read on it, the text
 * and the grid change too.
 */
export const withBackground = (
  tokens: ThemeTokens,
  background: Color,
): ThemeTokens => {
  if (contrast(tokens.textColor, background) >= MIN_CONTRAST.text)
    return { ...tokens, background };
  const textColor =
    INKS.find((ink) => contrast(ink, background) >= MIN_CONTRAST.text) ??
    LAST_INK;
  return {
    ...tokens,
    background,
    textColor,
    gridColor: mix(textColor, background, 0.12),
  };
};

/**
 * Applies a brand's colors and typefaces over a theme when it is not a custom
 * one. Custom themes keep their own values.
 */
export const applyBrand = (
  theme: ChartTheme,
  reference: ThemeReference,
  brand: Pick<Brand, "colors" | "titleFont" | "textFont"> | null,
): ChartTheme => {
  if (!brand || reference.origin === "custom") return theme;
  return withStyle(theme, {
    seriesColors: brand.colors.map(({ value }) => value),
    titleFont: brand.titleFont,
    textFont: brand.textFont,
  });
};
