import { cn } from "cn";
import {
  EllipsisIcon,
  ImageOffIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Brand, Id } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";

import { BrandMark } from "./brand-mark";

/** Sidebar list of brands with selection and per-brand actions. */
export function BrandList({
  brands,
  counts,
  selectedId,
  onSelect,
  onRename,
  onRemoveLogo,
  onDelete,
}: {
  brands: Brand[];
  counts: Record<Id, number>;
  selectedId: Id;
  onSelect: (id: Id) => void;
  onRename: (brand: Brand) => void;
  onRemoveLogo: (brand: Brand) => void;
  onDelete: (brand: Brand) => void;
}) {
  const { t } = useTranslation();

  return (
    <nav
      aria-label={t("navigation.brands")}
      className="flex shrink-0 flex-col gap-1 lg:-ml-2 lg:w-58"
    >
      {brands.map((brand) => {
        const isSelected = brand.id === selectedId;
        const count = counts[brand.id] ?? 0;
        return (
          <div
            key={brand.id}
            className={cn(
              "group flex h-14 items-center gap-1 rounded-[10px] px-2 transition-colors",
              isSelected ? "bg-muted" : "hover:bg-muted/60",
            )}
          >
            <button
              type="button"
              aria-current={isSelected ? "true" : undefined}
              onClick={() => onSelect(brand.id)}
              className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <BrandMark brand={brand} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm leading-5 font-medium">
                  {brand.name}
                </p>
                <p className="truncate text-[13px] leading-4 text-muted-foreground">
                  {t("brands.projects", { count })}
                </p>
              </div>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("brands.actions", { name: brand.name })}
                    className={cn(
                      "shrink-0 transition-opacity",
                      isSelected
                        ? "opacity-100"
                        : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100",
                    )}
                  />
                }
              >
                <EllipsisIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-44 *:h-8 *:gap-2 *:px-2"
              >
                <DropdownMenuItem onClick={() => onRename(brand)}>
                  <PencilIcon />
                  {t("brands.rename")}
                </DropdownMenuItem>
                {brand.logoId && (
                  <DropdownMenuItem onClick={() => onRemoveLogo(brand)}>
                    <ImageOffIcon />
                    {t("brands.removeLogo")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onDelete(brand)}
                >
                  <Trash2Icon />
                  {t("brands.delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      })}
    </nav>
  );
}
