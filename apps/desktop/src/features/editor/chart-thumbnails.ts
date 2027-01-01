import type { ChartType } from "@mora/core";

const files = import.meta.glob<string>("../../shared/assets/charts/*.svg", {
  eager: true,
  import: "default",
  query: "?url",
});

/** Picture of a chart type: one of Flint's examples, in greys and without texts. */
export const thumbnailOf = (type: ChartType): string | undefined =>
  files[`../../shared/assets/charts/${type}.svg`];
