import { useId } from "react";
import { useTranslation } from "react-i18next";

import {
  timeFormatOptions,
  TimeZoneCombobox,
  useLanguageOptions,
  useNumberFormatOptions,
} from "#features/preferences";
import { useUpdateProfile } from "#features/profile";
import { SettingRow } from "#shared/components/setting-row";
import type { Profile } from "@mora/core";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@mora/ui/components/select";
import { ToggleGroup, ToggleGroupItem } from "@mora/ui/components/toggle-group";

/** A setting with a short list of options. */
function SelectRow<Value extends string>({
  label,
  value,
  options,
  onValueChange,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string; hint?: string }[];
  onValueChange: (value: Value) => void;
}) {
  const id = useId();
  return (
    <SettingRow label={label} controlId={id}>
      <Select
        items={options}
        value={value}
        onValueChange={(next) => {
          if (next !== null && next !== value) onValueChange(next);
        }}
      >
        <SelectTrigger id={id} className="h-9! w-60 px-3">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
              {option.hint && (
                <span className="text-muted-foreground">{option.hint}</span>
              )}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

/** Language, and how numbers, dates and times are written. */
export function RegionSection({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const { mutate } = useUpdateProfile();
  const id = useId();
  const { language, numberFormat, timeZone, timeFormat } = profile;
  const numberFormats = useNumberFormatOptions(language);
  return (
    <div className="flex flex-col">
      <SelectRow
        label={t("preferences.language")}
        value={language}
        options={useLanguageOptions()}
        onValueChange={(next) => mutate({ language: next })}
      />
      <SelectRow
        label={t("preferences.numberFormat")}
        value={numberFormat}
        options={numberFormats}
        onValueChange={(next) => mutate({ numberFormat: next })}
      />
      <SettingRow
        label={t("preferences.timeZone")}
        hint={t("settings.timeZoneHint")}
        controlId={id}
      >
        <div className="w-60">
          <TimeZoneCombobox
            id={id}
            language={language}
            value={timeZone}
            onValueChange={(next) => {
              if (next !== timeZone) mutate({ timeZone: next });
            }}
          />
        </div>
      </SettingRow>
      <SettingRow label={t("preferences.timeFormat")}>
        <ToggleGroup
          aria-label={t("preferences.timeFormat")}
          value={[timeFormat]}
          onValueChange={([next]) => {
            // Pressing the active one again clears it, but one is always needed.
            const option = timeFormatOptions(language).find(
              (item) => item.value === next,
            );
            if (option) mutate({ timeFormat: option.value });
          }}
          spacing={1}
          className="w-60 bg-muted p-1"
        >
          {timeFormatOptions(language).map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              className="h-7 flex-1 rounded-sm text-[0.8125rem] text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </SettingRow>
    </div>
  );
}
