import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import { OptionSelect } from "#features/data";
import { useFormatter } from "#providers/preferences-provider";
import type { ChartContent, Dataset, Project } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@mora/ui/components/dialog";
import { Empty, EmptyHeader, EmptyTitle } from "@mora/ui/components/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@mora/ui/components/input-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@mora/ui/components/tooltip";
import {
  type ChartGroup,
  chartGroups,
  checkChart,
  type DrawableChartType,
  fillChart,
  suggestChart,
} from "@mora/visualization";

import { thumbnailOf } from "./chart-thumbnails";
import type { EditorSearch } from "./editor-search";
import { missingColumns } from "./missing-columns";
import { columnsFor } from "./preview";
import type { Editor } from "./use-editor";
import type { Previews } from "./use-previews";

/** Wait after the last key, so the address does not change with each one. */
const TYPING_PAUSE = 150;

const groups = Object.entries(chartGroups).flatMap(([name, types]) =>
  Object.keys(chartGroups)
    .filter((key): key is ChartGroup => key === name)
    .map((key) => ({
      name: key,
      types: types satisfies readonly DrawableChartType[],
    })),
);
const total = groups.reduce((sum, { types }) => sum + types.length, 0);

/** Without accents or capitals, as people write when they search. */
const plain = (text: string) =>
  text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();

/** Every type of chart, to insert one or to change the selected one. */
export function Gallery({
  use,
  editor,
  project,
  datasets,
  dataset: first,
  previews,
  group,
  find = "",
  onFilter,
  onClose,
}: {
  use: "insert" | "change";
  editor: Editor;
  project: Project;
  datasets: readonly Dataset[];
  dataset: Dataset;
  previews: Previews;
  group: ChartGroup | undefined;
  find: string | undefined;
  onFilter: (search: EditorSearch) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const piece = editor.selected;
  const content =
    use === "change" && piece?.content.kind === "chart"
      ? piece.content
      : undefined;

  const [datasetId, setDatasetId] = useState(
    content?.chart.datasetId ?? first.id,
  );
  const dataset = datasets.find(({ id }) => id === datasetId) ?? first;
  const columns = columnsFor(previews.engine, project, dataset);
  const isSameData = content?.chart.datasetId === dataset.id;
  const suggested = suggestChart(dataset.id, columns)?.type;
  const highlighted = isSameData ? content.chart.type : suggested;

  // The address changes a little after the field, which must answer at once.
  const [text, setText] = useState(find);
  const filter = useEffectEvent(onFilter);
  useEffect(() => {
    const timer = setTimeout(
      () => filter({ find: text.trim() || undefined }),
      TYPING_PAUSE,
    );
    return () => clearTimeout(timer);
  }, [text]);

  const wanted = plain(text.trim());
  const shown = groups
    .filter(({ name }) => group === undefined || name === group)
    .flatMap(({ types }) => types)
    .filter((type) => plain(t(`editor.types.${type}`)).includes(wanted));

  const choose = (type: DrawableChartType) => {
    const chart = fillChart(type, dataset.id, columns, content?.chart);
    if (piece && content)
      editor.change(piece, (current) =>
        current.content.kind === "chart"
          ? { ...current, content: { ...current.content, chart } }
          : current,
      );
    else {
      const created: ChartContent = {
        kind: "chart",
        chart,
        title: "",
        subtitle: "",
        source: previews.source,
        showLogo: true,
        notes: [],
        style: {},
      };
      editor.create(created);
    }
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="top-18 left-20 flex h-203 max-h-[calc(100dvh-5.5rem)] w-276 max-w-[calc(100vw-6rem)] translate-0 gap-0 overflow-hidden rounded-2xl bg-card p-0 sm:max-w-[calc(100vw-6rem)]"
      >
        <DialogTitle className="sr-only">
          {t(content ? "editor.gallery.change" : "editor.gallery.insert")}
        </DialogTitle>
        <nav
          aria-label={t("editor.gallery.groups")}
          className="flex w-54 shrink-0 flex-col gap-1 overflow-y-auto border-r px-3 py-4"
        >
          {[undefined, ...groups].map((item) => (
            <Button
              key={item?.name ?? "all"}
              variant="ghost"
              aria-pressed={item?.name === group}
              onClick={() => onFilter({ group: item?.name })}
              className="shrink-0 justify-between px-3 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
            >
              {t(`editor.groups.${item?.name ?? "all"}`)}
              <span className="text-[13px] font-normal text-muted-foreground">
                {number(item?.types.length ?? total)}
              </span>
            </Button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-4 pt-4">
          <div className="flex items-center gap-2 px-4">
            <InputGroup className="w-70">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label={t("editor.gallery.find")}
                placeholder={t("editor.gallery.find")}
                autoComplete="off"
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="[&::-webkit-search-cancel-button]:hidden"
              />
            </InputGroup>
            <output className="mr-auto truncate text-[13px] text-muted-foreground">
              {suggested &&
                t("editor.gallery.suggested", {
                  type: t(`editor.types.${suggested}`),
                })}
            </output>
            <OptionSelect
              label={t("data.title")}
              value={dataset.id}
              options={datasets.map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
              onValueChange={setDatasetId}
              className="max-w-60"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-0.5 pb-4">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-3">
              {shown.map((type) => (
                <Tile
                  key={type}
                  type={type}
                  isHighlighted={type === highlighted}
                  missing={missingColumns(
                    checkChart(
                      fillChart(type, dataset.id, columns, content?.chart),
                      columns,
                    ),
                  ).map((kind) => t(`editor.missing.${kind}`))}
                  onChoose={() => choose(type)}
                />
              ))}
            </div>
            {shown.length === 0 && (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{t("editor.gallery.empty")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A type of chart. If the data cannot fill it, it says what is missing. */
function Tile({
  type,
  isHighlighted,
  missing,
  onChoose,
}: {
  type: DrawableChartType;
  isHighlighted: boolean;
  missing: readonly string[];
  onChoose: () => void;
}) {
  const { t } = useTranslation();
  const isMissing = missing.length > 0;
  const reason = isMissing
    ? t("editor.missing.text", { columns: missing.join(", ") })
    : undefined;
  const tile = (
    <Button
      variant="outline"
      aria-pressed={isHighlighted}
      // It can still be reached, so the reason can be read.
      aria-disabled={isMissing}
      aria-description={reason}
      onClick={isMissing ? undefined : onChoose}
      className={cn(
        "h-auto min-w-0 flex-col items-start justify-between gap-2 rounded-xl bg-card p-3 text-left text-[13px] leading-[1.0625rem] whitespace-normal",
        "aria-disabled:opacity-45 aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand",
      )}
    >
      {/* White (black in dark) is what the blend with the tile hides. */}
      <span className="relative block h-16 w-full bg-white mix-blend-multiply dark:bg-black dark:mix-blend-screen">
        <img
          src={thumbnailOf(type)}
          alt=""
          draggable={false}
          className="size-full object-contain dark:invert"
        />
        {isHighlighted && (
          // Colors the greys of the picture, and leaves its background.
          <span className="absolute inset-0 bg-brand mix-blend-screen dark:mix-blend-multiply" />
        )}
      </span>
      {t(`editor.types.${type}`)}
    </Button>
  );
  if (!reason) return tile;
  return (
    <Tooltip>
      <TooltipTrigger render={tile} />
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}
