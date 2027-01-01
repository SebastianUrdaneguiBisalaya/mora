import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { describeError } from "#utils/describe-error";

/** Explains in a toast why something the user asked for failed. */
export const useErrorToast = () => {
  const { t } = useTranslation();
  return (error: unknown) =>
    toast.error(t("errors.title"), { description: describeError(error, t) });
};
