import { useNavigate, useSearch } from "@tanstack/react-router";
import { formatHotkey } from "@usehotkeys/core";
import { useShortcuts } from "@usehotkeys/react";
import { XIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { shortcutGroups, shortcutLabel } from "#lib/hotkeys";
import { useShortcut } from "#shared/hooks/use-shortcut";
import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@mora/ui/components/dialog";
import { Kbd, KbdGroup } from "@mora/ui/components/kbd";

/** Every shortcut of the app, and the ones that work on any screen. */
export function ShortcutsDialog() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { shortcuts: isOpen } = useSearch({ from: "__root__" });
  const shortcuts = useShortcuts();

  const show = (next: true | undefined) =>
    void navigate({
      to: ".",
      search: (previous) => ({ ...previous, shortcuts: next }),
      replace: true,
    });
  useShortcut("openShortcuts", () => show(true));
  useShortcut(
    "openSettings",
    () =>
      void navigate({
        to: ".",
        search: (previous) => ({ ...previous, settings: "profile" }),
      }),
  );
  useShortcut("goToProjects", () => void navigate({ to: "/projects" }));
  useShortcut("goToBrands", () => void navigate({ to: "/brands" }));

  return (
    <Dialog
      open={isOpen === true}
      onOpenChange={(open) => !open && show(undefined)}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[calc(100%-2rem)] flex-col gap-4 rounded-2xl p-6 sm:max-w-130"
      >
        <DialogTitle className="text-lg leading-6">
          {t("shortcuts.title")}
        </DialogTitle>
        <div className="-mr-6 flex min-h-0 flex-col gap-6 overflow-y-auto pr-6">
          {shortcutGroups.map((group) => (
            <section key={group} className="flex flex-col gap-1">
              <h3 className="font-heading text-[15px] leading-5 font-medium">
                {t(`shortcuts.groups.${group}`)}
              </h3>
              <dl>
                {shortcuts
                  .filter((shortcut) => shortcut.group === group)
                  .map(({ action, keys }) => {
                    const label = shortcutLabel(action);
                    return (
                      label && (
                        <div
                          key={action}
                          className="flex min-h-10 items-center justify-between gap-6 border-b py-2 last:border-b-0"
                        >
                          <dt>{t(label)}</dt>
                          <dd>
                            <KbdGroup>
                              {keys.map((key) => (
                                <Kbd key={key}>{formatHotkey(key)}</Kbd>
                              ))}
                            </KbdGroup>
                          </dd>
                        </div>
                      )
                    );
                  })}
              </dl>
            </section>
          ))}
        </div>
        <DialogClose
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("shortcuts.close")}
              className="absolute top-5 right-3"
            />
          }
        >
          <XIcon />
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
