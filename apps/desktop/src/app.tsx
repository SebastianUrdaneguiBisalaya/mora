import { RouterProvider } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { OnboardingScreen } from "#features/onboarding";
import { useProfile } from "#features/profile";
import { Appearance } from "#providers/appearance";
import { PreferencesProvider } from "#providers/preferences-provider";
import { ErrorScreen } from "#shared/components/error-screen";
import { detectPreferences } from "@mora/i18n";
import { Toaster } from "@mora/ui/components/sonner";
import { Spinner } from "@mora/ui/components/spinner";
import { TooltipProvider } from "@mora/ui/components/tooltip";

import { router } from "./router";

const detected = detectPreferences(navigator.language);

/** Root of the desktop interface. */
export function App() {
  const { t } = useTranslation();
  const profile = useProfile();
  const preferences = profile.data ?? detected;
  return (
    <PreferencesProvider preferences={preferences}>
      {profile.data && <Appearance value={preferences.appearance} />}
      <TooltipProvider delay={400}>
        <div className="flex h-screen flex-col">
          {profile.isPending && (
            // Opening the database is almost instant; the delay avoids a flash.
            <div className="m-auto animate-in delay-300 duration-200 fill-mode-backwards fade-in">
              <Spinner
                aria-label={t("common.loading")}
                className="size-5 text-muted-foreground"
              />
            </div>
          )}
          {profile.isError && (
            <ErrorScreen
              error={profile.error}
              onRetry={() => void profile.refetch()}
            />
          )}
          {profile.data && <RouterProvider router={router} />}
          {profile.data === null && <OnboardingScreen detected={detected} />}
        </div>
      </TooltipProvider>
      <Toaster />
    </PreferencesProvider>
  );
}
