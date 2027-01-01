import {
  CalendarIcon,
  ChevronDownIcon,
  HashIcon,
  MapPinIcon,
  PercentIcon,
  TypeIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { type Column, type ColumnType, columnTypeSchema } from "@mora/core";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";

/** The icon of each type of column. */
export const columnIcons = {
  text: TypeIcon,
  number: HashIcon,
  percentage: PercentIcon,
  date: CalendarIcon,
  place: MapPinIcon,
} satisfies Record<ColumnType, unknown>;

/** Name and type of a column. */
export function ColumnHeader({
  column: { name, type },
  onTypeChange,
}: {
  column: Column;
  /** Without it, the type is the result of a calculation and cannot change. */
  onTypeChange: ((type: ColumnType) => void) | undefined;
}) {
  const { t } = useTranslation();
  const Icon = columnIcons[type];
  const content = (
    <>
      <Icon className="size-[0.9375rem] shrink-0 text-muted-foreground" />
      <span className="truncate" title={name}>
        {name}
      </span>
    </>
  );
  const className = "flex w-full items-center gap-2 px-4 py-2 leading-5";
  if (!onTypeChange) return <div className={className}>{content}</div>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("data.changeType", {
          name,
          type: t(`data.types.${type}`),
        })}
        className={`${className} outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-expanded:bg-muted`}
      >
        {content}
        <ChevronDownIcon className="size-[0.8125rem] shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuRadioGroup
          value={type}
          onValueChange={(next) => {
            const chosen = columnTypeSchema.safeParse(next);
            if (chosen.success && chosen.data !== type)
              onTypeChange(chosen.data);
          }}
        >
          {columnTypeSchema.options.map((option) => {
            const OptionIcon = columnIcons[option];
            return (
              <DropdownMenuRadioItem
                key={option}
                value={option}
                closeOnClick
                className="h-8 gap-2"
              >
                <OptionIcon className="text-muted-foreground" />
                {t(`data.types.${option}`)}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
