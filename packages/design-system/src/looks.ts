import { mix } from "@mora/chart-themes";
import type { Color, PieceElement, ThemeTokens } from "@mora/core";

import type { TextLook } from "./text";

/** Role of a text that is an element of a composition. */
export type TextRole = Extract<PieceElement, { kind: "text" }>["role"];

/** Enough of the text color to read it, but less than the titles. */
const SECONDARY = 0.66;

/** Color of the texts that go with others. */
export const secondaryColor = ({ textColor, background }: ThemeTokens): Color =>
  mix(textColor, background, SECONDARY);

/** How the texts of a composition look. */
export const textLook = (role: TextRole, tokens: ThemeTokens): TextLook => {
  const body = { font: tokens.textFont, color: secondaryColor(tokens) };
  switch (role) {
    case "title":
      return {
        font: tokens.titleFont,
        color: tokens.textColor,
        size: 30,
        line: 1.2,
        weight: 600,
        spacing: -0.01,
        balanced: true,
      };
    case "subtitle":
      return {
        ...body,
        color: tokens.textColor,
        size: 13,
        line: 1.4,
        weight: 600,
      };
    case "caption":
      return { ...body, size: 11, line: 1.4, weight: 400 };
    default:
      return { ...body, size: 12.5, line: 1.52, weight: 400 };
  }
};
