import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { NameField } from "#shared/components/name-field";
import { MAX_NAME } from "#utils/copy-name";
import { nameSchema } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@mora/ui/components/dialog";

const fieldsSchema = z.object({ name: nameSchema });

/** Asks for the name of something, to create it or to rename it. */
export function NameDialog({
  title,
  label,
  initialName = "",
  open,
  onSubmitName,
  onClose,
}: {
  title: string;
  label: string;
  initialName?: string;
  open: boolean;
  /** It is also called when the name is still the initial one. */
  onSubmitName: (name: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(fieldsSchema),
    defaultValues: { name: initialName },
  });
  const submit = handleSubmit(({ name }) => {
    onSubmitName(name);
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
          <DialogTitle className="text-lg leading-6">{title}</DialogTitle>
          <NameField
            label={label}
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
