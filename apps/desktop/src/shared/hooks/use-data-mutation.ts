import {
  type QueryKey,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { useErrorToast } from "#shared/hooks/use-error-toast";

/** What the toast says when the change is done. */
interface Result {
  title: string;
  description?: string;
  /** Reverts the change. Adds the undo button. */
  undo?: () => Promise<unknown>;
}

interface Options<Data, Variables> {
  mutationFn: (variables: Variables) => Promise<Data>;
  /** Queries to read again, because the change affects them. */
  invalidates: readonly QueryKey[];
  result: (data: Data, variables: Variables) => Result | null;
  /** Changes with the same scope wait for each other instead of overlapping. */
  scope?: string;
}

/**
 * Every creation, update and deletion goes through here: it refreshes the
 * screen and shows a toast, whether it works or fails.
 */
export const useDataMutation = <Data, Variables = void>({
  mutationFn,
  invalidates,
  result,
  scope,
}: Options<Data, Variables>) => {
  const { t } = useTranslation();
  const client = useQueryClient();

  const refresh = () =>
    Promise.all(
      invalidates.map((queryKey) => client.invalidateQueries({ queryKey })),
    );
  const showError = useErrorToast();

  return useMutation({
    mutationFn,
    scope: scope === undefined ? undefined : { id: scope },
    onSuccess: async (data, variables) => {
      const message = result(data, variables);
      // Continuous edits report success in the editor header.
      if (!message) {
        await refresh();
        return;
      }
      const { title, description, undo } = message;
      toast.success(title, {
        description,
        action: undo && {
          label: t("common.undo"),
          onClick: () => void undo().then(refresh).catch(showError),
        },
      });
      await refresh();
    },
    onError: showError,
  });
};
