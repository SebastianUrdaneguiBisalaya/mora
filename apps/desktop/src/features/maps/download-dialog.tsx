import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { usePreferences } from "#providers/preferences-provider";
import { SettingRow } from "#shared/components/setting-row";
import { describeError } from "#utils/describe-error";
import { findCountryCode, type Language } from "@mora/core";
import type { CatalogMap } from "@mora/maps";
import { Button } from "@mora/ui/components/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@mora/ui/components/combobox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@mora/ui/components/dialog";
import { Field, FieldLabel } from "@mora/ui/components/field";
import { Spinner } from "@mora/ui/components/spinner";

import {
  useCatalog,
  useDownloadMap,
  useMaps,
  usePendingDownloads,
} from "./use-maps";

/** Finds the map of a country and downloads it. It closes without stopping it. */
export function DownloadDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const catalog = useCatalog();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex flex-col gap-4 rounded-2xl p-6 sm:max-w-130"
      >
        <DialogTitle className="text-lg leading-6">
          {t("maps.download")}
        </DialogTitle>
        <DialogDescription>{t("maps.downloadDescription")}</DialogDescription>
        {catalog.isFetching && (
          <Spinner
            aria-label={t("common.loading")}
            className="mx-auto my-8 size-5 text-muted-foreground"
          />
        )}
        {catalog.isError && !catalog.isFetching && (
          <div role="alert" className="flex items-center gap-4">
            <p className="flex-1">{describeError(catalog.error, t)}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void catalog.refetch()}
            >
              {t("common.retry")}
            </Button>
          </div>
        )}
        {catalog.data && <CountryMaps maps={catalog.data} />}
        <div className="flex justify-end pt-2">
          <DialogClose render={<Button variant="ghost" />}>
            {t("maps.close")}
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Countries by code, in the language of the user if its name is known. */
const countryNames = (maps: readonly CatalogMap[], language: Language) => {
  const display = new Intl.DisplayNames(language, { type: "region" });
  const names = new Map(
    maps.map(({ country, countryName }) => {
      const code = findCountryCode(countryName);
      return [country, (code && display.of(code)) ?? countryName];
    }),
  );
  return new Map(
    [...names].toSorted(([, a], [, b]) => a.localeCompare(b, language)),
  );
};

function CountryMaps({ maps }: { maps: readonly CatalogMap[] }) {
  const { t } = useTranslation();
  const { language } = usePreferences();
  const id = useId();
  const [country, setCountry] = useState<string | null>(null);
  const names = useMemo(() => countryNames(maps, language), [maps, language]);
  const { data: own = [] } = useMaps();
  const pending = usePendingDownloads();
  const download = useDownloadMap();

  const statusOf = ({ url, level }: CatalogMap) => {
    if (pending.includes(url)) return "downloading";
    return own.some(
      ({ source }) =>
        source.kind === "download" &&
        source.country === country &&
        source.level === level,
    )
      ? "downloaded"
      : "download";
  };

  return (
    <>
      <Field>
        <FieldLabel htmlFor={id} className="text-[0.8125rem]">
          {t("maps.country")}
        </FieldLabel>
        <Combobox
          items={[...names.keys()]}
          itemToStringLabel={(code: string) => names.get(code) ?? code}
          value={country}
          onValueChange={setCountry}
        >
          <ComboboxInput
            id={id}
            className="h-9"
            placeholder={t("maps.findCountry")}
          />
          <ComboboxContent>
            <ComboboxEmpty>{t("maps.noCountries")}</ComboboxEmpty>
            <ComboboxList>
              {(code: string) => (
                <ComboboxItem key={code} value={code}>
                  {names.get(code)}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </Field>
      {country && (
        <div className="flex max-h-80 flex-col overflow-y-auto">
          {maps
            .filter((map) => map.country === country)
            .toSorted((a, b) => a.level - b.level)
            .map((map) => {
              const label =
                map.level === 0
                  ? t("maps.wholeCountry")
                  : (map.kind ?? t("maps.level", { level: map.level }));
              const status = statusOf(map);
              return (
                <SettingRow
                  key={map.url}
                  label={label}
                  hint={`${t("maps.places", { count: map.placeCount })} · ${map.credit}`}
                >
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={status !== "download"}
                    onClick={() =>
                      download(
                        map,
                        `${names.get(country) ?? country}: ${label}`,
                      )
                    }
                  >
                    {t(`maps.status.${status}`)}
                  </Button>
                </SettingRow>
              );
            })}
        </div>
      )}
    </>
  );
}
