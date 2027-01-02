import { describe, expect, test } from "bun:test";

import { colord, extend } from "colord";
import lab from "colord/plugins/lab";

import { defaultTheme, type Theme, themeTokensSchema } from "@mora/core";

import {
  applyBrand,
  contrast,
  fontFamily,
  MIN_CONTRAST,
  mix,
  moraThemeKeys,
  moraThemes,
  resolveTheme,
  shareWeights,
  TYPEFACES,
  withBackground,
  withStyle,
} from "./index";

extend([lab]);

/** Least difference between two series, from 0 to 1. Under 0.05 they look alike. */
const MIN_DIFFERENCE = 0.09;

describe.each(moraThemeKeys.map((key) => [key, moraThemes[key]] as const))(
  "%s",
  (_, tokens) => {
    test("has valid tokens and typefaces of the app", () => {
      expect(themeTokensSchema.parse(tokens)).toEqual(tokens);
      expect(Object.keys(TYPEFACES)).toContain(tokens.titleFont);
      expect(Object.keys(TYPEFACES)).toContain(tokens.textFont);
    });

    test("its text and series can be seen", () => {
      const { background, textColor, seriesColors } = tokens;
      expect(contrast(textColor, background)).toBeGreaterThanOrEqual(
        MIN_CONTRAST.text,
      );
      for (const color of seriesColors)
        expect(contrast(color, background)).toBeGreaterThanOrEqual(
          MIN_CONTRAST.series,
        );
    });

    test("its series can be told apart", () => {
      for (const [index, color] of tokens.seriesColors.entries())
        for (const other of tokens.seriesColors.slice(index + 1))
          expect(colord(color).delta(other)).toBeGreaterThan(MIN_DIFFERENCE);
    });
  },
);

test("mix blends two colors", () => {
  expect(mix("#000000", "#ffffff", 0.2)).toBe("#cccccc");
});

test("a new background keeps the text readable", () => {
  const { editorial } = moraThemes;
  expect(withBackground(editorial, "#fbfaf7")).toEqual({
    ...editorial,
    background: "#fbfaf7",
  });
  for (const background of ["#15182b", "#777777", "#ffffff"]) {
    const { textColor } = withBackground(
      { ...editorial, textColor: background },
      background,
    );
    expect(contrast(textColor, background)).toBeGreaterThanOrEqual(
      MIN_CONTRAST.text,
    );
  }
});

describe("resolveTheme", () => {
  const custom: Theme = {
    id: crypto.randomUUID(),
    name: "Mine",
    library: "economist",
    tokens: { ...moraThemes.report, lineWidth: 5 },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const available = {
    library: { economist: { tokens: moraThemes.corporate } },
    custom: [custom],
  };

  test("finds themes of every origin", () => {
    expect(resolveTheme({ origin: "mora", key: "social" }, available)).toEqual({
      library: null,
      tokens: moraThemes.social,
    });
    expect(
      resolveTheme({ origin: "library", key: "economist" }, available),
    ).toEqual({ library: "economist", tokens: moraThemes.corporate });
    expect(
      resolveTheme({ origin: "custom", id: custom.id }, available),
    ).toEqual({ library: "economist", tokens: custom.tokens });
  });

  test("a theme that no longer exists becomes the default one", () => {
    const fallback = resolveTheme(defaultTheme, available);
    for (const key of ["gone", "constructor"]) {
      expect(resolveTheme({ origin: "library", key }, available)).toEqual(
        fallback,
      );
      expect(resolveTheme({ origin: "mora", key }, available)).toEqual(
        fallback,
      );
    }
    expect(
      resolveTheme({ origin: "custom", id: crypto.randomUUID() }, available),
    ).toEqual(fallback);
  });

  test("a chart changes only what it says", () => {
    const theme = resolveTheme(defaultTheme, available);
    expect(withStyle(theme, { lineWidth: 1 }).tokens).toEqual({
      ...theme.tokens,
      lineWidth: 1,
    });
  });

  test("a brand overrides colors and typefaces except on custom themes", () => {
    const brand = {
      colors: [
        { name: "Main", value: "#112233" },
        { name: "Accent", value: "#445566" },
      ],
      titleFont: "Manrope",
      textFont: "DM Sans",
    };

    const mora = resolveTheme(defaultTheme, available);
    expect(applyBrand(mora, defaultTheme, brand)).toEqual({
      library: null,
      tokens: {
        ...mora.tokens,
        seriesColors: ["#112233", "#445566"],
        titleFont: "Manrope",
        textFont: "DM Sans",
      },
    });

    const libraryRef = { origin: "library" as const, key: "economist" };
    const library = resolveTheme(libraryRef, available);
    expect(applyBrand(library, libraryRef, brand)).toEqual({
      library: "economist",
      tokens: {
        ...library.tokens,
        seriesColors: ["#112233", "#445566"],
        titleFont: "Manrope",
        textFont: "DM Sans",
      },
    });

    const customRef = { origin: "custom" as const, id: custom.id };
    const resolvedCustom = resolveTheme(customRef, available);
    expect(applyBrand(resolvedCustom, customRef, brand)).toEqual(
      resolvedCustom,
    );

    expect(applyBrand(mora, defaultTheme, null)).toEqual(mora);
  });
});

const fonts = (...weights: number[]) =>
  weights.map((weight) => ({ weight, italic: false }));
const share = (list: { weight: number; italic: boolean }[]) =>
  shareWeights(list).map(({ font, weights: [from, to] }) => [
    font.weight,
    from,
    to,
  ]);

describe("typefaces of the user", () => {
  test("every weight is drawn with a font it really has", () => {
    expect(share(fonts(400))).toEqual([[400, 1, 1000]]);
    expect(share(fonts(700, 400))).toEqual([
      [400, 1, 599],
      [700, 600, 1000],
    ]);
    expect(share(fonts(300, 800))).toEqual([
      [300, 1, 599],
      [800, 600, 1000],
    ]);
    expect(share(fonts(400, 500, 600, 700))).toEqual([
      [400, 1, 499],
      [500, 500, 599],
      [600, 600, 699],
      [700, 700, 1000],
    ]);
    expect(share([])).toEqual([]);
  });

  test("italics are only used if there is nothing else", () => {
    const italic = { weight: 400, italic: true };
    expect(share([italic, ...fonts(700)])).toEqual([[700, 1, 1000]]);
    expect(share([italic])).toEqual([[400, 1, 1000]]);
  });

  test("a deleted one is replaced by the default one", () => {
    expect(fontFamily("Mine")).toBe(`'Mine', ${TYPEFACES["DM Sans"]}`);
  });
});
