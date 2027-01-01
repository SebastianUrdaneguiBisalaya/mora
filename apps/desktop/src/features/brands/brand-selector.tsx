import { Link } from "@tanstack/react-router";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { getDatabase } from "#lib/database";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import type { Id, Project } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";

import { BrandMark } from "./brand-mark";
import { useBrands } from "./use-brands";

/** Header dropdown in the editor to change the brand assigned to a project. */
export function BrandSelector({ project }: { project: Project }) {
  const { t } = useTranslation();
  const { data: brands = [] } = useBrands();
  const current = brands.find((brand) => brand.id === project.brandId) ?? null;

  const assign = useDataMutation({
    mutationFn: async (brandId: Id | null) =>
      (await getDatabase()).projects.update(project.id, { brandId }),
    invalidates: [["projects"], ["identity"]],
    result: (_, brandId) => ({
      title: t("brands.projectChanged"),
      description:
        brands.find((brand) => brand.id === brandId)?.name ?? t("brands.none"),
    }),
  });

  const select = (brandId: Id | null) => {
    if (brandId !== project.brandId) assign.mutate(brandId);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            aria-label={t("brands.selector")}
            className="h-8 gap-2 px-2.5"
          />
        }
      >
        {current && (
          <BrandMark
            brand={current}
            className="size-5 rounded-[5px] text-[10px]"
          />
        )}
        <span className="max-w-40 truncate text-sm font-medium">
          {current ? current.name : t("brands.none")}
        </span>
        <ChevronDownIcon className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {brands.map((brand) => (
          <DropdownMenuItem
            key={brand.id}
            onClick={() => select(brand.id)}
            className="h-8 justify-between gap-2 px-2"
          >
            <span className="flex min-w-0 items-center gap-2">
              <BrandMark
                brand={brand}
                className="size-5 rounded-[5px] text-[10px]"
              />
              <span className="truncate">{brand.name}</span>
            </span>
            {brand.id === project.brandId && (
              <CheckIcon className="size-4 shrink-0" />
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          onClick={() => select(null)}
          className="h-8 justify-between gap-2 px-2"
        >
          <span>{t("brands.none")}</span>
          {project.brandId === null && (
            <CheckIcon className="size-4 shrink-0" />
          )}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to="/brands" />} className="h-8 px-2">
          {t("brands.manage")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
