import { useTranslation } from "react-i18next";

import type { Project } from "@mora/core";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@mora/ui/components/alert-dialog";

import { useDeleteProject } from "./use-project-mutations";

/** Confirms before deleting a project. */
export function DeleteDialog({
  project,
  open,
  onClose,
}: {
  project: Project;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const remove = useDeleteProject();
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent className="rounded-2xl p-6 data-[size=default]:sm:max-w-110">
        <AlertDialogTitle className="text-lg leading-6 wrap-anywhere">
          {t("projects.deleteTitle", { name: project.name })}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {t("projects.deleteDescription")}
        </AlertDialogDescription>
        <AlertDialogFooter className="m-0 border-0 bg-transparent p-0 pt-2">
          <AlertDialogCancel variant="ghost">
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-background hover:bg-destructive/90"
            onClick={() => {
              remove.mutate(project);
              onClose();
            }}
          >
            {t("projects.deleteAction")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
