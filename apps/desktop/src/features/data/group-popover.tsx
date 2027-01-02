import { zodResolver } from "@hookform/resolvers/zod";
import { GroupIcon } from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { aggregationSchema, type Column, type GroupStep } from "@mora/core";
import { Button } from "@mora/ui/components/button";

import {
  ALL_ROWS,
  columnsFor,
  type GroupFields,
  groupFields,
  groupFormSchema,
  NO_UNIT,
  toGroupStep,
} from "./group-form";
import { OptionSelect } from "./option-select";
import { StepActions, StepLine, StepLines, StepPopover } from "./step-lines";

const UNITS = [NO_UNIT, "month", "year"] as const;

interface GroupProps {
  /** Those before the group. */
  columns: readonly Column[];
  group: GroupStep | undefined;
  onSubmit: (group: GroupStep | null) => void;
}

/** Joins the rows with the same values and calculates figures of each group. */
export function GroupPopover({ onSubmit, ...props }: GroupProps) {
  const { t } = useTranslation();
  return (
    <StepPopover
      trigger={<Button variant={props.group ? "secondary" : "ghost"} />}
      label={
        <>
          <GroupIcon />
          {t("steps.group")}
        </>
      }
    >
      {(close) => (
        <GroupForm
          {...props}
          onSubmit={(group) => {
            onSubmit(group);
            close();
          }}
        />
      )}
    </StepPopover>
  );
}

function GroupForm({ columns, group, onSubmit }: GroupProps) {
  const { t } = useTranslation();
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(groupFormSchema),
    defaultValues: groupFields(group, columns),
  });
  const keys = useFieldArray({ control, name: "by" });
  const aggregates = useFieldArray({ control, name: "aggregates" });
  const [by, calculations] = useWatch({ control, name: ["by", "aggregates"] });

  const options = (names: readonly string[]) =>
    names.map((value) => ({ value, label: value || t("steps.allRows") }));
  const isDate = (name: string) =>
    columns.find((column) => column.name === name)?.type === "date";
  const free = columns.find(
    ({ name }) => !by.some(({ column }) => column === name),
  );
  const keyOf = (column: string): GroupFields["by"][number] => ({
    column,
    unit: isDate(column) ? "month" : NO_UNIT,
  });

  return (
    <form
      noValidate
      onSubmit={(event) =>
        void handleSubmit((fields) =>
          onSubmit(
            toGroupStep(fields, (aggregation, column) => {
              const name = t(`steps.aggregations.${aggregation}`);
              return column === null
                ? name
                : t("steps.aggregateName", { aggregation: name, column });
            }),
          ),
        )(event)
      }
      className="flex flex-col gap-4"
    >
      <StepLines
        title={t("steps.groupBy")}
        onAdd={free && (() => keys.append(keyOf(free.name)))}
      >
        {keys.fields.map(({ id }, index) => {
          const { column = "", unit = NO_UNIT } = by[index] ?? {};
          return (
            <StepLine
              key={id}
              position={index + 1}
              onRemove={
                keys.fields.length > 1 ? () => keys.remove(index) : undefined
              }
            >
              <OptionSelect
                label={t("steps.column")}
                value={column}
                options={options(columns.map(({ name }) => name))}
                onValueChange={(next) => keys.update(index, keyOf(next))}
              />
              {isDate(column) && (
                <OptionSelect
                  label={t("steps.unit")}
                  value={unit}
                  options={UNITS.map((value) => ({
                    value,
                    label: t(`steps.units.${value}`),
                  }))}
                  onValueChange={(next) =>
                    keys.update(index, { column, unit: next })
                  }
                />
              )}
            </StepLine>
          );
        })}
      </StepLines>
      <StepLines
        title={t("steps.calculate")}
        onAdd={() =>
          aggregates.append({ aggregation: "count", column: ALL_ROWS })
        }
      >
        {aggregates.fields.map(({ id }, index) => {
          const { aggregation = "count", column = ALL_ROWS } =
            calculations[index] ?? {};
          return (
            <StepLine
              key={id}
              position={index + 1}
              onRemove={() => aggregates.remove(index)}
            >
              <OptionSelect
                label={t("steps.aggregation")}
                value={aggregation}
                options={aggregationSchema.options
                  // Without figures, only counting is possible.
                  .filter((value) => columnsFor(value, columns).length > 0)
                  .map((value) => ({
                    value,
                    label: t(`steps.aggregations.${value}`),
                  }))}
                onValueChange={(next) => {
                  const allowed = columnsFor(next, columns);
                  aggregates.update(index, {
                    aggregation: next,
                    column: allowed.includes(column)
                      ? column
                      : (allowed[0] ?? ALL_ROWS),
                  });
                }}
              />
              <OptionSelect
                label={t("steps.column")}
                value={column}
                options={options(columnsFor(aggregation, columns))}
                onValueChange={(next) =>
                  aggregates.update(index, { aggregation, column: next })
                }
              />
            </StepLine>
          );
        })}
      </StepLines>
      <StepActions
        // Without a group, applying the suggested one is already a change.
        unchanged={!!group && !formState.isDirty}
        onRemove={group && (() => onSubmit(null))}
      />
    </form>
  );
}
