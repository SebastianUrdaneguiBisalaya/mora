import { useId } from "react";
import { useTranslation } from "react-i18next";

import { Field, FieldError, FieldLabel } from "@mora/ui/components/field";
import { Input } from "@mora/ui/components/input";

/** A required name, with its label above and its error below. */
export function NameField({
  label,
  invalid,
  ...props
}: React.ComponentProps<"input"> & { label: string; invalid: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id} className="text-[0.8125rem]">
        {label}
      </FieldLabel>
      <Input
        id={id}
        className="h-9 px-3"
        maxLength={120}
        autoComplete="off"
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        {...props}
      />
      {invalid && (
        <FieldError id={`${id}-error`} className="text-[0.8125rem]">
          {t("common.required")}
        </FieldError>
      )}
    </Field>
  );
}
