import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { useFormatter } from "#providers/preferences-provider";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import { agentPortSchema, type AgentSettings } from "@mora/core";
import { agentServer } from "@mora/ipc";
import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@mora/ui/components/dialog";
import { Field, FieldError, FieldLabel } from "@mora/ui/components/field";
import { Input } from "@mora/ui/components/input";

import { retryServer } from "./server-store";
import { useUpdateAgentSettings } from "./use-agents";

const fieldsSchema = z.object({
  port: z
    .string()
    .trim()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(agentPortSchema),
});

/** A port that another program has, and a free one to use in its place. */
interface Taken {
  port: number;
  suggestion: number | null;
}

/**
 * Says which port Mora will open before doing it, and lets the user choose
 * another. Accepting also lets agents connect.
 */
export function PortDialog({
  settings,
  onClose,
}: {
  settings: AgentSettings;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const id = useId();
  const showError = useErrorToast();
  const { mutate } = useUpdateAgentSettings();
  const [taken, setTaken] = useState<Taken | null>(null);
  const { register, handleSubmit, setValue, formState } = useForm({
    resolver: zodResolver(fieldsSchema),
    defaultValues: { port: String(settings.port) },
  });

  const submit = handleSubmit(async ({ port }) => {
    try {
      const { isFree, suggestion } = await agentServer.checkPort(port);
      if (!isFree) {
        setTaken({ port, suggestion });
        return;
      }
      // With the same port nothing changes, but it may be free only since now.
      if (settings.connect && port === settings.port) retryServer();
      else mutate({ connect: true, port });
      onClose();
    } catch (error) {
      showError(error);
    }
  });

  const write = (port: number) => number(port, { useGrouping: false });
  const isInvalid = !!formState.errors.port;
  const problem = isInvalid
    ? t("agents.portInvalid")
    : taken && t("agents.portTaken", { port: write(taken.port) });
  const suggestion = isInvalid ? null : taken?.suggestion;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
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
            {t(settings.connect ? "agents.changePort" : "agents.connectTitle")}
          </DialogTitle>
          <DialogDescription>
            {t(
              settings.connect
                ? "agents.changePortDescription"
                : "agents.connectDescription",
            )}
          </DialogDescription>
          <Field data-invalid={!!problem}>
            <FieldLabel htmlFor={id} className="text-[0.8125rem]">
              {t("agents.port")}
            </FieldLabel>
            <Input
              id={id}
              className="h-9 px-3"
              inputMode="numeric"
              maxLength={5}
              autoComplete="off"
              aria-invalid={!!problem}
              aria-describedby={problem ? `${id}-error` : undefined}
              {...register("port", { onChange: () => setTaken(null) })}
            />
            {problem && (
              <FieldError id={`${id}-error`} className="text-[0.8125rem]">
                {problem}
              </FieldError>
            )}
          </Field>
          {suggestion && (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => {
                setValue("port", String(suggestion));
                setTaken(null);
              }}
            >
              {t("agents.usePort", { port: write(suggestion) })}
            </Button>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <DialogClose render={<Button variant="ghost" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button type="submit" disabled={formState.isSubmitting}>
              {t(settings.connect ? "common.save" : "agents.connect")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
