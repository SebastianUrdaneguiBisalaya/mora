import { ChevronDownIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { columnIcons } from "#features/data";
import {
  aggregationSchema,
  type Column,
  type ColumnType,
  type Encoding,
} from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";
import { Field, FieldTitle } from "@mora/ui/components/field";

const isFigure = (type: ColumnType) =>
  type === "number" || type === "percentage";

function ColumnIcon({ type }: { type: ColumnType }) {
  const Icon = columnIcons[type];
  return <Icon className="text-muted-foreground" />;
}

/** Chooses the column of a part of the chart, and how its figures are calculated. */
export function ColumnMenu({
  label,
  value,
  columns,
  accepts,
  isRequired,
  onValueChange,
}: {
  label: string;
  value: Encoding | undefined;
  columns: readonly Column[];
  accepts: readonly ColumnType[];
  isRequired: boolean;
  onValueChange: (value: Encoding | undefined) => void;
}) {
  const { t } = useTranslation();
  const write = ({ column, aggregation }: Encoding) =>
    aggregation === null
      ? column
      : t("editor.calculated", {
          column,
          aggregation: t(`steps.aggregations.${aggregation}`).toLowerCase(),
        });
  const chosen = columns.find(({ name }) => name === value?.column);
  const canMeasure = accepts.some(isFigure);
  return (
    <Field>
      <FieldTitle className="text-[13px]">{label}</FieldTitle>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              aria-label={`${label}: ${value ? write(value) : t("editor.none")}`}
              // A column that was removed, or that changed its type.
              aria-invalid={value !== undefined && !chosen}
              className="h-9 w-full justify-start px-3 font-normal"
            />
          }
        >
          {chosen && <ColumnIcon type={chosen.type} />}
          <span className="truncate">
            {value ? write(value) : t("editor.none")}
          </span>
          <ChevronDownIcon className="ml-auto text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-(--anchor-width)">
          {!isRequired && (
            <>
              <DropdownMenuItem onClick={() => onValueChange(undefined)}>
                {t("editor.none")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {columns.map(({ name, type }) => {
            const isAccepted = accepts.includes(type);
            const title = (
              <>
                <ColumnIcon type={type} />
                <span className="truncate">{name}</span>
              </>
            );
            if (!canMeasure || (!isFigure(type) && isAccepted))
              return (
                <DropdownMenuItem
                  key={name}
                  disabled={!isAccepted}
                  onClick={() =>
                    onValueChange({ column: name, aggregation: null })
                  }
                >
                  {title}
                </DropdownMenuItem>
              );
            // Of names and dates only the rows can be counted.
            const calculations = isFigure(type)
              ? aggregationSchema.options
              : (["count"] as const);
            return (
              <DropdownMenuSub key={name}>
                <DropdownMenuSubTrigger>{title}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {isAccepted && (
                    <DropdownMenuItem
                      onClick={() =>
                        onValueChange({ column: name, aggregation: null })
                      }
                    >
                      {t("editor.asIs")}
                    </DropdownMenuItem>
                  )}
                  {calculations.map((aggregation) => (
                    <DropdownMenuItem
                      key={aggregation}
                      onClick={() =>
                        onValueChange({ column: name, aggregation })
                      }
                    >
                      {t(`steps.aggregations.${aggregation}`)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </Field>
  );
}
