import { queryOptions } from "@tanstack/react-query";
import type { TFunction } from "i18next";

import { displaySvg } from "#utils/display-svg";
import type { ChartTheme } from "@mora/chart-themes";
import type { Chart } from "@mora/core";
import { type ChartPreferences, renderChart } from "@mora/visualization";

/** Larger than the card, so the texts do not take all the room. */
const SIZE = { width: 280, height: 180 };
const VALUES = {
  online: [148, 172, 190, 214, 251, 289, 322, 367, 405, 452, 513, 574],
  store: [320, 312, 335, 341, 330, 352, 360, 348, 366, 371, 380, 402],
  wholesale: [610, 604, 598, 590, 585, 571, 566, 559, 548, 540, 527, 512],
};

/** Drawing one takes a while. In turns, the window answers between them. */
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(draw: () => Promise<T>): Promise<T> => {
  const next = turn
    .then(() => new Promise((resolve) => setTimeout(resolve)))
    .then(draw);
  // One that fails does not stop the others.
  turn = next.catch(() => undefined);
  return next;
};

/** The same small chart with any theme, to compare them. */
export const themePreviewQuery = (
  { library, tokens }: ChartTheme,
  preferences: ChartPreferences,
  t: TFunction,
) =>
  queryOptions({
    queryKey: ["theme-preview", library, tokens, preferences],
    queryFn: () =>
      inTurn(async () => {
        const month = t("editor.themePanel.sample.month");
        const sales = t("editor.themePanel.sample.sales");
        const channel = t("editor.themePanel.sample.channel");
        const chart: Chart = {
          type: "line",
          datasetId: "00000000-0000-4000-8000-000000000000",
          encodings: {
            x: { column: month, aggregation: null },
            y: { column: sales, aggregation: null },
            color: { column: channel, aggregation: null },
          },
          options: {},
        };
        const rows = (["online", "store", "wholesale"] as const).flatMap(
          (series) =>
            VALUES[series].map((value, index) => [
              `2025-${String(index + 1).padStart(2, "0")}-01`,
              t(`editor.themePanel.sample.${series}`),
              value,
            ]),
        );
        const { svg } = await renderChart(
          chart,
          {
            columns: [
              { name: month, type: "date" },
              { name: channel, type: "text" },
              { name: sales, type: "number" },
            ],
            rows,
          },
          SIZE,
          preferences,
          { library, tokens },
        );
        return displaySvg(svg);
      }),
    // It only depends on its key.
    staleTime: Infinity,
    throwOnError: false,
  });
