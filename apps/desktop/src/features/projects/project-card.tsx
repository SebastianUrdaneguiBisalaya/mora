import { Link } from "@tanstack/react-router";
import { CopyIcon, EllipsisIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { BrandMark } from "#features/brands";
import { useFormatter } from "#providers/preferences-provider";
import type { Brand } from "@mora/core";
import type { ProjectSummary } from "@mora/database";
import { Button } from "@mora/ui/components/button";
import { Card, CardTitle } from "@mora/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";

import { ProjectThumbnail } from "./project-thumbnail";

/** Height of a card, which the list needs to place the ones out of sight. */
export const CARD_HEIGHT = 276;

/** A project in the list, with its menu. */
export function ProjectCard({
  summary: { project, pieceCount, isSingleChart, thumbnail },
  brand,
  onRename,
  onDuplicate,
  onDelete,
}: {
  summary: ProjectSummary;
  brand: Brand | undefined;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormatter();
  const { name } = project;
  const content = isSingleChart
    ? t("projects.chart")
    : t("projects.pieces", { count: pieceCount });
  return (
    <Card className="min-w-0 gap-3 overflow-visible rounded-none bg-transparent py-0 ring-0">
      <Link
        to="/projects/$projectId"
        params={{ projectId: project.id }}
        aria-label={t("projects.open", { name })}
        draggable={false}
        className="group/thumbnail rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ProjectThumbnail thumbnail={thumbnail} isSingleChart={isSingleChart} />
      </Link>
      <div className="flex h-10 items-center gap-3">
        {brand && <BrandMark brand={brand} />}
        <div className="min-w-0 flex-1">
          <CardTitle className="truncate font-sans text-sm leading-5">
            {name}
          </CardTitle>
          <p className="truncate text-[0.8125rem] leading-5 text-muted-foreground">
            {brand ? `${brand.name}, ${content}` : content}
          </p>
        </div>
        <span className="text-[0.8125rem] text-muted-foreground">
          {format.relative(project.updatedAt)}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("projects.actions", { name })}
              />
            }
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-44 *:h-8 *:gap-2 *:px-2"
          >
            <DropdownMenuItem onClick={onRename}>
              <PencilIcon />
              {t("projects.rename")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onDuplicate}>
              <CopyIcon />
              {t("projects.duplicate")}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2Icon />
              {t("projects.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </Card>
  );
}
