import { useTranslation } from "react-i18next";

import type { Language, NumberFormat, TimeFormat } from "@mora/core";
import { createFormatter } from "@mora/i18n";

/** Writes an example with each format, whatever the one in use. */
const example = (
  language: Language,
  numberFormat: NumberFormat,
  timeFormat: TimeFormat,
) => createFormatter({ language, numberFormat, timeFormat, timeZone: "UTC" });

const EXAMPLE_TIME = "2025-12-31T18:30:00.000Z";

/** Each language is written in its own language, so anyone finds theirs. */
export const useLanguageOptions = () => {
  const { t } = useTranslation();
  return [
    { value: "es", label: t("choices.spanish") },
    { value: "en", label: t("choices.english") },
  ] as const;
};

/** The same figure with each format, and where it is used. */
export const useNumberFormatOptions = (language: Language) => {
  const { t } = useTranslation();
  const places = {
    "comma-dot": t("preferences.commaDot"),
    "dot-comma": t("preferences.dotComma"),
    "space-comma": t("preferences.spaceComma"),
  };
  return (["comma-dot", "dot-comma", "space-comma"] as const).map((value) => ({
    value,
    label: example(language, value, "24h").number(1234.56),
    hint: places[value],
  }));
};

/** The same time with each format. */
export const timeFormatOptions = (language: Language) =>
  (["24h", "12h"] as const).map((value) => ({
    value,
    label: example(language, "comma-dot", value).time(EXAMPLE_TIME),
  }));
