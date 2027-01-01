import { Table2Icon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Toggle } from "@mora/ui/components/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@mora/ui/components/tooltip";

/** Tools of the canvas. */
export function Toolbar({
  isDataOpen,
  onDataToggle,
}: {
  isDataOpen: boolean;
  onDataToggle: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="toolbar"
      aria-label={t("editor.tools")}
      aria-orientation="vertical"
      className="absolute top-1/2 left-4 z-10 flex -translate-y-1/2 flex-col gap-1 rounded-xl border bg-card p-1 shadow-sm"
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Toggle
              size="lg"
              className="px-0"
              aria-label={t("data.title")}
              pressed={isDataOpen}
              onPressedChange={onDataToggle}
            />
          }
        >
          <Table2Icon />
        </TooltipTrigger>
        <TooltipContent side="right">{t("data.title")}</TooltipContent>
      </Tooltip>
    </div>
  );
}
