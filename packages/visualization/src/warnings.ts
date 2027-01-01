import type { ChartWarning as FlintWarning } from "flint-chart/core";
import type { TFunction } from "i18next";

/** Something the user should know about a chart that was drawn. */
export interface ChartWarning {
  code: WarningCode;
  /** In the language of the chart. */
  message: string;
}

/** What each code of Flint means for the user. The rest are about its layout. */
const CODES = {
  overflow: "hiddenValues",
  "color-folded": "groupedValues",
  "implicit-aggregate": "combinedRows",
  "map-rows-combined": "combinedRows",
  "map-unmatched-keys": "unknownPlaces",
  "map-aggregate-rows": "unknownPlaces",
  "map-regions-not-drawn": "unknownPlaces",
  "map-total-on-choropleth": "totalOnMap",
  "dots-crowded": "crowded",
  "too-many-groups-pyramid": "twoGroups",
  "negative-values-pyramid": "negativeValues",
  "map-labels-dropped": "hiddenLabels",
} as const;
export type WarningCode = (typeof CODES)[keyof typeof CODES];

const isKnown = (code: string): code is keyof typeof CODES =>
  Object.hasOwn(CODES, code);

/**
 * Flint's warnings as messages for the interface, one of each. `titleOf`
 * gives the title of a field and `fieldOf` the field of a channel of Flint.
 */
export const toWarnings = (
  warnings: readonly FlintWarning[],
  titleOf: (field: string) => string | undefined,
  fieldOf: (channel: string) => string | undefined,
  t: TFunction,
): ChartWarning[] => {
  const messages = warnings.flatMap(
    ({ code, field, channel }): ChartWarning[] => {
      if (!isKnown(code)) return [];
      const name = field ?? (channel && fieldOf(channel)) ?? "";
      const column = titleOf(name) ?? name;
      return [
        {
          code: CODES[code],
          message: t(`chart.warnings.${CODES[code]}`, { column }),
        },
      ];
    },
  );
  return [...new Map(messages.map((item) => [item.message, item])).values()];
};
