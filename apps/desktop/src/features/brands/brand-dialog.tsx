import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { NameField } from "#shared/components/name-field";
import { brandSchema, nameSchema } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@mora/ui/components/dialog";

const brandNameSchema = brandSchema.pick({ name: true });
const MAX_NAME = nameSchema.maxLength ?? 120;

/** Asks for a brand's name when creating or renaming it. */
export function BrandDialog({
  title,
  initialName = "",
  open,
  onSubmitName,
  onClose,
}: {
  title: string;
  initialName?: string;
  open: boolean;
  onSubmitName: (name: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(brandNameSchema),
    defaultValues: { name: initialName },
  });
  const submit = handleSubmit(({ name }) => {
    if (name !== initialName) onSubmitName(name);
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
            label={t("brands.name")}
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
