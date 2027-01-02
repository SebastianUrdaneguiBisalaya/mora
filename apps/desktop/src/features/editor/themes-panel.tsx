import { useQuery } from "@tanstack/react-query";
import {
  CopyIcon,
  EllipsisIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { usePreferences } from "#providers/preferences-provider";
import { ConfirmDialog } from "#shared/components/confirm-dialog";
import { NameDialog } from "#shared/components/name-dialog";
import { copyName } from "#utils/copy-name";
import type { ChartTheme } from "@mora/chart-themes";
import {
  type Brand,
  defaultTheme,
  type Id,
  type ThemeReference,
} from "@mora/core";
import { Button } from "@mora/ui/components/button";
import { Card } from "@mora/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@mora/ui/components/dropdown-menu";
import { Skeleton } from "@mora/ui/components/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@mora/ui/components/tabs";

import { themeOrigins } from "./editor-search";
import { NewThemeDialog } from "./theme-dialogs";
import { themePreviewQuery } from "./theme-preview";
import {
  themeKey,
  type ThemeOption,
  useThemeCounts,
  useThemes,
} from "./themes";
import type { ThemeActions } from "./use-theme-actions";

type Origin = ThemeReference["origin"];

/** The themes to choose from. Choosing one changes the whole project. */
export function ThemesPanel({
  origin,
  onOriginChange,
  current,
  brand,
  theme,
  actions,
}: {
  origin: Origin;
  onOriginChange: (origin: Origin) => void;
  current: ThemeReference;
  /** The one of the project, which changes the themes that are not the user's. */
  brand: Brand | undefined;
  /** How the project looks now, which is where a new theme starts. */
  theme: ChartTheme;
  actions: ThemeActions;
}) {
  const { t } = useTranslation();
  const { themes, isPending } = useThemes();
  const { data: counts = {} } = useThemeCounts();
  const [dialog, setDialog] = useState<
    | { kind: "create" }
    | { kind: "rename" | "delete"; id: Id; name: string }
    | null
  >(null);
  const closeDialog = () => setDialog(null);
  const find = (reference: ThemeReference) =>
    themes.find((item) => themeKey(item.reference) === themeKey(reference));
  // A deleted theme is drawn as the default one.
  const chosen = find(current) ?? (isPending ? undefined : find(defaultTheme));

  return (
    <aside
      aria-label={t("editor.themePanel.title")}
      className="w-76 shrink-0 overflow-y-auto border-r bg-background p-4"
    >
      <Tabs
        value={origin}
        onValueChange={(next) => {
          const wanted = themeOrigins.find((name) => name === next);
          if (wanted) onOriginChange(wanted);
        }}
        className="gap-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-[15px] leading-5 font-medium">
            {t("editor.themePanel.title")}
          </h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog({ kind: "create" })}
          >
            <PlusIcon />
            {t("editor.themePanel.create")}
          </Button>
        </div>
        <TabsList className="h-9! w-full">
          {themeOrigins.map((name) => (
            <TabsTrigger key={name} value={name} className="text-[13px]">
              {t(`editor.themePanel.origins.${name}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {themeOrigins.map((name) => (
          <TabsContent key={name} value={name} className="flex flex-col gap-6">
            {brand && name !== "custom" && (
              <p className="text-[13px] leading-5 wrap-anywhere text-muted-foreground">
                {t("editor.themePanel.fromBrand", { name: brand.name })}
              </p>
            )}
            <div className="grid grid-cols-2 gap-x-3 gap-y-4 empty:hidden">
              {themes
                .filter(({ reference }) => reference.origin === name)
                .map((item) => (
                  <ThemeCard
                    key={themeKey(item.reference)}
                    theme={item}
                    isChosen={item === chosen}
                    onChoose={() => actions.choose(item.reference)}
                    onRename={(id) =>
                      setDialog({ kind: "rename", id, name: item.name })
                    }
                    onDuplicate={() =>
                      actions.duplicate(
                        copyName(item.name, (text) =>
                          t("editor.themePanel.copyName", { name: text }),
                        ),
                        item,
                      )
                    }
                    onDelete={(id) =>
                      setDialog({ kind: "delete", id, name: item.name })
                    }
                  />
                ))}
            </div>
            {name === "custom" && (
              <p className="text-[13px] leading-5 text-muted-foreground">
                {t("editor.themePanel.hint")}
              </p>
            )}
          </TabsContent>
        ))}
      </Tabs>
      {dialog?.kind === "create" && (
        <NewThemeDialog
          from={chosen?.name ?? ""}
          onSubmitName={(name) => {
            actions.create(name, theme);
            onOriginChange("custom");
          }}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === "rename" && (
        <NameDialog
          title={t("editor.themePanel.renameTitle")}
          label={t("editor.themePanel.name")}
          initialName={dialog.name}
          open
          onSubmitName={(name) => {
            if (name !== dialog.name) actions.rename(dialog.id, name);
          }}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === "delete" && (
        <ConfirmDialog
          title={t("editor.themePanel.deleteTitle", { name: dialog.name })}
          description={
            counts[dialog.id]
              ? t("editor.themePanel.deleteUsed", { count: counts[dialog.id] })
              : t("editor.themePanel.deleteDescription")
          }
          action={t("editor.themePanel.deleteAction")}
          open
          onConfirm={() => actions.remove(dialog.id)}
          onClose={closeDialog}
        />
      )}
    </aside>
  );
}

/** A theme, with a chart drawn with it. Only the user's have a menu. */
function ThemeCard({
  theme,
  isChosen,
  onChoose,
  onRename,
  onDuplicate,
  onDelete,
}: {
  theme: ThemeOption;
  isChosen: boolean;
  onChoose: () => void;
  onRename: (id: Id) => void;
  onDuplicate: () => void;
  onDelete: (id: Id) => void;
}) {
  const { t } = useTranslation();
  const { reference, name, tokens } = theme;
  const { language, numberFormat, timeFormat } = usePreferences();
  const { data: url, isPending } = useQuery(
    themePreviewQuery(theme, { language, numberFormat, timeFormat }, t),
  );
  return (
    <Card className="relative min-w-0 overflow-visible rounded-none bg-transparent py-0 ring-0">
      <Button
        variant="ghost"
        aria-pressed={isChosen}
        onClick={onChoose}
        className="group/theme h-auto w-full min-w-0 flex-col items-stretch gap-2 rounded-xl p-0 text-left text-[13px] leading-5 hover:bg-transparent dark:hover:bg-transparent"
      >
        <span
          className="block h-23 overflow-hidden rounded-xl border px-3 py-2 group-hover/theme:border-muted-foreground group-aria-pressed/theme:border-brand group-aria-pressed/theme:ring-1 group-aria-pressed/theme:ring-brand"
          // The color is of the chart and not of the interface.
          style={{ backgroundColor: tokens.background }}
        >
          {url && (
            <img
              src={url}
              alt=""
              draggable={false}
              className="size-full object-contain"
            />
          )}
          {isPending && <Skeleton className="size-full opacity-20" />}
        </span>
        <span
          className={
            reference.origin === "custom" ? "truncate pr-8" : "truncate"
          }
        >
          {name}
        </span>
      </Button>
      {reference.origin === "custom" && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("editor.themePanel.actions", { name })}
                className="absolute right-0 -bottom-1"
              />
            }
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-44 *:h-8 *:gap-2 *:px-2"
          >
            <DropdownMenuItem onClick={() => onRename(reference.id)}>
              <PencilIcon />
              {t("editor.themePanel.rename")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onDuplicate}>
              <CopyIcon />
              {t("editor.themePanel.duplicate")}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onDelete(reference.id)}
            >
              <Trash2Icon />
              {t("editor.themePanel.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </Card>
  );
}
