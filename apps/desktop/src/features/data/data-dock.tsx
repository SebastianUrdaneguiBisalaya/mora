import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useFormatter } from "#providers/preferences-provider";
import type { Dataset, Id, Project } from "@mora/core";
import {
  addFilter,
  removeStep,
  replaceFilter,
  setGroup,
  setSort,
} from "@mora/data-engine";
import { Button } from "@mora/ui/components/button";
import { Tabs, TabsList, TabsTrigger } from "@mora/ui/components/tabs";

import { DataTable } from "./data-table";
import { FilterChip } from "./filter-chip";
import { FilterPopover } from "./filter-popover";
import { GroupPopover } from "./group-popover";
import { SortPopover } from "./sort-popover";
import { SourceNotice } from "./source-notice";
import { useDataEngine } from "./use-data-engine";
import { useChangeType } from "./use-dataset-mutations";
import { type Source, useSourceReview, useSources } from "./use-sources";
import { useSteps } from "./use-steps";

/** Changes of a file that are in sight. */
export type ChangesView = "added" | "removed";

const NO_SOURCE: Source = { status: "current", state: null };

/** The rows of the tables of a project, under the canvas. */
export function DataDock({
  project,
  datasets,
  selected,
  changes,
  onSelect,
  onChangesView,
  onAdd,
  onHide,
}: {
  project: Project;
  datasets: readonly Dataset[];
  selected: Dataset;
  /** `undefined` shows the data and not its changes. */
  changes: ChangesView | undefined;
  onSelect: (datasetId: Id) => void;
  onChangesView: (view: ChangesView | undefined) => void;
  onAdd: () => void;
  onHide: () => void;
}) {
  const { t } = useTranslation();
  const source = useSources(datasets).get(selected.id) ?? NO_SOURCE;
  const review = useSourceReview(selected, source);
  const isReviewing = changes !== undefined && review.data !== undefined;
  return (
    <section
      aria-label={t("data.title")}
      className="flex h-full min-h-0 flex-col bg-background"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 px-4">
        <SegmentedTabs
          label={t("data.title")}
          value={selected.id}
          options={datasets.map(({ id, name }) => ({ value: id, label: name }))}
          onValueChange={onSelect}
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("data.add")}
          onClick={onAdd}
        >
          <PlusIcon />
        </Button>
        <div className="flex-1" />
        {!isReviewing && (
          <StepControls
            key={selected.id}
            project={project}
            dataset={selected}
          />
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("data.hide")}
          onClick={onHide}
        >
          <ChevronDownIcon />
        </Button>
      </div>
      <SourceNotice
        projectId={project.id}
        dataset={selected}
        source={source}
        review={review}
        isReviewing={isReviewing}
        onReviewChange={(next) => {
          const first = review.data?.changes.added === 0 ? "removed" : "added";
          onChangesView(next ? first : undefined);
        }}
      />
      {isReviewing ? (
        <ChangesTable
          review={review.data}
          view={changes}
          onViewChange={onChangesView}
        />
      ) : (
        <ProjectTable key={selected.id} project={project} dataset={selected} />
      )}
    </section>
  );
}

/** Filters, group and order of a table. */
function StepControls({
  project,
  dataset,
}: {
  project: Project;
  dataset: Dataset;
}) {
  const { t } = useTranslation();
  const engine = useDataEngine();
  const { steps, setSteps } = useSteps(project, dataset);
  const columns = engine.columnsOf(dataset, steps);
  const groupIndex = steps.findIndex(({ kind }) => kind === "group");
  const beforeGroup =
    groupIndex < 0
      ? steps.filter(({ kind }) => kind === "filter")
      : steps.slice(0, groupIndex);
  return (
    <>
      <div className="flex min-w-0 items-center gap-2 overflow-x-auto">
        {steps.map(
          (step, index) =>
            step.kind === "filter" && (
              <FilterChip
                // Equal filters are possible, so its position names it.
                // oxlint-disable-next-line react/no-array-index-key
                key={`${index} ${step.column}`}
                dataset={dataset}
                steps={steps.slice(0, index)}
                filter={step}
                onChange={(next) =>
                  setSteps(replaceFilter(steps, index, next), "filterChanged")
                }
                onRemove={() =>
                  setSteps(removeStep(dataset, steps, index), "filterRemoved")
                }
              />
            ),
        )}
      </div>
      <FilterPopover
        dataset={dataset}
        steps={steps}
        onSubmit={(filter) => setSteps(addFilter(steps, filter), "filterAdded")}
        trigger={<Button variant="ghost" />}
      >
        <PlusIcon />
        {t("steps.filter")}
      </FilterPopover>
      <GroupPopover
        columns={engine.columnsOf(dataset, beforeGroup)}
        group={steps.find((step) => step.kind === "group")}
        onSubmit={(group) =>
          setSteps(
            setGroup(dataset, steps, group),
            group ? "grouped" : "ungrouped",
          )
        }
      />
      <SortPopover
        columns={columns}
        sort={steps.findLast((step) => step.kind === "sort")}
        onSubmit={(sort) =>
          setSteps(setSort(steps, sort), sort ? "sorted" : "unsorted")
        }
      />
    </>
  );
}

function ProjectTable({
  project,
  dataset,
}: {
  project: Project;
  dataset: Dataset;
}) {
  const { steps } = useSteps(project, dataset);
  const changeType = useChangeType();
  const isGrouped = steps.some(({ kind }) => kind === "group");
  return (
    <DataTable
      dataset={dataset}
      steps={steps}
      label={dataset.name}
      onTypeChange={
        // The columns of a group are results, not those of the file.
        isGrouped ? undefined : (name, type) => changeType(dataset, name, type)
      }
    />
  );
}

const NO_STEPS: never[] = [];

/** The rows that are new in the file, or those that are gone. */
function ChangesTable({
  review,
  view,
  onViewChange,
}: {
  review: NonNullable<ReturnType<typeof useSourceReview>["data"]>;
  view: ChangesView;
  onViewChange: (view: ChangesView) => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const { added, removed } = review.changes;
  return (
    <>
      <div className="flex h-14 shrink-0 items-center px-4">
        <SegmentedTabs
          label={t("data.changes")}
          value={view}
          options={[
            {
              value: "added",
              label: t("data.newRows", { count: added, rows: number(added) }),
            },
            {
              value: "removed",
              label: t("data.removedRows", {
                count: removed,
                rows: number(removed),
              }),
            },
          ]}
          onValueChange={onViewChange}
        />
      </div>
      <DataTable
        key={view}
        dataset={review[view]}
        steps={NO_STEPS}
        label={t("data.changes")}
      />
    </>
  );
}

/** Chooses one of a few views, all in sight. */
function SegmentedTabs<Value extends string>({
  label,
  value,
  options,
  onValueChange,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onValueChange: (value: Value) => void;
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        const option = options.find((item) => item.value === next);
        if (option) onValueChange(option.value);
      }}
      className="min-w-24 overflow-x-auto"
    >
      <TabsList
        aria-label={label}
        className="justify-start gap-1 p-1 group-data-horizontal/tabs:h-9"
      >
        {options.map((option) => (
          <TabsTrigger
            key={option.value}
            value={option.value}
            className="h-7 flex-none px-3 text-[0.8125rem]"
          >
            <span className="max-w-60 truncate">{option.label}</span>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
