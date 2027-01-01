import { FileSearchIcon, RefreshCwIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import { describeError } from "#utils/describe-error";
import type { Dataset, Id } from "@mora/core";
import { Button } from "@mora/ui/components/button";

import {
  useDescribeChanges,
  useLocateSource,
  useUpdateDataset,
} from "./use-dataset-mutations";
import type { Source, useSourceReview } from "./use-sources";

/** Says that the file of a table changed or is gone, and what can be done. */
export function SourceNotice({
  projectId,
  dataset,
  source,
  review,
  isReviewing,
  onReviewChange,
}: {
  projectId: Id;
  dataset: Dataset;
  source: Source;
  review: ReturnType<typeof useSourceReview>;
  /** The changes are in sight, in place of the data. */
  isReviewing: boolean;
  onReviewChange: (isReviewing: boolean) => void;
}) {
  const { t } = useTranslation();
  const { time, date, nearDay } = useFormatter();
  const describeChanges = useDescribeChanges();
  const update = useUpdateDataset(projectId);
  const locate = useLocateSource();

  if (source.status === "missing")
    return (
      <Notice
        icon={<FileSearchIcon />}
        text={t("data.sourceMissing", { name: dataset.name })}
      >
        <Button variant="outline" size="sm" onClick={() => locate(dataset)}>
          {t("data.locate")}
        </Button>
      </Notice>
    );
  if (source.status === "current" || !source.state) return null;

  const at = new Date(source.state.modifiedAt).toISOString();
  const day = nearDay(at) ?? t("data.onDate", { date: date(at) });
  const when = t("data.when", { day, time: time(at) });
  const { data, error } = review;
  if (error && !review.isFetching)
    return (
      <Notice
        icon={<RefreshCwIcon />}
        text={t("data.sourceFailed", {
          when,
          reason: describeError(error, t),
        })}
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => void review.refetch()}
        >
          {t("common.retry")}
        </Button>
      </Notice>
    );
  if (!data)
    return (
      <Notice
        icon={<RefreshCwIcon />}
        text={t("data.sourceReading", { when })}
      />
    );

  const changes = describeChanges(data.changes);
  return (
    <Notice
      icon={<RefreshCwIcon />}
      text={
        changes
          ? t("data.sourceChanged", { when, changes })
          : t("data.sourceSame", { when })
      }
    >
      {changes && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onReviewChange(!isReviewing)}
        >
          {isReviewing ? t("data.backToData") : t("data.seeChanges")}
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={update.isPending}
        onClick={() =>
          update.mutate(
            { previous: dataset, ...data },
            { onSuccess: () => onReviewChange(false) },
          )
        }
      >
        {t("data.update")}
      </Button>
    </Notice>
  );
}

function Notice({
  icon,
  text,
  children,
}: {
  icon: ReactNode;
  text: string;
  children?: ReactNode;
}) {
  return (
    <output className="flex h-12 shrink-0 items-center gap-3 bg-brand-muted px-4 *:[svg]:size-4 *:[svg]:shrink-0 *:[svg]:text-brand">
      {icon}
      <span className="min-w-0 flex-1 truncate" title={text}>
        {text}
      </span>
      {children}
    </output>
  );
}
