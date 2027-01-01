import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { chartContentSchema } from "@mora/core";
import { Field, FieldLabel } from "@mora/ui/components/field";
import { Input } from "@mora/ui/components/input";
import { Separator } from "@mora/ui/components/separator";
import { Textarea } from "@mora/ui/components/textarea";

import { Section, SwitchRow, type TabProps } from "./panel-parts";
import { useAutosave } from "./use-autosave";

const textsSchema = chartContentSchema.pick({
  title: true,
  subtitle: true,
  source: true,
  showLogo: true,
});

/** What is written around the chart. */
export function TextTab({
  content: { title, subtitle, source, showLogo },
  onEdit,
}: TabProps) {
  const { t } = useTranslation();
  const form = useForm({
    resolver: zodResolver(textsSchema),
    defaultValues: { title, subtitle, source, showLogo },
  });
  useAutosave(form, onEdit);
  const { register, control } = form;
  return (
    <div className="flex flex-col gap-6">
      <Section title={t("editor.tabs.text")}>
        {(["title", "subtitle"] as const).map((name) => (
          <Field key={name}>
            <FieldLabel htmlFor={`piece-${name}`} className="text-[13px]">
              {t(`editor.${name}`)}
            </FieldLabel>
            <Textarea
              id={`piece-${name}`}
              rows={2}
              className="min-h-14 resize-none"
              {...register(name)}
            />
          </Field>
        ))}
        <Field>
          <FieldLabel htmlFor="piece-source" className="text-[13px]">
            {t("editor.source")}
          </FieldLabel>
          <Input id="piece-source" className="h-9" {...register("source")} />
        </Field>
      </Section>
      <Separator />
      <Controller
        control={control}
        name="showLogo"
        render={({ field: { value, onChange } }) => (
          <SwitchRow
            label={t("editor.showLogo")}
            checked={value}
            onCheckedChange={onChange}
          />
        )}
      />
    </div>
  );
}
