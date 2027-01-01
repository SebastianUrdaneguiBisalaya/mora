import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { Language } from "@mora/core";
import { listTimeZones } from "@mora/i18n";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@mora/ui/components/combobox";

/** Time zone, found by city, country or difference with UTC. */
export function TimeZoneCombobox({
  id,
  language,
  value,
  onValueChange,
}: {
  id: string;
  language: Language;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const zones = useMemo(
    () => listTimeZones(language, value),
    [language, value],
  );
  const labels = useMemo(
    () => new Map(zones.map((zone) => [zone.id, zone.label])),
    [zones],
  );
  return (
    <Combobox
      items={zones.map((zone) => zone.id)}
      itemToStringLabel={(zone: string) => labels.get(zone) ?? zone}
      value={value}
      onValueChange={(zone) => {
        if (zone) onValueChange(zone);
      }}
    >
      <ComboboxInput id={id} className="h-9" />
      <ComboboxContent>
        <ComboboxEmpty>{t("preferences.noTimeZones")}</ComboboxEmpty>
        <ComboboxList>
          {(zone: string) => (
            <ComboboxItem key={zone} value={zone}>
              {labels.get(zone)}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
