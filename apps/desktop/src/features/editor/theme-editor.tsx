import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { type ChartTheme, withBackground } from "@mora/chart-themes";
import {
  defaultTheme,
  type ThemeReference,
  type ThemeTokens,
  themeTokensSchema,
} from "@mora/core";
import { Button } from "@mora/ui/components/button";

import { SwitchRow } from "./panel-parts";
import { NewThemeDialog } from "./theme-dialogs";
import {
  ColorSwatch,
  GridField,
  LineWidthField,
  SeriesColorsField,
  StyleField,
  TypefaceField,
} from "./theme-fields";
import { themeKey, useThemes } from "./themes";
import { useAutosave } from "./use-autosave";
import type { ThemeActions } from "./use-theme-actions";

const fieldsSchema = z.object({ tokens: themeTokensSchema });

/** Changes the values of the theme of the project, next to the canvas. */
export function ThemeEditor({
  reference,
  library,
  saved,
  draft,
  pieceCount,
  actions,
  onCreated,
}: {
  reference: ThemeReference;
  library: ChartTheme["library"];
  saved: ThemeTokens;
  /** The changes that are not saved yet, if there are any. */
  draft: ThemeTokens | undefined;
  pieceCount: number;
  actions: ThemeActions;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const { themes, isPending } = useThemes();
  const [isNaming, setIsNaming] = useState(false);
  const find = (wanted: ThemeReference) =>
    themes.find((theme) => themeKey(theme.reference) === themeKey(wanted));
  const own = find(reference);
  // A deleted theme is drawn as the default one.
  const name = (own ?? (isPending ? undefined : find(defaultTheme)))?.name;

  const form = useForm({
    resolver: zodResolver(fieldsSchema),
    defaultValues: { tokens: draft ?? saved },
  });
  useAutosave(form, ({ tokens }) => actions.edit(reference, tokens));
  const tokens = useWatch({ control: form.control, name: "tokens" });
  const change = (next: Partial<ThemeTokens>) =>
    form.setValue("tokens", { ...tokens, ...next });

  return (
    <aside
      aria-label={t("editor.properties")}
      className="flex w-76 shrink-0 flex-col gap-6 overflow-y-auto border-l bg-background p-4"
    >
      <div>
        <h2 className="min-h-5 truncate font-heading text-[15px] leading-5 font-medium">
          {name}
        </h2>
        <p className="text-[13px] leading-5 text-muted-foreground">
          {t("editor.themePanel.appliedTo", { count: pieceCount })}
        </p>
      </div>
      <SeriesColorsField
        value={tokens.seriesColors}
        onValueChange={(seriesColors) => change({ seriesColors })}
      />
      <StyleField label={t("editor.themePanel.background")}>
        <div className="flex">
          <ColorSwatch
            label={t("editor.themePanel.background")}
            value={tokens.background}
            onValueChange={(next) => change(withBackground(tokens, next))}
          />
        </div>
      </StyleField>
      <TypefaceField
        label={t("editor.themePanel.titles")}
        value={tokens.titleFont}
        onValueChange={(titleFont) => change({ titleFont })}
      />
      <TypefaceField
        label={t("editor.themePanel.texts")}
        value={tokens.textFont}
        onValueChange={(textFont) => change({ textFont })}
      />
      <GridField
        value={tokens.grid}
        onValueChange={(grid) => change({ grid })}
      />
      <LineWidthField
        value={tokens.lineWidth}
        onValueChange={(lineWidth) => change({ lineWidth })}
      />
      <SwitchRow
        label={t("editor.directLabels")}
        checked={tokens.directLabels}
        onCheckedChange={(directLabels) => change({ directLabels })}
      />
      <div className="mt-auto flex flex-col gap-2">
        {draft && own && reference.origin === "custom" && (
          <Button
            className="h-9"
            onClick={() => actions.save(reference.id, tokens)}
          >
            {t("editor.themePanel.save")}
          </Button>
        )}
        <Button
          variant="outline"
          className="h-9"
          onClick={() => setIsNaming(true)}
        >
          {t("editor.themePanel.saveAs")}
        </Button>
      </div>
      {isNaming && (
        <NewThemeDialog
          from={name ?? ""}
          onSubmitName={(next) => {
            actions.create(next, { library, tokens });
            onCreated();
          }}
          onClose={() => setIsNaming(false)}
        />
      )}
    </aside>
  );
}
