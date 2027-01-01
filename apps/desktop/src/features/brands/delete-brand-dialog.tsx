import { useTranslation } from "react-i18next";

import type { Brand } from "@mora/core";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@mora/ui/components/alert-dialog";

/** Confirms before deleting a brand, explaining what happens to projects using it. */
export function DeleteBrandDialog({
  brand,
  projectCount,
  open,
  onConfirm,
  onClose,
}: {
  brand: Brand;
  projectCount: number;
  open: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent className="rounded-2xl p-6 data-[size=default]:sm:max-w-110">
        <AlertDialogTitle className="text-lg leading-6 wrap-anywhere">
          {t("brands.deleteTitle", { name: brand.name })}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {projectCount > 0
            ? t("brands.deleteUsed", { count: projectCount })
            : t("brands.deleteDescription")}
        </AlertDialogDescription>
        <AlertDialogFooter className="m-0 border-0 bg-transparent p-0 pt-2">
          <AlertDialogCancel variant="ghost">
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-background hover:bg-destructive/90"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {t("brands.deleteAction")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
