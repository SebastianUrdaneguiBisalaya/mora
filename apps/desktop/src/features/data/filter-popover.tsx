import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type ReactElement, type ReactNode, useId, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { useFormatter, usePreferences } from "#providers/preferences-provider";
import { useDebounced } from "#shared/hooks/use-debounced";
import {
  type Dataset,
  type FilterStep,
  MAX_PAGE_SIZE,
  type Step,
} from "@mora/core";
import { Button } from "@mora/ui/components/button";
import { Checkbox } from "@mora/ui/components/checkbox";
import { Field, FieldError, FieldLabel } from "@mora/ui/components/field";
import { Input } from "@mora/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@mora/ui/components/popover";

import {
  filterFields,
  filterFormSchema,
  inputOf,
  operatorsOf,
} from "./filter-form";
import { OptionSelect } from "./option-select";
import { useDataEngine } from "./use-data-engine";

const TYPING_PAUSE = 150;

/** What a filter works on: a dataset after the steps before it. */
interface FilterInput {
  dataset: Dataset;
  steps: readonly Step[];
}

/** Creates a filter, or changes the one it receives. */
export function FilterPopover({
  trigger,
  children,
  filter,
  onSubmit,
  ...input
}: FilterInput & {
  trigger: ReactElement;
  children: ReactNode;
  filter?: FilterStep;
  onSubmit: (filter: FilterStep) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-4 p-4">
        <PopoverTitle>{t("steps.filter")}</PopoverTitle>
        <FilterForm
          {...input}
          filter={filter}
          onSubmit={(next) => {
            onSubmit(next);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Apart from the popover, so it starts again each time it opens. */
function FilterForm({
  dataset,
  steps,
  filter,
  onSubmit,
}: FilterInput & {
  filter: FilterStep | undefined;
  onSubmit: (filter: FilterStep) => void;
}) {
  const { t } = useTranslation();
  const { number, parseNumber } = useFormatter();
  const engine = useDataEngine();
  const columns = engine.columnsOf(dataset, steps);
  const id = useId();
  const {
    control,
    register,
    handleSubmit,
    formState,
    reset,
    setValue,
    clearErrors,
  } = useForm({
    resolver: zodResolver(
      filterFormSchema(columns, parseNumber, {
        required: t("common.required"),
        number: t("steps.number"),
      }),
    ),
    defaultValues: filterFields(filter, columns, number),
  });
  const [column, operator] = useWatch({
    control,
    name: ["column", "operator"],
  });
  const type = columns.find(({ name }) => name === column)?.type ?? "text";
  const input = inputOf(type, operator);
  const { operand: operandError, values: valuesError } = formState.errors;

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      className="flex flex-col gap-4"
    >
      <OptionSelect
        label={t("steps.column")}
        value={column}
        options={columns.map(({ name }) => ({ value: name, label: name }))}
        onValueChange={(next) => {
          // The condition and the value of a column rarely fit another.
          // Going back to the first column brings its condition back.
          if (next === formState.defaultValues?.column) {
            reset();
            return;
          }
          const options = { shouldDirty: true };
          setValue("column", next, options);
          setValue("operator", "is", options);
          setValue("values", [], options);
          setValue("operand", "", options);
          clearErrors();
        }}
        className="w-full"
      />
      <OptionSelect
        label={t("steps.operator")}
        value={operator}
        options={operatorsOf(type).map((value) => ({
          value,
          label:
            type === "date" &&
            (value === "less" ||
              value === "at-most" ||
              value === "greater" ||
              value === "at-least")
              ? t(`steps.dateOperators.${value}`)
              : t(`steps.operators.${value}`),
        }))}
        onValueChange={(next) => {
          setValue("operator", next, { shouldDirty: true });
          clearErrors();
        }}
        className="w-full"
      />
      {input === "values" && (
        <Controller
          control={control}
          name="values"
          render={({ field }) => (
            <ValuesField
              key={column}
              dataset={dataset}
              steps={steps}
              column={column}
              value={field.value}
              onValueChange={(next) => {
                // The order of choosing does not change the filter.
                const first = formState.defaultValues?.values ?? [];
                const isFirst =
                  next.length === first.length &&
                  next.every((item) => first.includes(item));
                field.onChange(isFirst ? first : next);
              }}
              error={valuesError?.message}
            />
          )}
        />
      )}
      {input !== null && input !== "values" && (
        <Field data-invalid={!!operandError}>
          <FieldLabel htmlFor={id} className="sr-only">
            {t("steps.value")}
          </FieldLabel>
          <Input
            // A date and a text do not share the same field.
            key={input}
            id={id}
            type={input === "date" ? "date" : "text"}
            inputMode={input === "number" ? "decimal" : undefined}
            placeholder={input === "date" ? undefined : t("steps.value")}
            autoComplete="off"
            aria-invalid={!!operandError}
            {...register("operand")}
          />
          {operandError && <FieldError>{operandError.message}</FieldError>}
        </Field>
      )}
      <Button type="submit" className="self-end" disabled={!formState.isDirty}>
        {t("steps.apply")}
      </Button>
    </form>
  );
}

/** The values a column has, to choose some. */
function ValuesField({
  dataset,
  steps,
  column,
  value,
  onValueChange,
  error,
}: FilterInput & {
  column: string;
  value: string[];
  onValueChange: (value: string[]) => void;
  error: string | undefined;
}) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const [text, setText] = useState("");
  const search = useDebounced(text.trim(), TYPING_PAUSE);
  const { data } = useColumnValues({ dataset, steps, column, search });
  return (
    <Field data-invalid={!!error} className="gap-2">
      <Input
        type="search"
        aria-label={t("steps.searchValues")}
        placeholder={t("steps.searchValues")}
        autoComplete="off"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <fieldset
        aria-label={t("steps.values")}
        className="-mx-1 flex max-h-52 min-w-0 flex-col overflow-y-auto"
      >
        {data?.items.map((item) => (
          <FieldLabel
            key={item}
            className="flex min-h-8 w-full items-center gap-2 rounded-md px-1 font-normal hover:bg-muted"
          >
            <Checkbox
              checked={value.includes(item)}
              onCheckedChange={(checked) =>
                onValueChange(
                  checked
                    ? [...value, item]
                    : value.filter((other) => other !== item),
                )
              }
            />
            <span className="truncate">{item}</span>
          </FieldLabel>
        ))}
        {data?.total === 0 && (
          <p className="px-1 py-1.5 text-muted-foreground">
            {t("steps.noValues")}
          </p>
        )}
      </fieldset>
      {data && data.total > data.items.length && (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("steps.moreValues", { total: number(data.total) })}
        </p>
      )}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}

/** Reads the different values of a column, up to a page. */
export const useColumnValues = ({
  dataset,
  steps,
  column,
  search = "",
  enabled = true,
}: FilterInput & { column: string; search?: string; enabled?: boolean }) => {
  const engine = useDataEngine();
  const { timeZone } = usePreferences();
  return useQuery({
    queryKey: [
      "values",
      timeZone,
      dataset.rowsId,
      dataset.columns,
      steps,
      column,
      search,
    ],
    queryFn: () =>
      engine.listValues(dataset, steps, column, {
        search,
        limit: MAX_PAGE_SIZE,
      }),
    enabled,
    placeholderData: keepPreviousData,
  });
};
