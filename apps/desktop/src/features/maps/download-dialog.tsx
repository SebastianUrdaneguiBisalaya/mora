import { ArrowLeftIcon, ChevronRightIcon, SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { usePreferences } from "#providers/preferences-provider";
import { SettingRow } from "#shared/components/setting-row";
import { describeError } from "#utils/describe-error";
import { findCountryCode, type Language, toComparable } from "@mora/core";
import type { CatalogMap } from "@mora/maps";
import { Badge } from "@mora/ui/components/badge";
import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@mora/ui/components/dialog";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@mora/ui/components/input-group";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@mora/ui/components/item";
import { Spinner } from "@mora/ui/components/spinner";

import {
  useCatalog,
  useDownloadMap,
  useMaps,
  usePendingDownloads,
} from "./use-maps";

/** Lists the countries and downloads their maps. It closes without stopping it. */
export function DownloadDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const catalog = useCatalog();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[calc(100%-2rem)] flex-col gap-4 rounded-2xl p-6 sm:max-w-130"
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
        {catalog.data && <Countries maps={catalog.data} />}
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

/** Every country, with a search, and the maps of the one that is chosen. */
function Countries({ maps }: { maps: readonly CatalogMap[] }) {
  const { t } = useTranslation();
  const { language } = usePreferences();
  const [search, setSearch] = useState("");
  const [country, setCountry] = useState<string | null>(null);
  /** The last one that was open, which gets the focus back. */
  const [last, setLast] = useState<string | null>(null);
  const names = useMemo(() => countryNames(maps, language), [maps, language]);
  const byCountry = useMemo(() => {
    const groups = new Map<string, CatalogMap[]>();
    for (const map of maps) {
      const group = groups.get(map.country);
      if (group) group.push(map);
      else groups.set(map.country, [map]);
    }
    return groups;
  }, [maps]);
  const { data: own = [] } = useMaps();
  const pending = usePendingDownloads();
  const download = useDownloadMap();

  const statusOf = ({ url, country: code, level }: CatalogMap) => {
    if (pending.includes(url)) return "downloading";
    return own.some(
      ({ source }) =>
        source.kind === "download" &&
        source.country === code &&
        source.level === level,
    )
      ? "downloaded"
      : "download";
  };

  if (country !== null) {
    const name = names.get(country) ?? country;
    return (
      <div className="flex h-96 min-h-0 flex-col gap-2">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            // The focus follows the user to the maps of the country.
            // oxlint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            aria-label={t("maps.back")}
            onClick={() => setCountry(null)}
          >
            <ArrowLeftIcon />
          </Button>
          <h3 className="font-heading text-[15px] leading-5 font-medium">
            {name}
          </h3>
        </div>
        <div className="flex min-h-0 flex-col overflow-y-auto">
          {(byCountry.get(country) ?? [])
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
                    onClick={() => download(map, `${name}: ${label}`)}
                  >
                    {t(`maps.status.${status}`)}
                  </Button>
                </SettingRow>
              );
            })}
        </div>
      </div>
    );
  }

  const wanted = toComparable(search);
  const found = [...names].filter(([, name]) =>
    toComparable(name).includes(wanted),
  );
  return (
    <div className="flex h-96 min-h-0 flex-col gap-2">
      <InputGroup className="shrink-0">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label={t("maps.findCountry")}
          placeholder={t("maps.findCountry")}
          autoComplete="off"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </InputGroup>
      {found.length === 0 && (
        <p className="py-8 text-center text-muted-foreground">
          {t("maps.noCountries")}
        </p>
      )}
      <ul className="min-h-0 overflow-y-auto">
        {found.map(([code, name]) => {
          const statuses = (byCountry.get(code) ?? []).map(statusOf);
          const marked = (["downloading", "downloaded"] as const).find(
            (status) => statuses.includes(status),
          );
          return (
            <li key={code}>
              <Item
                size="sm"
                render={
                  // The name and the badge of the item are its label.
                  // oxlint-disable-next-line jsx-a11y/control-has-associated-label
                  <button
                    type="button"
                    // Back in the list, it continues where it was.
                    // oxlint-disable-next-line jsx-a11y/no-autofocus
                    autoFocus={code === last}
                    onClick={() => {
                      setLast(code);
                      setCountry(code);
                    }}
                  />
                }
                className="cursor-pointer text-left hover:bg-muted"
              >
                <ItemContent>
                  <ItemTitle>{name}</ItemTitle>
                  <ItemDescription>
                    {t("maps.count", { count: statuses.length })}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  {marked && (
                    <Badge variant="secondary">
                      {t(`maps.status.${marked}`)}
                    </Badge>
                  )}
                  <ChevronRightIcon className="size-4 text-muted-foreground" />
                </ItemActions>
              </Item>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
