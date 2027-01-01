import { useMemo } from "react";

import { usePreferences } from "#providers/preferences-provider";
import { createDataEngine, type ReadingHints } from "@mora/data-engine";
import { storage } from "@mora/ipc";

/** The data engine, in the user's time zone. Needs the database open, as in any project. */
export const useDataEngine = () => {
  const { timeZone } = usePreferences();
  return useMemo(() => createDataEngine(storage, timeZone), [timeZone]);
};

/** How the user writes numbers and dates, for the values that can be read in two ways. */
export const useReadingHints = (): ReadingHints => {
  const { numberFormat, language } = usePreferences();
  return {
    decimal: numberFormat === "comma-dot" ? "point" : "comma",
    dayFirst: language === "es",
  };
};
