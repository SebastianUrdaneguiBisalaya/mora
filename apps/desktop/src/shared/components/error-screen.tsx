import { useTranslation } from "react-i18next";

import { describeError } from "#utils/describe-error";
import { Button } from "@mora/ui/components/button";

/** Takes the place of what could not be shown, and offers to try again. */
export function ErrorScreen({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  return (
    <main
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-6 p-10 text-center"
    >
      <div className="flex max-w-md flex-col gap-2">
        <h1 className="font-heading text-2xl font-medium">
          {t("errors.title")}
        </h1>
        <p className="text-sm text-pretty text-muted-foreground">
          {describeError(error, t)}
        </p>
      </div>
      <Button variant="outline" onClick={onRetry}>
        {t("common.retry")}
      </Button>
    </main>
  );
}
