import { useNavigate } from "@tanstack/react-router";
import { CircleQuestionMarkIcon, SettingsIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@mora/ui/components/button";

import { Hint } from "./hint";

/** What the header of every screen has at its end. */
export function HeaderControls({ avatar }: { avatar: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className="flex shrink-0 items-center gap-2">
      <Hint label={t("shortcuts.title")} action="openShortcuts">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("shortcuts.title")}
          onClick={() =>
            void navigate({
              to: ".",
              search: (previous) => ({ ...previous, shortcuts: true }),
            })
          }
        >
          <CircleQuestionMarkIcon />
        </Button>
      </Hint>
      <Hint label={t("navigation.settings")} action="openSettings">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("navigation.settings")}
          onClick={() =>
            void navigate({
              to: ".",
              search: (previous) => ({ ...previous, settings: "profile" }),
            })
          }
        >
          <SettingsIcon />
        </Button>
      </Hint>
      {avatar}
    </div>
  );
}
