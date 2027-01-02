import { zodResolver } from "@hookform/resolvers/zod";
import { useId } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { OptionSelect } from "#features/data";
import { NameField } from "#shared/components/name-field";
import { mapSchema } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@mora/ui/components/dialog";
import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@mora/ui/components/field";
import { Input } from "@mora/ui/components/input";

import { type MapFile, useImportMap } from "./use-maps";

const fieldsSchema = mapSchema
  .pick({ name: true, credit: true })
  .extend({ property: z.string().min(1) });

/** Asks what names the places of a file, and who drew it. */
export function ImportDialog({
  file,
  onClose,
}: {
  file: MapFile;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { mutate } = useImportMap();
  const { areas, properties, fileName } = file;
  const { register, control, handleSubmit, formState } = useForm({
    resolver: zodResolver(fieldsSchema),
    defaultValues: {
      name: fileName.replace(/\.[^.]+$/, "").slice(0, 120),
      credit: "",
      property: properties[0].name,
    },
  });
  const chosen = useWatch({ control, name: "property" });
  const property = properties.find(({ name }) => name === chosen);
  const submit = handleSubmit((fields) => {
    mutate({ file, ...fields });
    onClose();
  });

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
            {t("maps.import")}
          </DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {`${fileName} · ${t("maps.places", { count: areas.length })}`}
          </DialogDescription>
          <NameField
            label={t("maps.name")}
            invalid={!!formState.errors.name}
            {...register("name")}
          />
          <Field>
            <FieldTitle className="text-[0.8125rem]">
              {t("maps.property")}
            </FieldTitle>
            <Controller
              control={control}
              name="property"
              render={({ field }) => (
                <OptionSelect
                  label={t("maps.property")}
                  value={field.value}
                  options={properties.map(({ name }) => ({
                    value: name,
                    label: name,
                  }))}
                  onValueChange={field.onChange}
                  className="w-full"
                />
              )}
            />
            {property && (
              <FieldDescription className="text-[0.8125rem] wrap-anywhere">
                {t("maps.samples", { samples: property.samples.join(", ") })}
                {property.distinct < areas.length &&
                  ` ${t("maps.repeated", { count: areas.length - property.distinct })}`}
              </FieldDescription>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor={id} className="text-[0.8125rem]">
              {t("maps.credit")}
            </FieldLabel>
            <Input
              id={id}
              className="h-9 px-3"
              maxLength={300}
              autoComplete="off"
              {...register("credit")}
            />
            <FieldDescription className="text-[0.8125rem]">
              {t("maps.creditHint")}
            </FieldDescription>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <DialogClose render={<Button variant="ghost" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button type="submit">{t("maps.add")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
