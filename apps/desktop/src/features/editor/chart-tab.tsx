import { zodResolver } from "@hookform/resolvers/zod";
import { type ReactNode, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { OptionSelect } from "#features/data";
import { useMaps } from "#features/maps";
import type { ChartTheme } from "@mora/chart-themes";
import {
  type Chart,
  chartContentSchema,
  chartSchema,
  type Column,
} from "@mora/core";
import { Button } from "@mora/ui/components/button";
import { Field, FieldError, FieldTitle } from "@mora/ui/components/field";
import { Input } from "@mora/ui/components/input";
import { Separator } from "@mora/ui/components/separator";
import {
  channelsOf,
  chartSpec,
  type DrawableChartType,
  isDrawable,
  type OptionName,
  type OptionSpec,
  ownMapId,
  toggleDefault,
} from "@mora/visualization";

import { ColumnMenu } from "./column-menu";
import { Section, SwitchRow, type TabProps } from "./panel-parts";
import { useAutosave } from "./use-autosave";

const fieldsSchema = z.object({
  ...chartSchema.pick({ encodings: true, options: true }).shape,
  ...chartContentSchema.pick({ style: true }).shape,
});

/** Always in sight, because most charts are changed with them. */
const COMMON: ReadonlySet<string> = new Set(["color", "column"]);
const isOption = (
  name: string,
  options: Readonly<Partial<Record<OptionName, OptionSpec>>>,
): name is OptionName => Object.hasOwn(options, name);

/** What the chart draws: its columns and its settings. */
export function ChartTab({
  content: { chart, style: initialStyle },
  onEdit,
  columns,
  theme,
}: TabProps & { columns: readonly Column[]; theme: ChartTheme }) {
  const { t } = useTranslation();
  const [isComplete, setIsComplete] = useState(false);
  const form = useForm({
    resolver: zodResolver(fieldsSchema),
    defaultValues: {
      encodings: chart.encodings,
      options: chart.options,
      style: initialStyle,
    },
  });
  useAutosave(form, ({ encodings, options, style }) =>
    onEdit({ chart: { ...chart, encodings, options }, style }),
  );
  const { control, setValue } = form;
  const [encodings, options, style] = useWatch({
    control,
    name: ["encodings", "options", "style"],
  });
  const { type } = chart;
  if (!isDrawable(type)) return null;

  const spec = chartSpec(type);
  const channels = channelsOf({ ...chart, encodings }, columns);
  const shown = channels.filter(
    ({ channel, required }) =>
      isComplete ||
      required ||
      COMMON.has(channel) ||
      encodings[channel] !== undefined,
  );
  const setOption = (
    name: OptionName,
    value: Chart["options"][string] | undefined,
  ) => {
    const { [name]: _, ...others } = options;
    setValue(
      "options",
      value === undefined ? others : { ...others, [name]: value },
    );
  };
  const directLabels = style.directLabels ?? theme.tokens.directLabels;
  const names = Object.keys(spec.options)
    .filter((name) => isOption(name, spec.options))
    // Without panels, there is nothing to make independent.
    .filter(
      (name) =>
        name !== "independentPanels" || encodings.column || encodings.row,
    );
  const hasDirectLabels =
    spec.options.showValues === undefined && encodings.color !== undefined;

  return (
    <div className="flex flex-col gap-6">
      <Section title={t("editor.columns")}>
        {shown.map(({ channel, accepts, required }) => (
          <ColumnMenu
            key={channel}
            label={t(`editor.channels.${channel}`)}
            value={encodings[channel]}
            columns={columns}
            accepts={accepts}
            isRequired={required}
            onValueChange={(value) => {
              const { [channel]: _, ...others } = encodings;
              setValue(
                "encodings",
                value ? { ...others, [channel]: value } : others,
              );
            }}
          />
        ))}
        {type === "table" && (
          <p className="text-[13px] text-muted-foreground">
            {t("editor.everyColumn")}
          </p>
        )}
        {(isComplete || shown.length < channels.length) && (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={isComplete}
            className="self-start text-muted-foreground"
            onClick={() => setIsComplete(!isComplete)}
          >
            {t(isComplete ? "editor.fewerColumns" : "editor.moreColumns")}
          </Button>
        )}
      </Section>
      {(names.length > 0 || hasDirectLabels || spec.flippable) && (
        <>
          <Separator />
          <Section title={t("editor.options")}>
            <div className="-mt-2 flex flex-col gap-1">
              {spec.flippable && encodings.x && encodings.y && (
                <Button
                  variant="outline"
                  className="mb-2"
                  onClick={() =>
                    setValue("encodings", {
                      ...encodings,
                      x: encodings.y,
                      y: encodings.x,
                    })
                  }
                >
                  {t("editor.flip")}
                </Button>
              )}
              {hasDirectLabels && (
                <SwitchRow
                  label={t("editor.directLabels")}
                  checked={directLabels}
                  onCheckedChange={(checked) =>
                    setValue("style", { ...style, directLabels: checked })
                  }
                />
              )}
              {names.map((name) => {
                const option = spec.options[name];
                return (
                  option && (
                    <Option
                      key={name}
                      type={type}
                      name={name}
                      spec={option}
                      value={options[name]}
                      directLabels={directLabels}
                      onValueChange={(value) => setOption(name, value)}
                    />
                  )
                );
              })}
            </div>
          </Section>
        </>
      )}
    </div>
  );
}

const automatic = ["automatic", "yes", "no"] as const;

/** A setting of the chart, with the control of its kind. */
function Option({
  type,
  name,
  spec,
  value,
  directLabels,
  onValueChange,
}: {
  type: DrawableChartType;
  name: OptionName;
  spec: OptionSpec;
  value: Chart["options"][string] | undefined;
  directLabels: boolean;
  onValueChange: (value: Chart["options"][string] | undefined) => void;
}) {
  const { t } = useTranslation();
  const label = t(`editor.settings.${name}`);
  if (spec.kind === "toggle") {
    const initial = toggleDefault(type, name, directLabels);
    const isOn = typeof value === "boolean" ? value : initial;
    if (initial !== null)
      return (
        <SwitchRow
          label={label}
          checked={isOn ?? false}
          onCheckedChange={onValueChange}
        />
      );
    return (
      <OptionRow label={label}>
        <OptionSelect
          label={label}
          value={isOn === null ? "automatic" : isOn ? "yes" : "no"}
          options={automatic.map((choice) => ({
            value: choice,
            label: t(`editor.${choice}`),
          }))}
          onValueChange={(next) =>
            onValueChange(next === "automatic" ? undefined : next === "yes")
          }
        />
      </OptionRow>
    );
  }
  if (name === "region" && spec.kind === "choice")
    return (
      <MapOption
        label={label}
        included={spec.choices}
        value={value}
        ownId={
          value === undefined
            ? null
            : ownMapId({ type, options: { region: value } })
        }
        onValueChange={onValueChange}
      />
    );
  if (spec.kind === "choice") {
    const known = spec.choices.find((choice) => choice === value);
    return (
      <OptionRow label={label}>
        <OptionSelect
          label={label}
          value={known ?? spec.choices[0]}
          options={spec.choices.map((choice) => ({
            value: choice,
            label: t(`editor.choices.${choice}`),
          }))}
          onValueChange={onValueChange}
        />
      </OptionRow>
    );
  }
  return (
    <NumberOption
      label={label}
      spec={spec}
      value={typeof value === "number" ? value : undefined}
      onValueChange={onValueChange}
    />
  );
}

/** Which map draws the places: an included one, or one of the user. */
function MapOption({
  label,
  included,
  value,
  ownId,
  onValueChange,
}: {
  label: string;
  included: Extract<OptionSpec, { kind: "choice" }>["choices"];
  value: Chart["options"][string] | undefined;
  /** The map of the user that is chosen, if it is not an included one. */
  ownId: string | null;
  onValueChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const { data: maps = [] } = useMaps();
  const isMissing = ownId !== null && !maps.some(({ id }) => id === ownId);
  return (
    <OptionRow label={label}>
      <OptionSelect<string>
        label={label}
        value={
          ownId ?? included.find((choice) => choice === value) ?? included[0]
        }
        options={[
          ...included.map((choice) => ({
            value: choice,
            label: t(`editor.choices.${choice}`),
          })),
          ...maps.map(({ id, name }) => ({ value: id, label: name })),
          ...(isMissing
            ? [{ value: ownId, label: t("editor.deletedMap") }]
            : []),
        ]}
        onValueChange={onValueChange}
        className="max-w-44"
      />
    </OptionRow>
  );
}

function OptionRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-2 py-0.5">
      <span className="text-sm">{label}</span>
      {children}
    </div>
  );
}

/** A number. Empty, the chart decides it. */
function NumberOption({
  label,
  spec: { min, max, integer },
  value,
  onValueChange,
}: {
  label: string;
  spec: Extract<OptionSpec, { kind: "number" }>;
  value: number | undefined;
  onValueChange: (value: number | undefined) => void;
}) {
  const { t } = useTranslation();
  const [isInvalid, setIsInvalid] = useState(false);
  return (
    <Field className="gap-1">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <FieldTitle className="font-normal">{label}</FieldTitle>
        <Input
          type="number"
          aria-label={label}
          aria-invalid={isInvalid}
          min={min}
          max={max}
          step={integer ? 1 : "any"}
          placeholder={t("editor.automatic")}
          defaultValue={value}
          className="w-28"
          onChange={(event) => {
            const { value: text, valueAsNumber: next, validity } = event.target;
            const isEmpty = text === "" && !validity.badInput;
            const isValid =
              isEmpty ||
              (next >= min &&
                next <= max &&
                (!integer || Number.isInteger(next)));
            setIsInvalid(!isValid);
            if (isValid) onValueChange(isEmpty ? undefined : next);
          }}
        />
      </div>
      {isInvalid && <FieldError>{t("editor.invalid")}</FieldError>}
    </Field>
  );
}
