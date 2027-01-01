import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useMemo,
} from "react";

import { createFormatter, type Formatter, type Preferences } from "@mora/i18n";

import { translator } from "../lib/translator";

const FormatterContext = createContext<Formatter | null>(null);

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

  return <FormatterContext value={formatter}>{children}</FormatterContext>;
}
