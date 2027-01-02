import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDownUpIcon } from "lucide-react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";

import {
  type Column,
  type ColumnType,
  type SortStep,
  sortStepSchema,
} from "@mora/core";
import { Button } from "@mora/ui/components/button";

import { OptionSelect } from "./option-select";
import { StepActions, StepLine, StepLines, StepPopover } from "./step-lines";

const DIRECTIONS = ["ascending", "descending"] as const;

const familyOf = (type: ColumnType) => {
  if (type === "date") return "date";
  return type === "text" || type === "place" ? "text" : "number";
};

interface SortProps {
  columns: readonly Column[];
  sort: SortStep | undefined;
  onSubmit: (sort: SortStep | null) => void;
}

/** Orders the rows by one or more columns. */
export function SortPopover({ onSubmit, ...props }: SortProps) {
  const { t } = useTranslation();
  return (
    <StepPopover
      trigger={<Button variant={props.sort ? "secondary" : "ghost"} />}
      label={
        <>
          <ArrowDownUpIcon />
          {t("steps.sort")}
        </>
      }
    >
      {(close) => (
        <SortForm
          {...props}
          onSubmit={(sort) => {
            onSubmit(sort);
            close();
          }}
        />
      )}
    </StepPopover>
  );
}

function SortForm({ columns, sort, onSubmit }: SortProps) {
  const { t } = useTranslation();
  const [first] = columns;
  const { control, handleSubmit, formState } = useForm<SortStep>({
    resolver: zodResolver(sortStepSchema),
    defaultValues: sort ?? {
      kind: "sort",
      by: first ? [{ column: first.name, direction: "ascending" }] : [],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "by" });
  const by = useWatch({ control, name: "by" });
  // Ordering twice by the same column does nothing.
  const free = columns.find(
    ({ name }) => !by.some(({ column }) => column === name),
  );
  const typeOf = (column: string | undefined) =>
    columns.find(({ name }) => name === column)?.type ?? "text";

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      className="flex flex-col gap-4"
    >
      <StepLines
        title={t("steps.sortBy")}
        onAdd={
          free && (() => append({ column: free.name, direction: "ascending" }))
        }
      >
        {fields.map(({ id }, index) => (
          <StepLine
            key={id}
            position={index + 1}
            onRemove={fields.length > 1 ? () => remove(index) : undefined}
          >
            <Controller
              control={control}
              name={`by.${index}.column`}
              render={({ field }) => (
                <OptionSelect
                  label={t("steps.column")}
                  value={field.value}
                  options={columns.map(({ name }) => ({
                    value: name,
                    label: name,
                  }))}
                  onValueChange={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name={`by.${index}.direction`}
              render={({ field }) => (
                <OptionSelect
                  label={t("steps.direction")}
                  value={field.value}
                  options={DIRECTIONS.map((value) => ({
                    value,
                    label: t(
                      `steps.directions.${familyOf(typeOf(by[index]?.column))}.${value}`,
                    ),
                  }))}
                  onValueChange={field.onChange}
                />
              )}
            />
          </StepLine>
        ))}
      </StepLines>
      <StepActions
        // Without a sort, applying the suggested one is already a change.
        unchanged={!!sort && !formState.isDirty}
        onRemove={sort && (() => onSubmit(null))}
      />
    </form>
  );
}
