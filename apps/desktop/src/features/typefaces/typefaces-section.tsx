import { FileUpIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "#shared/components/confirm-dialog";
import { SettingRow } from "#shared/components/setting-row";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import { DEFAULT_TYPEFACE, fontFamily, TYPEFACES } from "@mora/chart-themes";
import { Button } from "@mora/ui/components/button";

import {
  countUses,
  useAddTypefaces,
  useDeleteTypeface,
  useLoadedTypefaces,
  useTypefaces,
} from "./use-typefaces";

/** The typefaces that themes and brands can use, and how to add more. */
export function TypefacesSection() {
  const { t } = useTranslation();
  const typefaces = useTypefaces() ?? [];
  useLoadedTypefaces(typefaces.map(({ family }) => family));
  const adding = useAddTypefaces();
  const showError = useErrorToast();
  const { mutate: remove } = useDeleteTypeface();
  const [used, setUsed] = useState<{ family: string; count: number } | null>(
    null,
  );

  const askToRemove = async (family: string) => {
    const count = await countUses(family);
    if (count > 0) setUsed({ family, count });
    else remove(family);
  };

  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <Button
          disabled={adding.isPending}
          onClick={() => void adding.choose().catch(showError)}
        >
          <FileUpIcon />
          {t("typefaces.add")}
        </Button>
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("typefaces.addHint")}
        </p>
      </div>
      {typefaces.length > 0 && (
        <section className="flex flex-col">
          <h3 className="font-heading text-[15px] leading-5 font-medium">
            {t("typefaces.own")}
          </h3>
          {typefaces.map(({ family, weights }) => (
            <SettingRow
              key={family}
              label={family}
              hint={t("typefaces.weights", {
                count: weights.length,
                weights: weights.join(", "),
              })}
            >
              <Sample family={family} />
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("typefaces.deleteNamed", { name: family })}
                onClick={() => void askToRemove(family).catch(showError)}
              >
                <Trash2Icon />
              </Button>
            </SettingRow>
          ))}
        </section>
      )}
      <section className="flex flex-col">
        <h3 className="font-heading text-[15px] leading-5 font-medium">
          {t("typefaces.included")}
        </h3>
        {Object.keys(TYPEFACES).map((family) => (
          <SettingRow key={family} label={family}>
            <Sample family={family} />
          </SettingRow>
        ))}
      </section>
      {used && (
        <ConfirmDialog
          title={t("typefaces.deleteTitle", { name: used.family })}
          description={t("typefaces.deleteDescription", {
            count: used.count,
            name: DEFAULT_TYPEFACE,
          })}
          action={t("typefaces.delete")}
          open
          onConfirm={() => remove(used.family)}
          onClose={() => setUsed(null)}
        />
      )}
    </>
  );
}

/** A few letters and numbers, in regular and in the weight of the titles. */
function Sample({ family }: { family: string }) {
  const { t } = useTranslation();
  return (
    <span
      aria-hidden="true"
      className="max-w-72 truncate text-[15px] leading-6"
      style={{ fontFamily: fontFamily(family) }}
    >
      <span className="font-semibold">{t("typefaces.sampleTitle")}</span>
      {` ${t("typefaces.sampleText")}`}
    </span>
  );
}
