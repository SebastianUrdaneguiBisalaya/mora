import {
  ClipboardPasteIcon,
  FileSpreadsheetIcon,
  PlusIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import type { Dataset, Id } from "@mora/core";
import { fileImport, MAX_FILE_SIZE } from "@mora/ipc";
import { Button } from "@mora/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@mora/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@mora/ui/components/item";
import { Separator } from "@mora/ui/components/separator";

import { DataRow, DropRow, FileIcon, PendingRow } from "./data-row";
import { PasteDialog } from "./paste-dialog";
import { useLocateSource, useRemoveDataset } from "./use-dataset-mutations";
import { useDatasets, useRecentFiles } from "./use-datasets";
import { useImportTable, usePendingImports } from "./use-import-table";
import { useSources } from "./use-sources";

/** The tables of a project, and how to add more. */
export function DataDialog({
  projectId,
  isDragging,
  onOpen,
  onClose,
}: {
  projectId: Id;
  /** Files are over the window. */
  isDragging: boolean;
  /** Shows the rows of a table. */
  onOpen: (datasetId: Id) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { data: datasets } = useDatasets(projectId);
  const pending = usePendingImports(projectId);
  const { importFiles, importText } = useImportTable(projectId);
  const showError = useErrorToast();
  const [isPasting, setIsPasting] = useState(false);

  const chooseFiles = () =>
    void fileImport
      .chooseFiles(t("data.fileTypes"))
      .then(importFiles)
      .catch(showError);
  const paste = () => setIsPasting(true);

  const added = pending.filter(({ replaced }) => replaced === null);
  const isEmpty = datasets?.length === 0 && added.length === 0 && !isDragging;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100%-2rem)] flex-col gap-4 rounded-2xl p-6 sm:max-w-120">
        <div className="flex min-h-7 items-center justify-between pr-8">
          <DialogTitle className="text-lg leading-6">
            {t("data.title")}
          </DialogTitle>
          {!isEmpty && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("data.add")}
                  />
                }
              >
                <PlusIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-44 *:h-8 *:gap-2 *:px-2"
              >
                <DropdownMenuItem onClick={chooseFiles}>
                  <FileSpreadsheetIcon />
                  {t("data.chooseFile")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={paste}>
                  <ClipboardPasteIcon />
                  {t("data.pasteTable")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <div className="-mx-2 min-h-0 overflow-y-auto px-2">
          {isEmpty ? (
            <FirstData
              onChooseFiles={chooseFiles}
              onPaste={paste}
              onChooseRecent={(path) => importFiles([path])}
            />
          ) : (
            <ul>
              {isDragging && <DropRow />}
              {added.map(({ rowsId, name }) => (
                <PendingRow key={rowsId} name={name} />
              ))}
              <DataRows
                projectId={projectId}
                datasets={datasets ?? []}
                reading={pending.flatMap(({ replaced }) => replaced?.id ?? [])}
                onOpen={onOpen}
              />
            </ul>
          )}
        </div>
        <PasteDialog
          open={isPasting}
          onClose={() => setIsPasting(false)}
          onPaste={importText}
        />
      </DialogContent>
    </Dialog>
  );
}

function PanelTitle({ children }: { children: string }) {
  return (
    <h2 className="font-heading text-[0.9375rem] leading-5 font-medium">
      {children}
    </h2>
  );
}

function DataRows({
  projectId,
  datasets,
  reading,
  onOpen,
}: {
  projectId: Id;
  datasets: readonly Dataset[];
  /** Datasets whose sheet is changing. */
  reading: readonly Id[];
  onOpen: (datasetId: Id) => void;
}) {
  const sources = useSources(datasets);
  const { changeSheet } = useImportTable(projectId);
  const locate = useLocateSource();
  const remove = useRemoveDataset(projectId);
  return datasets.map((dataset) => (
    <DataRow
      key={dataset.id}
      dataset={dataset}
      source={sources.get(dataset.id)}
      isReading={reading.includes(dataset.id)}
      onOpen={() => onOpen(dataset.id)}
      onSheetChange={(sheet) => changeSheet(dataset, sheet)}
      onLocate={() => locate(dataset)}
      onRemove={() => remove.mutate(dataset)}
    />
  ));
}

/** What a project without data shows: the ways to add the first table. */
function FirstData({
  onChooseFiles,
  onPaste,
  onChooseRecent,
}: {
  onChooseFiles: () => void;
  onPaste: () => void;
  onChooseRecent: (path: string) => void;
}) {
  const { t } = useTranslation();
  const { fileSize } = useFormatter();
  const { data: recent = [] } = useRecentFiles();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1 gap-2"
            onClick={onChooseFiles}
          >
            <FileSpreadsheetIcon />
            {t("data.chooseFile")}
          </Button>
          <Button variant="outline" className="flex-1 gap-2" onClick={onPaste}>
            <ClipboardPasteIcon />
            {t("data.pasteTable")}
          </Button>
        </div>
        <p className="text-[0.8125rem] leading-5 text-muted-foreground">
          {t("data.dropHint", { size: fileSize(MAX_FILE_SIZE) })}
        </p>
      </div>
      {recent.length > 0 && (
        <>
          <Separator />
          <div className="flex flex-col gap-1">
            <PanelTitle>{t("data.recent")}</PanelTitle>
            {recent.map((dataset) => (
              <RecentFile
                key={dataset.id}
                dataset={dataset}
                onChoose={onChooseRecent}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function RecentFile({
  dataset: { name, rowCount, importedAt, source },
  onChoose,
}: {
  dataset: Dataset;
  onChoose: (path: string) => void;
}) {
  const { t } = useTranslation();
  const { number, relativeInline } = useFormatter();
  if (source.kind === "pasted") return null;
  const size =
    source.sheets.length > 1
      ? t("data.sheets", { count: source.sheets.length })
      : t("data.rows", { count: rowCount, rows: number(rowCount) });
  const detail = t("data.recentDetail", {
    size,
    when: relativeInline(importedAt),
  });
  return (
    <Item
      render={
        <button
          type="button"
          aria-label={`${name}, ${detail}`}
          onClick={() => onChoose(source.path)}
        />
      }
      className="-mx-2 w-auto flex-nowrap gap-3 border-0 p-2 text-left hover:bg-muted"
    >
      <ItemMedia className="translate-y-0! self-center!">
        <FileIcon name={name} />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="block w-full truncate leading-5">
          {name}
        </ItemTitle>
        <ItemDescription className="truncate text-[0.8125rem] leading-5">
          {detail}
        </ItemDescription>
      </ItemContent>
    </Item>
  );
}
