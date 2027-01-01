import { zodResolver } from "@hookform/resolvers/zod";
import { cn } from "cn";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";

import {
  AppearanceField,
  LanguageField,
  NumberFormatField,
  TimeFormatField,
  TimeZoneField,
} from "#features/preferences";
import { PhotoField, profileQuery } from "#features/profile";
import { getDatabase } from "#lib/database";
import { Appearance } from "#providers/appearance";
import { PreferencesProvider } from "#providers/preferences-provider";
import logo from "#shared/assets/logo.svg";
import { NameField } from "#shared/components/name-field";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import type { Preferences } from "@mora/i18n";
import { Button } from "@mora/ui/components/button";

import {
  onboardingSchema,
  type OnboardingValues,
  steps,
} from "./onboarding-form";
import { Sample } from "./sample";

/** First run of the app. Every choice is applied at once to the onboarding itself. */
export function OnboardingScreen({ detected }: { detected: Preferences }) {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const { control, register, trigger, handleSubmit, formState } =
    useForm<OnboardingValues>({
      resolver: zodResolver(onboardingSchema),
      defaultValues: { ...detected, firstName: "", lastName: "", photo: null },
      // Fields of other steps are not on screen, but their values remain.
      shouldUnregister: false,
    });
  const values = { ...detected, ...useWatch({ control }) };
  const { language, firstName = "", lastName = "" } = values;

  const save = useDataMutation({
    mutationFn: async ({ photo, ...profile }: OnboardingValues) =>
      (await getDatabase()).profile.save(
        { ...profile, photoId: null },
        photo ?? undefined,
      ),
    invalidates: [profileQuery.queryKey],
    result: () => ({ title: t("onboarding.saved") }),
  });

  // Screen readers announce the new step, and the keyboard continues from it.
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current !== step) title.current?.focus();
    shown.current = step;
  }, [step]);

  const current = steps[step] ?? steps[0];
  const isLast = step === steps.length - 1;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isLast) {
      await handleSubmit((form) => save.mutate(form))();
    } else if (await trigger(current.fields, { shouldFocus: true })) {
      setStep(step + 1);
    }
  };

  return (
    <PreferencesProvider preferences={values}>
      <Appearance value={values.appearance} />
      <main className="flex min-h-0 flex-1">
        <form
          noValidate
          onSubmit={(event) => void submit(event)}
          className="flex w-140 shrink-0 flex-col justify-between gap-6 overflow-y-auto px-18 py-10"
        >
          <div className="flex items-center gap-3">
            <img src={logo} alt="" className="size-7" draggable={false} />
            <span className="font-heading text-[1.0625rem] font-medium">
              Mora
            </span>
          </div>

          <div className="flex min-h-120 flex-col gap-8">
            <div className="flex flex-col gap-2">
              <h1
                ref={title}
                tabIndex={-1}
                className="font-heading text-[1.75rem] leading-9 font-medium text-balance outline-none"
              >
                {t(current.title)}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t(current.description)}
              </p>
            </div>

            {step === 0 && (
              <>
                <Controller
                  control={control}
                  name="language"
                  render={({ field }) => (
                    <LanguageField
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="appearance"
                  render={({ field }) => (
                    <AppearanceField
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                />
              </>
            )}

            {step === 1 && (
              <>
                <Controller
                  control={control}
                  name="photo"
                  render={({ field }) => (
                    <PhotoField
                      value={field.value}
                      onValueChange={field.onChange}
                      firstName={firstName}
                      lastName={lastName}
                    />
                  )}
                />
                <NameField
                  label={t("profile.firstName")}
                  invalid={!!formState.errors.firstName}
                  {...register("firstName")}
                />
                <NameField
                  label={t("profile.lastName")}
                  invalid={!!formState.errors.lastName}
                  {...register("lastName")}
                />
              </>
            )}

            {step === 2 && (
              <>
                <Controller
                  control={control}
                  name="numberFormat"
                  render={({ field }) => (
                    <NumberFormatField
                      language={language}
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="timeZone"
                  render={({ field }) => (
                    <TimeZoneField
                      language={language}
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="timeFormat"
                  render={({ field }) => (
                    <TimeFormatField
                      language={language}
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                />
              </>
            )}
          </div>

          <div className="flex h-9 shrink-0 items-center justify-between">
            <span className="flex gap-1">
              <span className="sr-only">
                {t("onboarding.step", {
                  current: step + 1,
                  total: steps.length,
                })}
              </span>
              {steps.map((item, index) => (
                <span
                  key={item.title}
                  className={cn(
                    "size-2 rounded-xs transition-colors",
                    index <= step ? "bg-brand" : "bg-square",
                  )}
                />
              ))}
            </span>
            <div className="flex gap-2">
              {step > 0 && (
                <Button
                  variant="ghost"
                  size="lg"
                  className="px-4"
                  onClick={() => setStep(step - 1)}
                >
                  {t("onboarding.back")}
                </Button>
              )}
              <Button
                type="submit"
                size="lg"
                className="px-4"
                disabled={save.isPending}
              >
                {t(isLast ? "onboarding.finish" : "onboarding.next")}
              </Button>
            </div>
          </div>
        </form>

        <Sample step={step} />
      </main>
    </PreferencesProvider>
  );
}
