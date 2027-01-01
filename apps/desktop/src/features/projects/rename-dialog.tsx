import { useTranslation } from "react-i18next";

import { NameDialog } from "#shared/components/name-dialog";
import type { Project } from "@mora/core";

import { useRenameProject } from "./use-project-mutations";

/** Asks for the new name of a project. */
export function RenameDialog({
  project,
  open,
  onClose,
}: {
  project: Project;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const rename = useRenameProject();
  return (
    <NameDialog
      title={t("projects.renameTitle")}
      label={t("projects.name")}
      initialName={project.name}
      open={open}
      onSubmitName={(name) => {
        if (name !== project.name) rename.mutate({ id: project.id, name });
      }}
      onClose={onClose}
    />
  );
}
