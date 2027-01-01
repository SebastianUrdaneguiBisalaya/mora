import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import { SettingsIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button, buttonVariants } from "@mora/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@mora/ui/components/tooltip";

import logo from "../assets/logo.svg";

const links = [
  { to: "/projects", label: "navigation.projects" },
  { to: "/brands", label: "navigation.brands" },
] as const;

/** Navigation between the main screens. */
export function TopBar({ avatar }: { avatar: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <header className="flex h-14 shrink-0 items-center gap-6 border-b px-10">
      <img src={logo} alt="Mora" className="size-6" draggable={false} />
      <nav aria-label={t("navigation.label")} className="flex flex-1 gap-1">
        {links.map(({ to, label }) => (
          <Link
            key={to}
            to={to}
            draggable={false}
            className={cn(
              buttonVariants({ variant: "ghost" }),
              "rounded-md px-3 text-muted-foreground aria-[current=page]:bg-muted aria-[current=page]:text-foreground",
            )}
          >
            {t(label)}
          </Link>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("navigation.settings")}
                onClick={() =>
                  void navigate({
                    to: ".",
                    search: (previous) => ({
                      ...previous,
                      settings: "profile",
                    }),
                  })
                }
              />
            }
          >
            <SettingsIcon />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {t("navigation.settings")}
          </TooltipContent>
        </Tooltip>
        {avatar}
      </div>
    </header>
  );
}
