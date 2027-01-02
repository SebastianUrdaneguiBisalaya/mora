import { useNavigate } from "@tanstack/react-router";
import { CheckIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useLoadedTypefaces, useTypefaces } from "#features/typefaces";
import {
  DEFAULT_TYPEFACE,
  fontFamily,
  isIncluded,
  TYPEFACES,
} from "@mora/chart-themes";
import type { Brand } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";

/** Side-by-side picker for title and text typefaces. */
export function BrandTypographyCard({
  brand,
  onChange,
}: {
  brand: Brand;
  onChange: (
    changes: Pick<Brand, "titleFont"> | Pick<Brand, "textFont">,
  ) => void;
}) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t("brands.typography")}
      className="grid grid-cols-1 gap-6 rounded-xl border p-6 sm:grid-cols-2 @[720px]:col-span-7"
    >
      <TypefaceSpecimen
        value={brand.titleFont}
        role={t("brands.titles")}
        actionLabel={t("brands.changeTitleFont")}
        weightClass="font-medium"
        onSelect={(titleFont) => onChange({ titleFont })}
      />
      <TypefaceSpecimen
        value={brand.textFont}
        role={t("brands.text")}
        actionLabel={t("brands.changeTextFont")}
        weightClass="font-normal"
        onSelect={(textFont) => onChange({ textFont })}
      />
    </section>
  );
}

function TypefaceSpecimen({
  value: stored,
  role,
  actionLabel,
  weightClass,
  onSelect,
}: {
  value: string;
  role: string;
  actionLabel: string;
  weightClass: string;
  onSelect: (name: string) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const own = useTypefaces();
  const names = [
    ...Object.keys(TYPEFACES),
    ...(own ?? []).map(({ family }) => family),
  ];
  useLoadedTypefaces(names);
  // One that was deleted is drawn with the default one.
  const value =
    own && !isIncluded(stored) && !names.includes(stored)
      ? DEFAULT_TYPEFACE
      : stored;

  return (
    <div className="flex min-w-0 flex-col justify-between gap-4">
      <span
        aria-hidden="true"
        className={`text-[72px] leading-none tracking-tight ${weightClass}`}
        style={{ fontFamily: fontFamily(value) }}
      >
        Aa
      </span>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm leading-5 font-medium">{value}</p>
          <p className="text-[13px] leading-4 text-muted-foreground">{role}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                aria-label={actionLabel}
                className="h-7 shrink-0"
              />
            }
          >
            {t("brands.changeFont")}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {names.map((name) => (
              <DropdownMenuItem
                key={name}
                onClick={() => {
                  if (name !== stored) onSelect(name);
                }}
                className="h-8 justify-between px-2"
                style={{ fontFamily: fontFamily(name) }}
              >
                <span>{name}</span>
                {name === value && <CheckIcon className="size-4" />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="h-8 px-2"
              onClick={() =>
                void navigate({
                  to: ".",
                  search: (previous) => ({
                    ...previous,
                    settings: "typefaces" as const,
                  }),
                })
              }
            >
              {t("typefaces.add")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
