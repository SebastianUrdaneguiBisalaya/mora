import createDOMPurify, { type WindowLike } from "dompurify";

/** Maximum accepted SVG logo size in UTF-8 bytes (512 KiB). */
export const MAX_SVG_BYTES = 512 * 1024;

/** Why an uploaded SVG logo was rejected. */
export type SvgErrorCode = "too-large" | "not-svg" | "empty";

/** Raised when an SVG cannot be accepted as a brand logo. */
export class SvgError extends Error {
  override name = "SvgError";

  constructor(readonly code: SvgErrorCode) {
    super(`Invalid SVG: ${code}`);
  }
}

/** DOM globals required to parse, sanitize and serialize an SVG. */
export interface SvgDom {
  window: WindowLike;
  DOMParser: typeof globalThis.DOMParser;
  XMLSerializer?: typeof globalThis.XMLSerializer;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const REFERENCE_ATTRS = new Set(["href", "xlink:href", "src", "poster"]);
const SAFE_DATA_IMAGE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_FRAGMENT = /^#[^\s]+$/;
const FORBIDDEN_TAGS = [
  "script",
  "foreignObject",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
  "audio",
  "video",
  "canvas",
  "form",
  "input",
  "button",
  "a",
  "set",
  "animate",
  "animateMotion",
  "animateTransform",
];

const isSafeReference = (value: string): boolean => {
  const trimmed = value.trim();
  return SAFE_FRAGMENT.test(trimmed) || SAFE_DATA_IMAGE.test(trimmed);
};

const hasUnsafeUrl = (value: string): boolean => {
  const normalized = value.replaceAll(/\/\*[\s\S]*?\*\//g, "");
  // Backslash escapes can obfuscate `url(` or `@import` in CSS parsers.
  if (normalized.includes("\\")) return true;
  const urlPattern = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
  let match: RegExpExecArray | null;
  while ((match = urlPattern.exec(normalized)) !== null) {
    const target = match[1] ?? match[2] ?? match[3] ?? "";
    if (!isSafeReference(target)) return true;
  }
  return false;
};

/** Removes `@import` rules and any CSS declarations referencing external URLs. */
const sanitizeCss = (raw: string): string => {
  const withoutComments = raw.replaceAll(/\/\*[\s\S]*?\*\//g, "");
  const withoutImports = withoutComments.replaceAll(
    /@import\b[^;]*(?:;|$)/gi,
    "",
  );
  // Drop `@font-face` blocks that point outside embedded raster images/fragments.
  const withoutUnsafeFaces = withoutImports.replaceAll(
    /@font-face\s*\{[^}]*\}/gi,
    (block) => (hasUnsafeUrl(block) ? "" : block),
  );
  // Strip any remaining rule declaration containing unsafe `url(...)` or escapes.
  return withoutUnsafeFaces
    .replaceAll(/([^{};]+:[^{};]+)(;?)/g, (_full, declaration: string, end) =>
      hasUnsafeUrl(declaration) || /expression\s*\(/i.test(declaration)
        ? ""
        : `${declaration}${end}`,
    )
    .replaceAll(
      /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi,
      (full, d, s, u) => (isSafeReference(d ?? s ?? u ?? "") ? full : "none"),
    )
    .trim();
};

const sanitizeStyleDeclaration = (value: string): string =>
  value
    .split(";")
    .map((part) => part.trim())
    .filter(
      (part) =>
        part.length > 0 &&
        !hasUnsafeUrl(part) &&
        !/expression\s*\(/i.test(part),
    )
    .join("; ");

const sanitizeElementTree = (root: Element) => {
  const elements = [root, ...Array.from(root.querySelectorAll("*"))];
  for (const el of elements) {
    if (el.localName.toLowerCase() === "style") {
      const cleaned = sanitizeCss(el.textContent ?? "");
      if (cleaned) el.textContent = cleaned;
      else el.remove();
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      const lower = attr.name.toLowerCase();
      if (REFERENCE_ATTRS.has(lower)) {
        if (!isSafeReference(attr.value)) el.removeAttribute(attr.name);
        continue;
      }
      if (lower === "style") {
        const cleaned = sanitizeStyleDeclaration(attr.value);
        if (cleaned) el.setAttribute(attr.name, cleaned);
        else el.removeAttribute(attr.name);
        continue;
      }
      if (/url\s*\(/i.test(attr.value) && hasUnsafeUrl(attr.value))
        el.removeAttribute(attr.name);
    }
  }
  if (root.namespaceURI !== SVG_NS && !root.hasAttribute("xmlns"))
    root.setAttribute("xmlns", SVG_NS);
};

/**
 * Keeps the copies of a shape, which many logos have, but not copies of
 * copies: a few of those, nested, would freeze the app when drawn.
 */
const removeNestedUses = (root: Element) => {
  const uses = Array.from(root.querySelectorAll("use"));
  const nested = uses.filter((use) => {
    const target = use.getAttribute("href") ?? use.getAttribute("xlink:href");
    return uses.some((other) => {
      for (
        let parent: Element | null = other;
        parent;
        parent = parent.parentElement
      )
        if (`#${parent.id}` === target) return true;
      return false;
    });
  });
  for (const use of nested) use.remove();
};

/** Without a size, some webviews draw the image at 0 or at another shape. */
const setSize = (svg: Element) => {
  const [, , width = 0, height = 0] = (svg.getAttribute("viewBox") ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (!(width > 0 && height > 0)) return;
  const isFixed = (name: string) =>
    /^[\d.]+(?:px)?$/.test(svg.getAttribute(name) ?? "");
  if (isFixed("width") && isFixed("height")) return;
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
};

const findSvgRoot = (node: ParentNode): Element | null => {
  for (const child of Array.from(node.children)) {
    if (child.localName.toLowerCase() === "svg") return child;
  }
  return node.querySelector("svg");
};

/**
 * Validates and sanitizes an SVG logo so it can be stored and displayed as an
 * `<img>` without scripts, event handlers, `foreignObject` or external loads.
 */
export const sanitizeSvg = (raw: string, dom?: SvgDom): string => {
  const bytes = new TextEncoder().encode(raw).byteLength;
  if (bytes > MAX_SVG_BYTES) throw new SvgError("too-large");

  const trimmed = raw.trim();
  if (!trimmed) throw new SvgError("empty");

  const env: SvgDom = dom ?? {
    window: globalThis.window,
    DOMParser: globalThis.DOMParser,
    XMLSerializer: globalThis.XMLSerializer,
  };
  const parser = new env.DOMParser();
  const parsed = parser.parseFromString(trimmed, "image/svg+xml");
  if (parsed.getElementsByTagName("parsererror").length > 0)
    throw new SvgError("not-svg");

  const root = parsed.documentElement;
  if (!root || root.localName.toLowerCase() !== "svg")
    throw new SvgError("not-svg");
  const explicitNs = root.getAttribute("xmlns");
  if (explicitNs && explicitNs !== SVG_NS) throw new SvgError("not-svg");
  if (
    parsed.contentType === "image/svg+xml" &&
    root.namespaceURI &&
    root.namespaceURI !== SVG_NS
  )
    throw new SvgError("not-svg");

  const purify = createDOMPurify(env.window);
  if (!purify.isSupported)
    throw new Error("DOMPurify is not supported in this environment");
  const cleaned = purify.sanitize(root.outerHTML, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ["use"],
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: ["action", "formaction", "srcdoc", "ping"],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: true,
    RETURN_DOM: true,
  });

  const svg = cleaned ? findSvgRoot(cleaned) : null;
  if (!svg) throw new SvgError("not-svg");

  sanitizeElementTree(svg);
  removeNestedUses(svg);
  setSize(svg);
  if (env.XMLSerializer) return new env.XMLSerializer().serializeToString(svg);
  return svg.outerHTML;
};

/** Encodes a UTF-8 SVG string as Base64 for storing in the image repository. */
export const encodeSvgBase64 = (svg: string): string => {
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
