import type { Frame } from "@mora/core";

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** What XML does not accept, not even escaped. One of these breaks a file. */
// oxlint-disable-next-line no-control-regex
const INVALID = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;

/** Text that is safe inside an SVG, also in an attribute. */
export const escape = (text: string): string =>
  text
    .replace(INVALID, "")
    .replace(/[&<>"']/g, (character) => ENTITIES[character] ?? character);

type Value = string | number | undefined;

const write = (value: string | number) =>
  typeof value === "number"
    ? String(Math.round(value * 100) / 100)
    : escape(value);

/** Writes an element. `content` is SVG already; attributes are escaped. */
export const element = (
  name: string,
  attributes: Readonly<Record<string, Value>>,
  content = "",
): string => {
  const written = Object.entries(attributes)
    .flatMap(([key, value]) =>
      value === undefined ? [] : [` ${key}="${write(value)}"`],
    )
    .join("");
  return content
    ? `<${name}${written}>${content}</${name}>`
    : `<${name}${written}/>`;
};

/**
 * Places an SVG inside another one. Its identifiers get a prefix, because two
 * charts repeat them and each would be cut with the shapes of the other.
 */
export const embed = (svg: string, { x, y }: Frame, prefix: string): string =>
  svg
    .replace(/ id="([^"]+)"/g, ` id="${prefix}$1"`)
    .replace(/url\((["']?)#/g, `url($1#${prefix}`)
    .replace(/((?:xlink:)?href)="#/g, `$1="#${prefix}`)
    .replace("<svg", `<svg x="${write(x)}" y="${write(y)}"`);
