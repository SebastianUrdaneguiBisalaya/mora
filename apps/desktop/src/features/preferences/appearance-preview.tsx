import { cn } from "cn";

import type { Appearance } from "@mora/core";

const bars = ["h-[36%]", "h-[54%]", "h-[45%]", "h-[72%]", "h-[96%]"];

/** Skeleton of the app. The class gives it its own theme, whatever the current one. */
function Skeleton({ theme }: { theme: "light" | "dark" }) {
  return (
    <span
      className={cn(
        theme,
        "absolute inset-0 flex flex-col gap-2 bg-background p-2 text-foreground",
      )}
    >
      <span className="flex items-center gap-1">
        <span className="size-2 rounded-xs bg-brand" />
        <span className="h-1 w-7 rounded-xs bg-foreground/15" />
        <span className="ml-auto h-2 w-4 rounded-xs bg-foreground/15" />
      </span>
      <span className="flex flex-1 items-end gap-1 rounded-sm bg-foreground/8 p-2">
        {bars.map((height) => (
          <span
            key={height}
            className={cn(
              height,
              "flex-1 rounded-xs bg-foreground/10 last:bg-brand",
            )}
          />
        ))}
      </span>
    </span>
  );
}

/** What the app looks like with an appearance. System is half and half. */
export function AppearancePreview({ value }: { value: Appearance }) {
  return (
    <span aria-hidden="true">
      <Skeleton theme={value === "dark" ? "dark" : "light"} />
      {value === "system" && (
        <span className="absolute inset-0 [clip-path:inset(0_0_0_50%)]">
          <Skeleton theme="dark" />
        </span>
      )}
    </span>
  );
}
