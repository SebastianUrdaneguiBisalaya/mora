import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import { SettingRow } from "#shared/components/setting-row";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import { storage } from "@mora/ipc";
import { Button } from "@mora/ui/components/button";

/** What the app stores in this computer, and where. */
export function DataSection() {
  const { t } = useTranslation();
  const format = useFormatter();
  const size = useQuery({
    queryKey: ["storage-size"],
    queryFn: storage.size,
    // Any change in the app changes it, so it is measured each time.
    staleTime: 0,
    throwOnError: false,
  });
  const showFolder = useMutation({
    mutationFn: storage.showFolder,
    onError: useErrorToast(),
  });
  return (
    <div className="flex flex-col">
      <SettingRow label={t("settings.dataSize")}>
        <span className="text-sm">
          {size.isSuccess && format.fileSize(size.data)}
          {size.isError && "—"}
        </span>
      </SettingRow>
      <SettingRow label={t("settings.folder")} hint={t("settings.folderHint")}>
        <Button variant="outline" onClick={() => showFolder.mutate()}>
          {t("settings.openFolder")}
        </Button>
      </SettingRow>
    </div>
  );
}
