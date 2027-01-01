import type { NumberFormat, Profile } from "@mora/core";

/** The part of the profile that changes how everything is shown. */
export type Preferences = Pick<
  Profile,
  "language" | "appearance" | "numberFormat" | "timeZone" | "timeFormat"
>;

const detectNumberFormat = (locale: string): NumberFormat => {
  const parts = new Intl.NumberFormat(locale, {
    useGrouping: true,
  }).formatToParts(1234.5);
  const decimal = parts.find(({ type }) => type === "decimal")?.value;
  const group = parts.find(({ type }) => type === "group")?.value;
  if (decimal === ".") return "comma-dot";
  return group === "." ? "dot-comma" : "space-comma";
};

/** Best guess for someone without a profile, from the settings of their system. */
export const detectPreferences = (
  locale: string,
  timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone,
): Preferences => {
  const { hour12 } = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
  }).resolvedOptions();
  return {
    language: /^es\b/i.test(locale) ? "es" : "en",
    appearance: "system",
    numberFormat: detectNumberFormat(locale),
    timeZone,
    timeFormat: hour12 ? "12h" : "24h",
  };
};
