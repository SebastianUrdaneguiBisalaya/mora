import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@mora/ui/components/dialog";
import { FieldError } from "@mora/ui/components/field";
import { Textarea } from "@mora/ui/components/textarea";

const pasteSchema = z.object({ text: z.string().trim().min(1) });

/** Receives a table copied from another program. */
export function PasteDialog({
  open,
  onClose,
  onPaste,
}: {
  open: boolean;
  onClose: () => void;
  onPaste: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="gap-4 rounded-2xl p-6 sm:max-w-140"
      >
        <div className="flex flex-col gap-1">
          <DialogTitle className="text-lg leading-6">
            {t("data.pasteTitle")}
          </DialogTitle>
          <DialogDescription>{t("data.pasteDescription")}</DialogDescription>
        </div>
        <PasteForm
          onSubmit={(text) => {
            onPaste(text);
            onClose();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Apart from the dialog, so it is empty each time it opens. */
function PasteForm({ onSubmit }: { onSubmit: (text: string) => void }) {
  const { t } = useTranslation();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(pasteSchema),
    defaultValues: { text: "" },
  });
  const invalid = !!formState.errors.text;
  return (
    <form
      noValidate
      onSubmit={(event) =>
        void handleSubmit(({ text }) => onSubmit(text))(event)
      }
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <Textarea
          aria-label={t("data.pasteLabel")}
          aria-invalid={invalid}
          spellCheck={false}
          // A fixed size: growing with thousands of rows is slow.
          className="field-sizing-fixed h-60 resize-none px-3 font-mono text-[0.8125rem] whitespace-pre md:text-[0.8125rem]"
          {...register("text")}
        />
        {invalid && <FieldError>{t("common.required")}</FieldError>}
      </div>
      <div className="flex justify-end gap-2">
        <DialogClose render={<Button variant="ghost" />}>
          {t("common.cancel")}
        </DialogClose>
        <Button type="submit" disabled={!formState.isDirty}>
          {t("data.addTable")}
        </Button>
      </div>
    </form>
  );
}
