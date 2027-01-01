import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useMemo,
} from "react";

import { translator } from "#lib/translator";
import { createFormatter, type Formatter, type Preferences } from "@mora/i18n";

const FormatterContext = createContext<Formatter | null>(null);
const PreferencesContext = createContext<Preferences | null>(null);

/** The user's language, formats and time zone, to read data and not only to show it. */
export const usePreferences = (): Preferences => {
  const preferences = useContext(PreferencesContext);
  if (!preferences)
    throw new Error("usePreferences needs a PreferencesProvider");
  return preferences;
};

/** Shows numbers, dates and times with the user's preferences. */
export const useFormatter = (): Formatter => {
  const formatter = useContext(FormatterContext);
  if (!formatter) throw new Error("useFormatter needs a PreferencesProvider");
  return formatter;
};

/** Applies the language and the formats to everything inside. */
export function PreferencesProvider({
  preferences,
  children,
}: {
  preferences: Preferences;
  children: ReactNode;
}) {
  const { language, numberFormat, timeZone, timeFormat } = preferences;

  // Before painting, so the previous language is never seen.
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    void translator.changeLanguage(language);
  }, [language]);

  const formatter = useMemo(
    () => createFormatter({ language, numberFormat, timeZone, timeFormat }),
    [language, numberFormat, timeZone, timeFormat],
  );

  return (
    <PreferencesContext value={preferences}>
      <FormatterContext value={formatter}>{children}</FormatterContext>
    </PreferencesContext>
  );
}
