import { XIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import type { Column, Dataset, FilterStep, Step } from "@mora/core";
import { Badge } from "@mora/ui/components/badge";
import { Button } from "@mora/ui/components/button";

import { FilterPopover, useColumnValues } from "./filter-popover";
import { formatCell, unitsOf } from "./format-cell";
import { useDataEngine } from "./use-data-engine";

/** An active filter. Opens to change it. */
export function FilterChip({
  dataset,
  steps,
  filter,
  onChange,
  onRemove,
}: {
  dataset: Dataset;
  /** Those before the filter. */
  steps: readonly Step[];
  filter: FilterStep;
  onChange: (filter: FilterStep) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const engine = useDataEngine();
  const column = engine
    .columnsOf(dataset, steps)
    .find(({ name }) => name === filter.column);
  const label = useFilterLabel(dataset, steps, filter, column);
  return (
    <Badge
      variant="secondary"
      className="h-8 shrink-0 gap-1 rounded-lg bg-muted py-0 pr-1 pl-3 text-[0.8125rem] text-foreground"
    >
      <FilterPopover
        dataset={dataset}
        steps={steps}
        filter={filter}
        onSubmit={onChange}
        trigger={
          <button
            type="button"
            aria-label={t("steps.editFilter", { name: label })}
            className="max-w-60 truncate rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        }
      >
        {label}
      </FilterPopover>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t("steps.removeFilter", { name: label })}
        onClick={onRemove}
      >
        <XIcon />
      </Button>
    </Badge>
  );
}

const useFilterLabel = (
  dataset: Dataset,
  steps: readonly Step[],
  filter: FilterStep,
  type: Column | undefined,
): string => {
  const { t } = useTranslation();
  const formatter = useFormatter();
  const { column, operator } = filter;
  const chosen = "values" in filter ? filter.values.length : 0;
  const isText = type?.type === "text" || type?.type === "place";
  const { data } = useColumnValues({
    dataset,
    steps,
    column,
    enabled: isText && chosen > 1,
  });

  const write = (value: string | number | undefined) =>
    type && value !== undefined
      ? formatCell(value, type, formatter, unitsOf(steps).get(column))
      : String(value ?? "");
  const describe = () => {
    if ("text" in filter) return filter.text;
    if ("value" in filter) return write(filter.value);
    if (!("values" in filter)) return "";
    if (chosen === 1) return write(filter.values[0]);
    const count = formatter.number(chosen);
    return data
      ? t("steps.someOf", {
          count: chosen,
          total: formatter.number(data.total),
        })
      : count;
  };
  const value = describe();
  const isDateOrder =
    type?.type === "date" &&
    (operator === "less" ||
      operator === "at-most" ||
      operator === "greater" ||
      operator === "at-least");
  return isDateOrder
    ? t(`steps.dateChips.${operator}`, { column, value })
    : t(`steps.chips.${operator}`, { column, value });
};
