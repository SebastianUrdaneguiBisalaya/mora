import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { NameField } from "#shared/components/name-field";
import { type Project, projectSchema } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@mora/ui/components/dialog";

import { MAX_NAME, useRenameProject } from "./use-project-mutations";

const renameSchema = projectSchema.pick({ name: true });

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
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(renameSchema),
    defaultValues: { name: project.name },
  });
  const submit = handleSubmit(({ name }) => {
    if (name !== project.name) rename.mutate({ id: project.id, name });
    onClose();
  });
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="rounded-2xl p-6 sm:max-w-110"
      >
        <form
          noValidate
          onSubmit={(event) => void submit(event)}
          className="flex flex-col gap-4"
        >
          <DialogTitle className="text-lg leading-6">
            {t("projects.renameTitle")}
          </DialogTitle>
          <NameField
            label={t("projects.name")}
            invalid={!!formState.errors.name}
            maxLength={MAX_NAME}
            {...register("name")}
          />
          <div className="flex justify-end gap-2 pt-2">
            <DialogClose render={<Button variant="ghost" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button type="submit">{t("common.save")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
