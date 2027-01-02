import type { Typeface } from "@mora/core";

/** The weights that Mora draws with. */
const WEIGHTS = [400, 500, 600, 700] as const;

/** In the order that CSS looks for another weight when one is missing. */
const distance = (wanted: number, weight: number) => {
  const gap = Math.abs(weight - wanted);
  if (wanted <= 500)
    // From 400 to 500 it goes up, then down, and at last over 500.
    return weight >= wanted && weight <= 500
      ? gap
      : gap + (weight < wanted ? 1000 : 2000);
  return weight >= wanted ? gap : gap + 1000;
};

/**
 * Shares out every weight between the fonts that a typeface has. A weight that
 * is missing uses the closest one, so no program invents a false bold and the
 * editor and the exported files look the same.
 */
export const shareWeights = <T extends Pick<Typeface, "weight" | "italic">>(
  fonts: readonly T[],
): { font: T; weights: [number, number] }[] => {
  // Mora does not write in italics, unless the typeface has nothing else.
  const straight = fonts.filter(({ italic }) => !italic);
  const candidates = straight.length > 0 ? straight : fonts;
  const shares: { font: T; weights: [number, number] }[] = [];
  for (const wanted of WEIGHTS) {
    const [font] = candidates.toSorted(
      (a, b) => distance(wanted, a.weight) - distance(wanted, b.weight),
    );
    if (!font) return [];
    const last = shares.at(-1);
    if (last?.font === font) last.weights[1] = wanted;
    else {
      if (last) last.weights[1] = wanted - 1;
      shares.push({ font, weights: [last ? wanted : 1, wanted] });
    }
  }
  const last = shares.at(-1);
  if (last) last.weights[1] = 1000;
  return shares;
};
