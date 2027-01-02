import { PlusIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { SquaresChart } from "#shared/components/squares-chart";
import { Button } from "@mora/ui/components/button";

/** What the canvas shows while the project has no data. */
export function EmptyCanvas({ onAddData }: { onAddData: () => void }) {
  const { t } = useTranslation();
  return (
    // Only its button takes the pointer, so the canvas can still be moved.
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-8">
      {/* The bars only fill the lower part of the picture. */}
      <SquaresChart shape={0} viewBox="0 120 560 280" className="h-42 w-84" />
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="font-heading text-xl font-medium">
          {t("editor.emptyTitle")}
        </h2>
        <p className="text-muted-foreground">{t("editor.emptyDescription")}</p>
      </div>
      <Button className="pointer-events-auto" onClick={onAddData}>
        <PlusIcon data-icon="inline-start" />
        {t("data.add")}
      </Button>
    </div>
  );
}
