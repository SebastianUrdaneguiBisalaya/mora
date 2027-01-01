import { type ComponentProps, useId } from "react";
import { useTranslation } from "react-i18next";

import { ChoiceGroup } from "#shared/components/choice-group";
import type {
  Appearance,
  Language,
  NumberFormat,
  TimeFormat,
} from "@mora/core";
import { Field, FieldLabel } from "@mora/ui/components/field";

import { AppearancePreview } from "./appearance-preview";
import {
  timeFormatOptions,
  useLanguageOptions,
  useNumberFormatOptions,
} from "./preference-options";
import { TimeZoneCombobox } from "./time-zone-combobox";

/** Props of every field: the onboarding and the settings use them the same way. */
interface FieldProps<Value> {
  value: Value;
  onValueChange: (value: Value) => void;
}

/** Each language is written in its own language, so anyone finds theirs. */
export function LanguageField(props: FieldProps<Language>) {
  const { t } = useTranslation();
  return (
    <ChoiceGroup
      {...props}
      label={t("preferences.language")}
      columns={2}
      choices={useLanguageOptions()}
    />
  );
}

/** Light, dark or the one of the operating system. */
export function AppearanceField(
  props: FieldProps<Appearance> &
    Pick<ComponentProps<typeof ChoiceGroup>, "size" | "labelHidden">,
) {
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
  return (
    <ChoiceGroup
      {...props}
      label={t("preferences.numberFormat")}
      choices={useNumberFormatOptions(language)}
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
      choices={timeFormatOptions(language)}
    />
  );
}

/** Time zone, with its label above. */
export function TimeZoneField(
  props: FieldProps<string> & { language: Language },
) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id} className="text-[0.8125rem]">
        {t("preferences.timeZone")}
      </FieldLabel>
      <TimeZoneCombobox id={id} {...props} />
    </Field>
  );
}
