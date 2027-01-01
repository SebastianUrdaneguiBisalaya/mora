import { cn } from "cn";
import { type ReactNode, useId } from "react";

import { Field, FieldLabel, FieldTitle } from "@mora/ui/components/field";
import { RadioGroup, RadioGroupItem } from "@mora/ui/components/radio-group";

/** One of the options of a `ChoiceGroup`. */
export interface Choice<Value extends string> {
  value: Value;
  label: string;
  /** Quiet text on the right. */
  hint?: string;
  /** Picture of the option. The label goes below it. */
  preview?: ReactNode;
}

const columnClasses = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3" };

/** Options always in sight, for when there are few and seeing them helps to choose. */
export function ChoiceGroup<Value extends string>({
  label,
  value,
  onValueChange,
  choices,
  columns = 1,
  size = "default",
  labelHidden = false,
}: {
  label: string;
  value: Value;
  onValueChange: (value: Value) => void;
  choices: readonly Choice<Value>[];
  columns?: keyof typeof columnClasses;
  /** Size of the pictures. */
  size?: "default" | "lg";
  /** For when a heading already says it. Screen readers still get the label. */
  labelHidden?: boolean;
}) {
  const id = useId();
  return (
    <Field>
      <FieldTitle
        id={id}
        className={labelHidden ? "sr-only" : "text-[0.8125rem]"}
      >
        {label}
      </FieldTitle>
      <RadioGroup
        aria-labelledby={id}
        value={value}
        onValueChange={(next) => {
          const choice = choices.find((item) => item.value === next);
          if (choice) onValueChange(choice.value);
        }}
        className={cn(columnClasses[columns], size === "lg" && "gap-4")}
      >
        {choices.map((choice) =>
          choice.preview ? (
            <FieldLabel
              key={choice.value}
              className="group/choice relative w-full flex-col items-start gap-2 text-[0.8125rem] has-data-checked:bg-transparent dark:has-data-checked:bg-transparent"
            >
              <span
                className={cn(
                  size === "lg" ? "h-30" : "h-22",
                  "relative block w-full overflow-hidden rounded-lg border group-has-data-checked/choice:border-brand group-has-data-checked/choice:ring-1 group-has-data-checked/choice:ring-brand group-has-[:focus-visible]/choice:ring-3 group-has-[:focus-visible]/choice:ring-ring/50",
                )}
              >
                {choice.preview}
              </span>
              {choice.label}
              <RadioGroupItem
                value={choice.value}
                className="pointer-events-none absolute opacity-0"
              />
            </FieldLabel>
          ) : (
            <FieldLabel
              key={choice.value}
              className={cn(
                "transition-colors has-data-checked:border-foreground has-data-checked:bg-muted",
                "dark:has-data-checked:border-foreground dark:has-data-checked:bg-muted",
              )}
            >
              <Field orientation="horizontal" className="h-10.5 px-4! py-0!">
                <FieldTitle>{choice.label}</FieldTitle>
                <span className="text-[0.8125rem] font-normal text-muted-foreground">
                  {choice.hint}
                </span>
                <RadioGroupItem
                  value={choice.value}
                  className="pointer-events-none absolute opacity-0"
                />
              </Field>
            </FieldLabel>
          ),
        )}
      </RadioGroup>
    </Field>
  );
}
