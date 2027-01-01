import { describe, expect, test } from "bun:test";

import { JSDOM } from "jsdom";

import {
  encodeSvgBase64,
  MAX_SVG_BYTES,
  sanitizeSvg,
  type SvgDom,
  SvgError,
} from "./sanitize-svg";

const createTestDom = (): SvgDom => {
  const { window } = new JSDOM("");
  return {
    window,
    DOMParser: window.DOMParser,
    XMLSerializer: window.XMLSerializer,
  };
};

const dom = createTestDom();

const expectCode = (input: string, code: SvgError["code"]) => {
  try {
    sanitizeSvg(input, dom);
    throw new Error("Expected SvgError");
  } catch (error) {
    expect(error).toBeInstanceOf(SvgError);
    if (error instanceof SvgError) expect(error.code).toBe(code);
  }
};

const sized = (attributes: string) =>
  sanitizeSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}><path d="M0 0h1"/></svg>`,
    dom,
  );

describe("sanitizeSvg", () => {
  test("keeps clean vector geometry and internal references", () => {
    const clean = sanitizeSvg(
      `<svg viewBox="0 0 100 100">
        <defs>
          <linearGradient id="g"><stop offset="0" stop-color="#5b2fb8"/></linearGradient>
          <linearGradient id="g2" href="#g"/>
        </defs>
        <rect width="100" height="100" fill="url(#g2)"/>
        <circle id="shape" cx="50" cy="50" r="20"/>
      </svg>`,
      dom,
    );
    expect(clean.match(/xmlns=/g)).toHaveLength(1);
    expect(clean).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(clean).toContain('fill="url(#g2)"');
    expect(clean).toContain('href="#g"');
    expect(clean).toContain("<circle");
  });

  test("keeps copies of a shape, but not copies of copies", () => {
    const clean = sanitizeSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">
        <path id="a" d="M0 0h1"/>
        <g id="b"><use href="#a"/><use xlink:href="#a"/></g>
        <use href="#b"/>
        <use href="https://evil.example/x.svg#a"/>
      </svg>`,
      dom,
    );
    expect(clean.match(/href="#a"/g)).toHaveLength(2);
    expect(clean).not.toContain("#b");
    expect(clean).not.toContain("evil");
  });

  test("gives a size to a logo that only has proportions", () => {
    expect(sized('viewBox="0 0 120 40" width="100%"')).toMatch(
      /width="120"[^>]*height="40"|height="40"[^>]*width="120"/,
    );
    expect(sized('viewBox="0 0 120 40" width="60" height="20"')).toContain(
      'width="60"',
    );
  });

  test("keeps embedded raster image data URIs and rejects other URIs", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    const clean = sanitizeSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
        <image href="${png}" width="10" height="10"/>
        <image href="https://evil.example/tracker.png" width="10" height="10"/>
        <image xlink:href="javascript:alert(1)" width="10" height="10"/>
        <image href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" width="10" height="10"/>
      </svg>`,
      dom,
    );
    expect(clean).toContain(png);
    expect(clean).not.toContain("evil.example");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("image/svg+xml");
  });

  test("strips scripts, event handlers and foreignObject", () => {
    const clean = sanitizeSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
        <script>alert(1)</script>
        <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">hi</div></foreignObject>
        <rect width="10" height="10" onclick="steal()" onerror="bad()"/>
      </svg>`,
      dom,
    );
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("foreignObject");
    expect(clean).not.toContain("onload");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onerror");
    expect(clean).toContain("<rect");
  });

  test("removes @import and external url() references from styles and attributes", () => {
    const clean = sanitizeSvg(
      `<svg xmlns="http://www.w3.org/2000/svg">
        <style>
          @import url("https://evil.example/font.css");
          @font-face { font-family: X; src: url("https://evil.example/x.woff2"); }
          .a { fill: #112233; }
          .b { background: url("https://evil.example/bg.png"); }
        </style>
        <rect class="a" style="fill: #ff0000; filter: url(https://evil.example/f.svg#x)" width="10" height="10"/>
        <rect fill="url(http://evil.example/grad.svg#g)" width="10" height="10"/>
      </svg>`,
      dom,
    );
    expect(clean).not.toContain("@import");
    expect(clean).not.toContain("evil.example");
    expect(clean).toContain("fill: #112233");
    expect(clean).toContain("fill: #ff0000");
  });

  test("strips processing instructions and CSS escape obfuscation", () => {
    const clean = sanitizeSvg(
      `<?xml-stylesheet type="text/xsl" href="https://evil.example/x.xsl"?>
      <svg xmlns="http://www.w3.org/2000/svg">
        <style>.a { fill: \\75 rl("https://evil.example/x"); }</style>
        <rect width="10" height="10"/>
      </svg>`,
      dom,
    );
    expect(clean).not.toContain("xml-stylesheet");
    expect(clean).not.toContain("evil.example");
  });

  test("rejects empty, non-SVG and oversized inputs with typed codes", () => {
    expectCode("   ", "empty");
    expectCode("<html><body>not svg</body></html>", "not-svg");
    expectCode('<svg xmlns="http://www.w3.org/1999/xhtml"></svg>', "not-svg");
    expectCode(`<svg>${"a".repeat(MAX_SVG_BYTES + 1)}</svg>`, "too-large");
  });

  test("rejects documents with XML parser errors", () => {
    expect(() => sanitizeSvg("<svg><unclosed></svg>", dom)).toThrow(SvgError);
  });

  test("encodes UTF-8 SVGs to Base64", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg"><text>Año</text></svg>';
    const encoded = encodeSvgBase64(svg);
    expect(Buffer.from(encoded, "base64").toString("utf8")).toBe(svg);
  });
});
