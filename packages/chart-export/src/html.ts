import type { ComposedPiece, PieceContext } from "@mora/design-system";
import { escape } from "@mora/design-system";
import { createFormatter, createTranslator } from "@mora/i18n";
import { displayCell } from "@mora/visualization";

// Only fixed code runs. Labels travel in escaped attributes, never in JavaScript.
const script = `
const tip=document.querySelector("output");
for(const mark of document.querySelectorAll("button")){
 function show(){
 const rect=mark.getBoundingClientRect();
 tip.textContent=mark.getAttribute("aria-label");
 tip.hidden=false;
 tip.style.left=Math.max(0,Math.min(rect.left,innerWidth-tip.offsetWidth))+"px";
 tip.style.top=Math.max(0,rect.bottom+8+tip.offsetHeight>innerHeight?rect.top-tip.offsetHeight-8:rect.bottom+8)+"px";
 }
 mark.onfocus=mark.onpointerenter=mark.onclick=show;
 mark.onblur=mark.onpointerleave=()=>{tip.hidden=true};
}
window.onscroll=window.onresize=()=>{tip.hidden=true};
`;

/** The overlay uses piece pixels, independent of the SVG's internal viewBox. */
export async function interactive(
  svg: string,
  { charts, size }: ComposedPiece,
  preferences: PieceContext["preferences"],
  title: string,
) {
  const translator = createTranslator();
  await translator.init({ lng: preferences.language });
  const formatter = createFormatter({ ...preferences, timeZone: "UTC" });
  const targets = charts
    .flatMap(({ columns, marks }) => {
      const types = new Map(columns.map((c) => [c.name, c.type]));
      return marks.map(({ frame, values }) => {
        const label = Object.entries(values)
          .map(([key, value]) => {
            const formatted =
              value === null
                ? translator.t("chartExport.missing")
                : typeof value === "boolean"
                  ? translator.t(value ? "chartExport.yes" : "chartExport.no")
                  : displayCell(value, types.get(key) ?? "text", formatter);
            return key + ": " + formatted;
          })
          .join("\n");
        const width = Math.max(frame.width, 12),
          height = Math.max(frame.height, 12);
        const style = `left:${(100 * (frame.x + (frame.width - width) / 2)) / size.width}%;top:${(100 * (frame.y + (frame.height - height) / 2)) / size.height}%;width:${(100 * width) / size.width}%;height:${(100 * height) / size.height}%`;
        return `<button style="${style}" aria-label="${escape(label)}"></button>`;
      });
    })
    .join("");
  const nonce = crypto.randomUUID().replaceAll("-", "");
  return `<!doctype html><html lang="${preferences.language}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<title>${escape(title)}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;font:1rem system-ui}
main{position:relative;margin:auto;max-width:${size.width}px;overflow:hidden}
main>svg{display:block;width:100%;height:auto}
button{position:absolute;background:transparent;border:0;padding:0;cursor:help}
button:focus-visible{outline:3px solid Highlight;outline-offset:-3px}
output{position:fixed;pointer-events:none;background:Canvas;color:CanvasText;padding:.5em;border:1px solid;border-radius:.25em;white-space:pre-wrap;max-width:85vw;overflow-wrap:anywhere}
</style></head><body><main>${svg}${targets}</main><output hidden></output><script nonce="${nonce}">${script}</script></body></html>`;
}
