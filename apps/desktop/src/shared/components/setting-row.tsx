import type { ReactNode } from "react";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldTitle,
} from "@mora/ui/components/field";

/** One setting: what it is on the left and its control on the right. */
export function SettingRow({
  label,
  hint,
  error,
  controlId,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | false;
  /** Id of the control the label belongs to. Its label gets `<id>-label`. */
  controlId?: string;
  children: ReactNode;
}) {
  return (
    <Field
      orientation="horizontal"
      data-invalid={!!error}
      className="min-h-16 items-center! gap-6 border-b py-3"
    >
      <FieldContent className="gap-0">
        {controlId ? (
          <FieldLabel id={`${controlId}-label`} htmlFor={controlId}>
            {label}
          </FieldLabel>
        ) : (
          <FieldTitle>{label}</FieldTitle>
        )}
        {error ? (
          <FieldError className="text-[0.8125rem]">{error}</FieldError>
        ) : (
          hint && (
            <FieldDescription className="text-[0.8125rem]">
              {hint}
            </FieldDescription>
          )
        )}
      </FieldContent>
      {children}
    </Field>
  );
}
