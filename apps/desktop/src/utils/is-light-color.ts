import type { Color } from "@mora/core";

/** Whether dark text is easier to read than light text over a color. */
export const isLightColor = (color: Color): boolean => {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5]
    .map((start) => Number.parseInt(color.slice(start, start + 2), 16) / 255)
    .map((value) =>
      value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  // Above this luminance, black has more contrast than white (WCAG).
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179;
};
