import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { type ExternalToast, toast } from "sonner";

import { ProgressSquares } from "#shared/components/progress-squares";

/** Takes the place of the progress, so what it had must be removed. */
const end = {
  icon: undefined,
  action: undefined,
  dismissible: true,
  duration: undefined,
};

/**
 * The toast of a file that is read or written, with its real progress. Whoever
 * shows one must `finish` or dismiss it.
 */
export const useProgressToast = () => {
  const { t } = useTranslation();
  return {
    show: (
      id: string,
      {
        title,
        description,
        done,
        icon: Icon,
        onCancel,
      }: {
        title: string;
        description: ReactNode;
        /** From 0 to 1. */
        done: number;
        icon: LucideIcon;
        onCancel: () => void;
      },
    ) =>
      toast(title, {
        id,
        duration: Number.POSITIVE_INFINITY,
        dismissible: false,
        icon: <Icon className="size-4" />,
        description: (
          <>
            {description}
            <div className="pt-3 text-foreground">
              <ProgressSquares done={done} label={title} />
            </div>
          </>
        ),
        action: {
          label: t("common.cancel"),
          onClick: (event) => {
            // The toast stays until the work really stops.
            event.preventDefault();
            onCancel();
          },
        },
      }),

    finish: (
      id: string,
      kind: "success" | "info" | "warning" | "error",
      title: string,
      options: Pick<ExternalToast, "description" | "action" | "duration">,
    ) => toast[kind](title, { ...end, ...options, id }),

    dismiss: (id: string) => toast.dismiss(id),
  };
};
