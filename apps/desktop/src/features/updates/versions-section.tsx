import { useNavigate } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import { useFormatter } from "#providers/preferences-provider";
import { SettingRow } from "#shared/components/setting-row";
import { Button } from "@mora/ui/components/button";
import { Switch } from "@mora/ui/components/switch";

import { openUpdate, updateStore } from "./update-store";
import {
  useChangeUpdateSettings,
  useFindUpdate,
  useInstalledVersion,
  useUpdateSettings,
} from "./use-updates";

/** The installed version, and how to look for a new one. */
export function VersionsSection() {
  const { t } = useTranslation();
  const id = useId();
  const navigate = useNavigate();
  const update = useStore(updateStore, (state) => state.update);
  const { data: installed } = useInstalledVersion();
  const { data: settings } = useUpdateSettings();
  const { mutate: change } = useChangeUpdateSettings();
  const find = useFindUpdate({ isAsked: true });
  const lastSearch = useLastSearch(settings?.lastCheckedAt ?? null);

  // The dialog of the version opens when the settings close.
  const showUpdate = () => {
    openUpdate();
    void navigate({
      to: ".",
      search: (previous) => ({ ...previous, settings: undefined }),
      replace: true,
    });
  };

  if (!settings) return null;
  return (
    <div className="flex flex-col">
      <SettingRow label={t("updates.installed")}>
        <span className="text-sm select-text">{installed}</span>
      </SettingRow>
      {update.status !== "none" && (
        <SettingRow
          label={t("updates.name", { version: update.next.version })}
          hint={t(`updates.status.${update.status}`)}
        >
          <Button onClick={showUpdate}>{t("updates.show")}</Button>
        </SettingRow>
      )}
      <SettingRow
        label={t("updates.checkOnOpen")}
        hint={t("updates.checkOnOpenHint")}
        controlId={id}
      >
        <Switch
          id={id}
          checked={settings.checkOnOpen}
          onCheckedChange={(checkOnOpen) => change({ checkOnOpen })}
        />
      </SettingRow>
      <SettingRow label={t("updates.lastSearch")} hint={lastSearch}>
        <Button
          variant="outline"
          disabled={find.isPending}
          onClick={() =>
            find.mutate(undefined, {
              onSuccess: (isFound) => {
                if (isFound) showUpdate();
              },
            })
          }
        >
          {t(find.isPending ? "updates.searching" : "updates.search")}
        </Button>
      </SettingRow>
    </div>
  );
}

/** `Today, 09:28`. */
const useLastSearch = (at: string | null) => {
  const { t } = useTranslation();
  const { nearDay, date, time } = useFormatter();
  if (at === null) return t("updates.never");
  const day = nearDay(at) ?? date(at);
  return `${day.charAt(0).toLocaleUpperCase()}${day.slice(1)}, ${time(at)}`;
};
