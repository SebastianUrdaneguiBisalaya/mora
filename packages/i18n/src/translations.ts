import { createInstance, type i18n } from "i18next";

import type { Language } from "@mora/core";

import { en } from "./en";
import { es } from "./es";

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof en };
  }
}

const resources = {
  en: { translation: en },
  es: { translation: es },
} satisfies Record<Language, { translation: typeof en }>;

/** Creates the translator. Call `init` on it after adding plugins. */
export const createTranslator = (): i18n =>
  createInstance({
    resources,
    fallbackLng: "en",
    // React already escapes what it renders.
    interpolation: { escapeValue: false },
  });
