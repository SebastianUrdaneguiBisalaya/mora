import { useNavigate, useSearch } from "@tanstack/react-router";
import { cn } from "cn";
import {
  HardDriveIcon,
  LanguagesIcon,
  MapIcon,
  PlugIcon,
  RefreshCwIcon,
  SunMoonIcon,
  TypeIcon,
  UserIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { AgentsSection } from "#features/agents";
import { MapsSection } from "#features/maps";
import { useProfile } from "#features/profile";
import { TypefacesSection } from "#features/typefaces";
import { VersionsSection } from "#features/updates";
import { Button } from "@mora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@mora/ui/components/dialog";
import { ScrollArea } from "@mora/ui/components/scroll-area";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@mora/ui/components/tabs";

import { AppearanceSection } from "./appearance-section";
import { DataSection } from "./data-section";
import { ProfileSection } from "./profile-section";
import { RegionSection } from "./region-section";
import { sectionSchema } from "./settings-search";

const sections = {
  profile: { icon: UserIcon, hint: null, Content: ProfileSection },
  region: { icon: LanguagesIcon, hint: null, Content: RegionSection },
  appearance: {
    icon: SunMoonIcon,
    hint: "settings.appearanceHint",
    Content: AppearanceSection,
  },
  typefaces: {
    icon: TypeIcon,
    hint: "settings.typefacesHint",
    Content: TypefacesSection,
  },
  maps: { icon: MapIcon, hint: "settings.mapsHint", Content: MapsSection },
  agents: {
    icon: PlugIcon,
    hint: "settings.agentsHint",
    Content: AgentsSection,
  },
  data: { icon: HardDriveIcon, hint: null, Content: DataSection },
  versions: { icon: RefreshCwIcon, hint: null, Content: VersionsSection },
} as const;

/** Settings, over the current screen. Each change is saved and applied at once. */
export function SettingsDialog() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: profile } = useProfile();
  const { settings: section } = useSearch({ from: "__root__" });

  // Keeps the last section in sight while the dialog closes.
  const [shown, setShown] = useState(section ?? "profile");
  if (section && section !== shown) setShown(section);

  // It replaces the address: going back leaves the settings, not each section.
  const show = (settings: typeof section) =>
    void navigate({
      to: ".",
      search: (previous) => ({ ...previous, settings }),
      replace: true,
    });

  if (!profile) return null;
  return (
    <Dialog
      open={section !== undefined}
      onOpenChange={(open) => {
        if (!open) show(undefined);
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="h-156 max-h-[calc(100%-2rem)] overflow-hidden rounded-2xl p-0 sm:max-w-[min(57rem,calc(100%-2rem))]"
      >
        <Tabs
          orientation="vertical"
          value={shown}
          onValueChange={(next) => {
            const parsed = sectionSchema.safeParse(next);
            if (parsed.success) show(parsed.data);
          }}
          className="min-h-0 gap-0"
        >
          <div className="flex w-54 shrink-0 flex-col gap-3 border-r bg-sidebar px-3 py-6">
            <DialogTitle className="px-3 text-lg leading-6">
              {t("settings.title")}
            </DialogTitle>
            <TabsList variant="line" className="w-full items-stretch gap-1 p-0">
              {sectionSchema.options.map((name) => {
                const { icon: Icon } = sections[name];
                return (
                  <TabsTrigger
                    key={name}
                    value={name}
                    className={cn(
                      "h-8 flex-none gap-2 px-3 text-muted-foreground after:hidden",
                      "data-active:bg-muted! data-active:text-foreground",
                    )}
                  >
                    <Icon />
                    {t(`settings.${name}`)}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>
          {sectionSchema.options.map((name) => {
            const { hint, Content } = sections[name];
            return (
              <TabsContent key={name} value={name} className="min-w-0">
                <ScrollArea className="h-full">
                  <div className="flex flex-col gap-6 px-8 py-6">
                    <div className="flex flex-col gap-2">
                      <h2 className="font-heading text-lg leading-6 font-medium">
                        {t(`settings.${name}`)}
                      </h2>
                      {hint && (
                        <p className="text-muted-foreground">{t(hint)}</p>
                      )}
                    </div>
                    <Content profile={profile} />
                  </div>
                </ScrollArea>
              </TabsContent>
            );
          })}
        </Tabs>
        <DialogClose
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("settings.close")}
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
