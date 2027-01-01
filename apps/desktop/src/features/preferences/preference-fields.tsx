import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { ChoiceGroup } from "#shared/components/choice-group";
import type {
  Appearance,
  Language,
  NumberFormat,
  TimeFormat,
} from "@mora/core";
import { createFormatter, listTimeZones } from "@mora/i18n";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@mora/ui/components/combobox";
import { Field, FieldLabel } from "@mora/ui/components/field";

import { AppearancePreview } from "./appearance-preview";

/** Props of every field: the onboarding and the settings use them the same way. */
interface FieldProps<Value> {
  value: Value;
  onValueChange: (value: Value) => void;
}

/** Writes an example with each format, whatever the one in use. */
const example = (
  language: Language,
  numberFormat: NumberFormat,
  timeFormat: TimeFormat,
) => createFormatter({ language, numberFormat, timeFormat, timeZone: "UTC" });

const EXAMPLE_TIME = "2025-12-31T18:30:00.000Z";

/** Each language is written in its own language, so anyone finds theirs. */
export function LanguageField(props: FieldProps<Language>) {
  const { t } = useTranslation();
  return (
    <ChoiceGroup
      {...props}
      label={t("preferences.language")}
      columns={2}
      choices={[
        { value: "es", label: t("choices.spanish") },
        { value: "en", label: t("choices.english") },
      ]}
    />
  );
}

/** Light, dark or the one of the operating system. */
export function AppearanceField(props: FieldProps<Appearance>) {
  const { t } = useTranslation();
  return (
    <ChoiceGroup
      {...props}
      label={t("preferences.appearance")}
      columns={3}
      choices={(["system", "light", "dark"] as const).map((value) => ({
        value,
        label: t(`choices.${value}`),
        preview: <AppearancePreview value={value} />,
      }))}
    />
  );
}

/** Thousands and decimal separators. */
export function NumberFormatField({
  language,
  ...props
}: FieldProps<NumberFormat> & { language: Language }) {
  const { t } = useTranslation();
  const places = {
    "comma-dot": t("preferences.commaDot"),
    "dot-comma": t("preferences.dotComma"),
    "space-comma": t("preferences.spaceComma"),
  };
  return (
    <ChoiceGroup
      {...props}
      label={t("preferences.numberFormat")}
      choices={(["comma-dot", "dot-comma", "space-comma"] as const).map(
        (value) => ({
          value,
          label: example(language, value, "24h").number(1234.56),
          hint: places[value],
        }),
      )}
    />
  );
}

/** 12 or 24 hours. */
export function TimeFormatField({
  language,
  ...props
}: FieldProps<TimeFormat> & { language: Language }) {
  const { t } = useTranslation();
  return (
    <ChoiceGroup
      {...props}
      label={t("preferences.timeFormat")}
      columns={2}
      choices={(["24h", "12h"] as const).map((value) => ({
        value,
        label: example(language, "comma-dot", value).time(EXAMPLE_TIME),
      }))}
    />
  );
}

/** Time zone, found by city, country or difference with UTC. */
export function TimeZoneField({
  language,
  value,
  onValueChange,
}: FieldProps<string> & { language: Language }) {
  const { t } = useTranslation();
  const zones = useMemo(
    () => listTimeZones(language, value),
    [language, value],
  );
  const labels = useMemo(
    () => new Map(zones.map(({ id, label }) => [id, label])),
    [zones],
  );
  return (
    <Field>
      <FieldLabel htmlFor="time-zone" className="text-[0.8125rem]">
        {t("preferences.timeZone")}
      </FieldLabel>
      <Combobox
        items={zones.map(({ id }) => id)}
        itemToStringLabel={(id: string) => labels.get(id) ?? id}
        value={value}
        onValueChange={(id) => {
          if (id) onValueChange(id);
        }}
      >
        <ComboboxInput id="time-zone" className="h-9" />
        <ComboboxContent>
          <ComboboxEmpty>{t("preferences.noTimeZones")}</ComboboxEmpty>
          <ComboboxList>
            {(id: string) => (
              <ComboboxItem key={id} value={id}>
                {labels.get(id)}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}
