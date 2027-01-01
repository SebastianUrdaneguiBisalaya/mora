import { cn } from "cn";
import { ChartColumnIcon } from "lucide-react";

import type { ProjectSummary } from "@mora/database";

/** A chart on paper, or a view of the canvas when there are several pieces. */
export function ProjectThumbnail({
  thumbnail,
  isSingleChart,
}: Pick<ProjectSummary, "thumbnail" | "isSingleChart">) {
  const onPaper = isSingleChart && thumbnail !== null;
  return (
    <span
      className={cn(
        "flex h-56 items-center justify-center overflow-hidden rounded-xl border transition-colors",
        onPaper
          ? "bg-paper px-8 py-6 group-hover/thumbnail:border-foreground/25"
          : "border-transparent bg-workspace group-hover/thumbnail:border-border",
      )}
    >
      {thumbnail === null ? (
        <ChartColumnIcon className="size-6 text-muted-foreground" />
      ) : (
        // An image cannot run scripts or load anything, unlike inline SVG.
        <img
          src={`data:image/svg+xml,${encodeURIComponent(thumbnail)}`}
          alt=""
          draggable={false}
          className={cn(
            "size-full",
            onPaper ? "object-contain" : "object-cover object-top-left",
          )}
        />
      )}
    </span>
  );
}
