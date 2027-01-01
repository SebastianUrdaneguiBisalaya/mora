import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { observeElementOffset, useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "cn";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import { useDebounced } from "#shared/hooks/use-debounced";
import type { Cell, ColumnType, Dataset, Step } from "@mora/core";
import type { Formatter } from "@mora/i18n";
import { Skeleton } from "@mora/ui/components/skeleton";
import { Spinner } from "@mora/ui/components/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@mora/ui/components/table";

import { ColumnHeader } from "./column-type";
import { formatCell, isNumeric, unitsOf } from "./format-cell";
import { type RowsPage, useFirstRows, useRowPages } from "./use-rows";

const ROW_HEIGHT = 37;
const OVERSCAN = 15;
/** Browsers cut anything taller, and a million rows are. */
const MAX_HEIGHT = 16_000_000;
/** Wait while scrolling, so the pages that only pass by are not read. */
const SCROLL_PAUSE = 80;
/** Rows that decide how wide each column is. */
const MEASURED_ROWS = 50;
const HEADER_CELL = "sticky top-0 z-10 border-b bg-sidebar";

interface Row {
  index: number;
  /** `undefined` while it is read. */
  cells: Cell[] | undefined;
}

const features = tableFeatures({});
const helper = createColumnHelper<typeof features, Row>();

/** The rows of a dataset after some steps. Only what is in sight is read. */
export function DataTable({
  dataset,
  steps,
  label,
  onTypeChange,
}: {
  dataset: Dataset;
  steps: readonly Step[];
  label: string;
  /** Without it, the types are only shown. */
  onTypeChange?: (column: string, type: ColumnType) => void;
}) {
  const { t } = useTranslation();
  const { data: first, isPlaceholderData } = useFirstRows(dataset, steps);
  if (!first)
    return (
      <div className="flex min-h-0 flex-1 border-t">
        <Spinner
          aria-label={t("common.loading")}
          className="m-auto size-5 text-muted-foreground"
        />
      </div>
    );
  return (
    <Rows
      // Another table starts from the top.
      key={JSON.stringify([first.dataset.rowsId, first.steps])}
      first={first}
      label={label}
      isOld={isPlaceholderData}
      onTypeChange={onTypeChange}
    />
  );
}

function Rows({
  first,
  label,
  isOld,
  onTypeChange,
}: {
  first: RowsPage;
  label: string;
  /** The rows of other steps, while the new ones are read. */
  isOld: boolean;
  onTypeChange: ((column: string, type: ColumnType) => void) | undefined;
}) {
  const { t } = useTranslation();
  const formatter = useFormatter();
  const { columns, steps, total, size } = first;
  const units = useMemo(() => unitsOf(steps), [steps]);
  const widths = useMemo(
    () => measureColumns(first, formatter),
    [first, formatter],
  );
  const scroller = useRef<HTMLDivElement>(null);

  const height = total * ROW_HEIGHT;
  const shownHeight = Math.min(height, MAX_HEIGHT);
  /** Pixels of the whole table for each pixel the user scrolls. */
  const speedOf = (view: number) =>
    height === shownHeight
      ? 1
      : (height + ROW_HEIGHT - view) / (shownHeight + ROW_HEIGHT - view);

  // Their functions are used only here, so the compiler can skip this component.
  // oxlint-disable-next-line react-hooks/incompatible-library
  const vertical = useVirtualizer({
    count: total,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    observeElementOffset: (instance, report) =>
      observeElementOffset(instance, (offset, isScrolling) =>
        report(
          offset * speedOf(instance.scrollElement?.clientHeight ?? 0),
          isScrolling,
        ),
      ),
  });
  const horizontal = useVirtualizer({
    horizontal: true,
    count: columns.length,
    getScrollElement: () => scroller.current,
    estimateSize: (index) => widths[index] ?? 0,
    overscan: 3,
  });

  // It remembers the sizes, and a new type can change them.
  useLayoutEffect(() => horizontal.measure(), [horizontal, widths]);

  const rowsInSight = vertical.getVirtualItems();
  const columnsInSight = horizontal.getVirtualItems();
  const pageOf = (index: number | undefined) => Math.floor((index ?? 0) / size);
  const from = useDebounced(pageOf(rowsInSight[0]?.index), SCROLL_PAUSE);
  const to = useDebounced(pageOf(rowsInSight.at(-1)?.index), SCROLL_PAUSE);
  const rowAt = useRowPages(first, from, Math.max(from, to));

  // The rows are where the user is, although the whole table does not fit.
  const offset = vertical.scrollOffset ?? 0;
  const speed = speedOf(vertical.scrollRect?.height ?? 0);
  const top = (rowsInSight[0]?.start ?? 0) - offset + offset / speed;

  const table = useTable({
    features,
    data: rowsInSight.map(({ index }): Row => ({ index, cells: rowAt(index) })),
    getRowId: ({ index }) => String(index),
    columns: helper.columns(
      columnsInSight.flatMap(({ index }) => {
        return columns[index]
          ? helper.accessor(({ cells }) => cells?.[index] ?? null, {
              id: String(index),
            })
          : [];
      }),
    ),
  });

  const left = columnsInSight[0]?.start ?? 0;
  const spacer = left > 0 && <TableCell aria-hidden className="p-0" />;
  return (
    <div
      ref={scroller}
      aria-busy={isOld}
      className={cn(
        "min-h-0 flex-1 overflow-auto border-t transition-opacity",
        // shadcn scrolls the table on its own, and here this element does.
        "**:data-[slot=table-container]:overflow-visible",
        isOld && "opacity-60",
      )}
    >
      {/* `clip` keeps the height fixed without being what scrolls. */}
      <div
        className="min-w-full overflow-clip"
        style={{
          height: shownHeight + ROW_HEIGHT,
          width: horizontal.getTotalSize(),
        }}
      >
        <Table
          aria-label={label}
          aria-rowcount={total + 1}
          aria-colcount={columns.length}
          className="table-fixed border-separate border-spacing-0"
        >
          <colgroup>
            {left > 0 && <col style={{ width: left }} />}
            {columnsInSight.map(({ key, size: width }) => (
              <col key={key} style={{ width }} />
            ))}
            {/* Takes what is left, so the columns keep their width. */}
            <col />
          </colgroup>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} aria-rowindex={1}>
                {left > 0 && (
                  <TableCell aria-hidden className={cn(HEADER_CELL, "p-0")} />
                )}
                {group.headers.map((header) => {
                  const column = columns[Number(header.column.id)];
                  return (
                    <TableHead
                      key={header.id}
                      aria-colindex={Number(header.column.id) + 1}
                      className={cn(HEADER_CELL, "h-9.25 p-0")}
                    >
                      {column && (
                        <ColumnHeader
                          column={column}
                          onTypeChange={
                            onTypeChange &&
                            ((type) => onTypeChange(column.name, type))
                          }
                        />
                      )}
                    </TableHead>
                  );
                })}
                <TableCell aria-hidden className={cn(HEADER_CELL, "p-0")} />
              </TableRow>
            ))}
          </TableHeader>
          <TableBody style={{ transform: `translateY(${Math.min(0, top)}px)` }}>
            {top > 0 && (
              <TableRow aria-hidden>
                <TableCell className="p-0" style={{ height: top }} />
              </TableRow>
            )}
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} aria-rowindex={row.original.index + 2}>
                {spacer}
                {row.getAllCells().map((cell) => {
                  const column = columns[Number(cell.column.id)];
                  return (
                    <TableCell
                      key={cell.id}
                      aria-colindex={Number(cell.column.id) + 1}
                      className={cn(
                        "h-9.25 truncate border-b px-4 py-0 leading-5",
                        column &&
                          isNumeric(column) &&
                          "text-right tabular-nums",
                      )}
                    >
                      {column && row.original.cells ? (
                        formatCell(
                          row.original.cells[Number(cell.column.id)] ?? null,
                          column,
                          formatter,
                          units.get(column.name),
                        )
                      ) : (
                        <Skeleton className="h-3 w-2/3" />
                      )}
                    </TableCell>
                  );
                })}
                <TableCell aria-hidden className="border-b p-0" />
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {total === 0 && (
        <p className="sticky left-0 w-fit px-4 py-2 text-sm text-muted-foreground">
          {t("data.noRows")}
        </p>
      )}
    </div>
  );
}

/** Width of each column by its longest text, so it does not change while scrolling. */
const measureColumns = (
  { columns, items, steps }: RowsPage,
  formatter: Formatter,
): number[] => {
  const units = unitsOf(steps);
  const rows = items.slice(0, MEASURED_ROWS);
  return columns.map((column, index) => {
    const cells = rows.map(
      (row) =>
        formatCell(
          row[index] ?? null,
          column,
          formatter,
          units.get(column.name),
        ).length * 8,
    );
    // The name is next to two icons.
    const name = column.name.length * 8.5 + 48;
    return Math.round(Math.min(360, Math.max(96, name, ...cells) + 32));
  });
};
