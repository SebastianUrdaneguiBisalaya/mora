import { DOMParser, type Element, type Node } from "@xmldom/xmldom";
import { z } from "zod";

import { element, escape } from "@mora/design-system";

const isElement = (node: Node): node is Element => node.nodeType === 1;
const tags = new Set(
  "svg g defs path rect circle ellipse polygon polyline line title desc image text tspan clipPath mask pattern linearGradient radialGradient stop marker use symbol a".split(
    " ",
  ),
);
const image = z
  .string()
  .regex(/^data:image\/(?:png|jpeg|svg\+xml);base64,[a-zA-Z0-9+/]+=*$/);
const local = /^#[\w.-]+$/;
const parser = new DOMParser({
  onError: () => {
    throw new Error("Invalid XML");
  },
});

/** A logo must not run code nor load anything from outside. */
const isSafe = (node: Element): boolean =>
  !/^(?:script|foreignObject)$/i.test(node.tagName) &&
  Array.from(node.attributes).every(
    ({ name, value }) =>
      !/^on/i.test(name) &&
      (!/^(?:xlink:)?href$/.test(name) ||
        local.test(value) ||
        /^data:image\/(?!svg)/.test(value)),
  ) &&
  Array.from(node.childNodes).filter(isElement).every(isSafe);

/**
 * A logo is a drawing of its own, already sanitized when it was chosen, so it
 * keeps what charts do not use: styles, classes and filters.
 */
function checkedImage(value: string) {
  image.parse(value);
  if (!value.startsWith("data:image/svg+xml")) return value;
  const bytes = Uint8Array.from(
    atob(value.slice(value.indexOf(",") + 1)),
    (c) => c.charCodeAt(0),
  );
  const text = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE/i.test(text)) throw new Error("Unexpected DTD");
  const root = parser.parseFromString(text, "image/svg+xml").documentElement;
  if (root?.tagName !== "svg" || !isSafe(root)) throw new Error("Unsafe image");
  return value;
}

/** Preserve only static drawing primitives, local references and escaped XML text. */
export function portableSvg(svg: string, transparent = false): string {
  if (/<!DOCTYPE/i.test(svg)) throw new Error("Unexpected DTD");
  const root = parser.parseFromString(svg, "image/svg+xml").documentElement;
  if (root?.tagName !== "svg") throw new Error("Expected SVG");
  const ids = new Set<string>();
  function draw(node: Element, depth: number): string {
    const tag = node.tagName;
    if (depth > 100 || !tags.has(tag))
      throw new Error("Unsupported SVG element");
    const attrs: Record<string, string> = Object.create(null);
    for (const { name, value } of Array.from(node.attributes)) {
      if (name.includes(":") && name !== "xml:space" && name !== "xlink:href")
        continue;
      if (name === "href" || name === "xlink:href") {
        if (tag === "image") attrs["xlink:href"] = checkedImage(value);
        else if (local.test(value)) attrs["xlink:href"] = value;
        continue;
      }
      if (
        /^(?:on|xmlns|class$|target$|rel$|data-|tabindex|pointer-events|cursor|aria-roledescription)/i.test(
          name,
        )
      )
        continue;
      if (name === "style") {
        for (const property of value.split(";")) {
          const match =
            /^\s*(font(?:-family|-weight|-size|-style)?|fill|stroke|opacity|text-anchor|letter-spacing|stop-color|stop-opacity)\s*:\s*([^;]+)$/.exec(
              property,
            );
          if (match?.[1] && match[2] && !/url|\\|\/\*/i.test(match[2])) {
            const shorthand = /^(\d+) ([\d.]+px) (.+)$/.exec(match[2]);
            if (match[1] === "font" && shorthand) {
              attrs["font-weight"] = shorthand[1] ?? "400";
              attrs["font-size"] = shorthand[2] ?? "";
              attrs["font-family"] = shorthand[3] ?? "";
            } else attrs[match[1]] = match[2];
          }
        }
        continue;
      }
      if (name === "id") {
        if (ids.has(value)) throw new Error("Duplicate SVG id");
        ids.add(value);
      }
      if (
        !/^(aria-|role$|d$|points$|id$)/.test(name) &&
        (/\\|\/\*/.test(value) ||
          (/url\s*\(/i.test(value) &&
            !/^url\(['"]?#[\w.-]+['"]?\)$/.test(value)))
      )
        throw new Error("External reference");
      attrs[name] = value;
    }
    if (depth === 0) {
      attrs.xmlns = "http://www.w3.org/2000/svg";
      attrs["xmlns:xlink"] = "http://www.w3.org/1999/xlink";
    }
    const children = Array.from(node.childNodes);
    const first = children.find((child) => child.nodeType === 1);
    const content = children
      .map((child) => {
        if (isElement(child)) {
          const item = child;
          // Both engines and composePiece paint the canvas before the drawing.
          if (
            transparent &&
            tag === "svg" &&
            item === first &&
            item.tagName === "rect"
          )
            return "";
          return draw(item, depth + 1);
        }
        return child.nodeType === 3 || child.nodeType === 4
          ? escape(child.nodeValue ?? "")
          : "";
      })
      .join("");
    return element(tag === "a" ? "g" : tag, attrs, content);
  }
  return draw(root, 0);
}
