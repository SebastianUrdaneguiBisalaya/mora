import { useId } from "react";
import { useTranslation } from "react-i18next";

import type { Brand } from "@mora/core";
import { Field, FieldLabel } from "@mora/ui/components/field";
import { Input } from "@mora/ui/components/input";
import { Switch } from "@mora/ui/components/switch";

/** Source text and export/default toggles for a brand. */
export function BrandSettingsCard({
  brand,
  savedSourceText,
  onSourceDraftChange,
  onCommit,
}: {
  brand: Brand;
  savedSourceText: string;
  onSourceDraftChange: (sourceText: string) => void;
  onCommit: (
    changes: Partial<
      Pick<Brand, "sourceText" | "showLogoOnExport" | "useInNewProjects">
    >,
  ) => void;
}) {
  const { t } = useTranslation();
  const sourceId = useId();
  const showLogoId = useId();
  const defaultId = useId();

  const commitSource = () => {
    const trimmed = brand.sourceText.trim();
    if (trimmed !== savedSourceText) {
      onSourceDraftChange(trimmed);
      onCommit({ sourceText: trimmed });
    }
  };

  return (
    <section className="flex flex-col justify-center gap-4 rounded-xl border p-6 @[720px]:col-span-5">
      <Field className="gap-1.5">
        <FieldLabel htmlFor={sourceId} className="text-[0.8125rem]">
          {t("brands.sourceText")}
        </FieldLabel>
        <Input
          id={sourceId}
          value={brand.sourceText}
          placeholder={t("brands.sourcePlaceholder")}
          autoComplete="off"
          className="h-9 px-3 text-sm"
          onChange={({ currentTarget }) =>
            onSourceDraftChange(currentTarget.value)
          }
          onBlur={commitSource}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.currentTarget.blur();
            }
          }}
        />
      </Field>
      <div className="flex flex-col gap-1">
        <div className="flex h-8 items-center justify-between gap-3">
          <label htmlFor={showLogoId} className="text-sm leading-5">
            {t("brands.showLogoOnExport")}
          </label>
          <Switch
            id={showLogoId}
            checked={brand.showLogoOnExport}
            onCheckedChange={(showLogoOnExport) =>
              onCommit({ showLogoOnExport })
            }
          />
        </div>
        <div className="flex h-8 items-center justify-between gap-3">
          <label htmlFor={defaultId} className="text-sm leading-5">
            {t("brands.useInNewProjects")}
          </label>
          <Switch
            id={defaultId}
            checked={brand.useInNewProjects}
            onCheckedChange={(useInNewProjects) =>
              onCommit({ useInNewProjects })
            }
          />
        </div>
      </div>
    </section>
  );
}
