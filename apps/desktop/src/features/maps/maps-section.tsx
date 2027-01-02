import { DownloadIcon, FileUpIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "#shared/components/confirm-dialog";
import { SettingRow } from "#shared/components/setting-row";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import type { MoraMap } from "@mora/core";
import { Button } from "@mora/ui/components/button";

import { DownloadDialog } from "./download-dialog";
import { ImportDialog } from "./import-dialog";
import {
  countPieces,
  type MapFile,
  useDeleteMap,
  useMaps,
  useReadMapFile,
} from "./use-maps";

/** They come with the app, so they always work and cannot be deleted. */
const INCLUDED = [
  { name: "world", credit: "World Bank (CC BY 4.0)" },
  { name: "us", credit: "US Census Bureau" },
  { name: "peru", credit: "Natural Earth" },
] as const;

/** The maps the charts can use, and how to get more. */
export function MapsSection() {
  const { t } = useTranslation();
  const { data: maps } = useMaps();
  const [isDownloading, setIsDownloading] = useState(false);
  const [file, setFile] = useState<MapFile | null>(null);
  const reader = useReadMapFile(setFile);
  const showError = useErrorToast();
  const { mutate: remove } = useDeleteMap();
  const [used, setUsed] = useState<{ map: MoraMap; count: number } | null>(
    null,
  );

  const askToRemove = async (map: MoraMap) => {
    const count = await countPieces(map.id);
    if (count > 0) setUsed({ map, count });
    else remove(map);
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setIsDownloading(true)}>
          <DownloadIcon />
          {t("maps.download")}
        </Button>
        <Button
          variant="outline"
          disabled={reader.isPending}
          onClick={() => void reader.choose().catch(showError)}
        >
          <FileUpIcon />
          {t("maps.import")}
        </Button>
      </div>
      {maps && maps.length > 0 && (
        <section className="flex flex-col">
          <h3 className="font-heading text-[15px] leading-5 font-medium">
            {t("maps.own")}
          </h3>
          {maps.map((map) => (
            <SettingRow
              key={map.id}
              label={map.name}
              hint={[
                t("maps.places", { count: map.placeCount }),
                map.credit ||
                  (map.source.kind === "import" ? map.source.fileName : ""),
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("maps.deleteNamed", { name: map.name })}
                onClick={() => void askToRemove(map).catch(showError)}
              >
                <Trash2Icon />
              </Button>
            </SettingRow>
          ))}
        </section>
      )}
      <section className="flex flex-col">
        <h3 className="font-heading text-[15px] leading-5 font-medium">
          {t("maps.included")}
        </h3>
        {INCLUDED.map(({ name, credit }) => (
          <SettingRow
            key={name}
            label={t(`maps.includedNames.${name}`)}
            hint={credit}
          >
            {null}
          </SettingRow>
        ))}
      </section>
      {isDownloading && (
        <DownloadDialog onClose={() => setIsDownloading(false)} />
      )}
      {file && <ImportDialog file={file} onClose={() => setFile(null)} />}
      {used && (
        <ConfirmDialog
          title={t("maps.deleteTitle", { name: used.map.name })}
          description={t("maps.deleteDescription", { count: used.count })}
          action={t("maps.delete")}
          open
          onConfirm={() => remove(used.map)}
          onClose={() => setUsed(null)}
        />
      )}
    </>
  );
}
