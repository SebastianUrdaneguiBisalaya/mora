import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import { SquaresChart } from "#shared/components/squares-chart";

const AMOUNT = 16_289_000;
const DATE = "2025-12-31T23:30:00.000Z";

/** Fictional result that shows the chosen formats, with a different chart on each step. */
export function Sample({ step }: { step: number }) {
  const { t } = useTranslation();
  const format = useFormatter();
  return (
    <aside className="flex min-w-0 flex-1 items-center justify-center border-l bg-sidebar p-10">
      <div className="flex h-full max-h-160 w-full max-w-140 flex-col gap-14">
        <div className="flex flex-wrap items-end justify-between gap-x-6">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">
              {t("onboarding.sampleTitle")}
            </span>
            <span className="font-heading text-[2rem] leading-10 font-medium whitespace-nowrap">
              S/ {format.number(AMOUNT, { minimumFractionDigits: 2 })}
            </span>
          </div>
          <span className="text-sm leading-7 text-muted-foreground">
            {format.dateTime(DATE)}
          </span>
        </div>
        <SquaresChart shape={step} className="min-h-0 w-full flex-1" />
      </div>
    </aside>
  );
}
