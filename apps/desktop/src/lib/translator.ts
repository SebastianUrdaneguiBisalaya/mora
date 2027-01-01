import { initReactI18next } from "react-i18next";

import { createTranslator } from "@mora/i18n";

/** The app's translator, connected to React. */
export const translator = createTranslator().use(initReactI18next);
