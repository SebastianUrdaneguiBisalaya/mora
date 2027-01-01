import { ClipboardPasteIcon, FileUpIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import type { Id } from "@mora/core";
import { fileImport } from "@mora/ipc";
import { Button } from "@mora/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";

import { DataRow } from "./data-row";
import { PasteDialog } from "./paste-dialog";
import { useDatasets } from "./use-datasets";
import { useImportTable, usePendingImports } from "./use-import-table";

/** The tables of a project, and how to add more. */
export function DataPanel({ projectId }: { projectId: Id }) {
  const { t } = useTranslation();
  const { number } = useFormatter();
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

  return (
    <aside
      aria-label={t("data.title")}
      className="flex w-76 shrink-0 flex-col overflow-y-auto border-r p-4"
    >
      <div className="flex items-center justify-between pb-2">
        <h2 className="font-heading text-sm font-medium">{t("data.title")}</h2>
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
              <FileUpIcon />
              {t("data.chooseFile")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setIsPasting(true)}>
              <ClipboardPasteIcon />
              {t("data.pasteTable")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {datasets?.length === 0 && pending.length === 0 && (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("data.empty")}
        </p>
      )}
      <ul>
        {pending.map(({ rowsId, name }) => (
          <DataRow key={rowsId} name={name} description={t("data.reading")} />
        ))}
        {datasets?.map(({ id, name, rowCount }) => (
          <DataRow
            key={id}
            name={name}
            description={t("data.rows", {
              count: rowCount,
              rows: number(rowCount),
            })}
          />
        ))}
      </ul>
      <PasteDialog
        open={isPasting}
        onClose={() => setIsPasting(false)}
        onPaste={importText}
      />
    </aside>
  );
}
