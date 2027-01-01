import { useTranslation } from "react-i18next";

import { projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import type { Dataset, Project, Step } from "@mora/core";
import { keepValidSteps } from "@mora/data-engine";

/** What is done to a dataset in a project, and how to change it. */
export const useSteps = (project: Project, dataset: Dataset) => {
  const { t } = useTranslation();
  const steps = keepValidSteps(dataset, project.steps[dataset.id] ?? []);
  const save = async (next: readonly Step[]) =>
    (await getDatabase()).projects.setSteps(project.id, dataset.id, next);

  const { mutate } = useDataMutation({
    mutationFn: ({
      next,
    }: {
      next: Step[];
      previous: Step[];
      title: StepsTitle;
    }) => save(next),
    invalidates: [projectsKey],
    result: (_, { title, previous }) => ({
      title: t(`steps.${title}`),
      description: dataset.name,
      undo: () => save(previous),
    }),
    scope: `steps-${project.id}`,
  });
  return {
    steps,
    setSteps: (next: Step[], title: StepsTitle) =>
      mutate({ next, previous: steps, title }),
  };
};

/** What the toast says of a change. */
type StepsTitle =
  | "filterAdded"
  | "filterChanged"
  | "filterRemoved"
  | "grouped"
  | "ungrouped"
  | "sorted"
  | "unsorted";
