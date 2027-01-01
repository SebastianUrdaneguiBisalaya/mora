import { useTranslation } from "react-i18next";

import { SquaresChart } from "#shared/components/squares-chart";

/** What the canvas shows while the project has no data. */
export function EmptyCanvas() {
  const { t } = useTranslation();
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-8">
      {/* The bars only fill the lower part of the picture. */}
      <SquaresChart shape={0} viewBox="0 120 560 280" className="h-42 w-84" />
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="font-heading text-xl font-medium">
          {t("editor.emptyTitle")}
        </h2>
        <p className="text-muted-foreground">{t("editor.emptyDescription")}</p>
      </div>
    </div>
  );
}
