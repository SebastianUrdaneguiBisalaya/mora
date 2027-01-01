import {
  EllipsisIcon,
  FileJsonIcon,
  FileSearchIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  PlusIcon,
  TableIcon,
  Trash2Icon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import type { Dataset } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemMedia,
  ItemTitle,
} from "@mora/ui/components/item";

import { OptionSelect } from "./option-select";
import type { Source } from "./use-sources";

/** A table in the panel that can be opened. */
export function DataRow({
  dataset,
  source,
  isReading,
  onOpen,
  onSheetChange,
  onLocate,
  onRemove,
}: {
  dataset: Dataset;
  /** `undefined` until the file is looked at. */
  source: Source | undefined;
  /** Another sheet of its file is being read. */
  isReading: boolean;
  onOpen: () => void;
  onSheetChange: (sheet: string) => void;
  onLocate: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const { name, rowCount } = dataset;
  const isMissing = source?.status === "missing";

  const describe = () => {
    if (isReading) return t("data.reading");
    if (isMissing) return t("data.fileMissing");
    if (source?.status === "changed") return t("data.fileChanged");
    return t("data.rows", { count: rowCount, rows: number(rowCount) });
  };
  const { sheet, sheets } =
    dataset.source.kind === "file"
      ? dataset.source
      : { sheet: null, sheets: [] };

  return (
    <RowFrame
      name={name}
      title={
        <button
          type="button"
          onClick={onOpen}
          className="truncate rounded-sm text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {name}
        </button>
      }
      description={describe()}
      actions={
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("data.actions", { name })}
              />
            }
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-56 *:data-[slot=dropdown-menu-item]:h-8 *:data-[slot=dropdown-menu-item]:gap-2 *:data-[slot=dropdown-menu-item]:px-2"
          >
            <DropdownMenuItem onClick={onOpen}>
              <TableIcon />
              {t("data.openTable")}
            </DropdownMenuItem>
            {isMissing && (
              <DropdownMenuItem onClick={onLocate}>
                <FileSearchIcon />
                {t("data.locate")}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onRemove}>
              <Trash2Icon />
              {t("data.remove")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      {sheets.length > 1 && (
        <ItemFooter className="pl-7">
          <OptionSelect
            label={t("data.sheet", { name: sheet ?? "" })}
            value={sheet ?? ""}
            options={sheets.map((value) => ({ value, label: value }))}
            display={(value) => t("data.sheet", { name: value })}
            onValueChange={onSheetChange}
            disabled={isReading || isMissing}
            className="w-full bg-card px-3"
          />
        </ItemFooter>
      )}
    </RowFrame>
  );
}

/** A table that is being read for the first time. */
export function PendingRow({ name }: { name: string }) {
  const { t } = useTranslation();
  return (
    <RowFrame
      name={name}
      title={<span className="truncate">{name}</span>}
      description={t("data.reading")}
    />
  );
}

/** Where a file dragged over the window will go. */
export function DropRow() {
  const { t } = useTranslation();
  return (
    <Item
      render={<li />}
      className="-mx-2 h-16 w-auto flex-nowrap gap-3 border-0 bg-brand-muted px-2 ring-[1.5px] ring-brand ring-inset"
    >
      <ItemMedia>
        <PlusIcon className="size-4 text-brand" />
      </ItemMedia>
      <ItemTitle>{t("data.drop")}</ItemTitle>
    </Item>
  );
}

function RowFrame({
  name,
  title,
  description,
  actions,
  children,
}: {
  name: string;
  title: ReactNode;
  description: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Item
      render={<li />}
      className="gap-3 rounded-none border-0 border-b border-b-border px-0 py-3"
    >
      <ItemMedia className="translate-y-0! self-center!">
        <FileIcon name={name} />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0 leading-5">
        <ItemTitle className="flex w-full min-w-0 leading-5">{title}</ItemTitle>
        <ItemDescription className="truncate text-[0.8125rem] leading-5">
          {description}
        </ItemDescription>
      </ItemContent>
      {actions && <ItemActions>{actions}</ItemActions>}
      {children}
    </Item>
  );
}

/** Pasted tables have no extension and look like a spreadsheet. */
export function FileIcon({ name }: { name: string }) {
  const className = "size-4 shrink-0 text-muted-foreground";
  if (/\.(csv|tsv|txt)$/i.test(name))
    return <FileTextIcon className={className} />;
  if (/\.(json|jsonl|ndjson)$/i.test(name))
    return <FileJsonIcon className={className} />;
  return <FileSpreadsheetIcon className={className} />;
}
