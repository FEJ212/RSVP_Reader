import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { AppLanguage } from "../domain/types";
import { en, type TranslationDictionary } from "./en";
import { cs } from "./cs";
import {
  ACTIVE_LOCALES,
  mergeWithEnglishFallback,
  type LocaleDescriptor,
  type PartialTranslationDictionary,
} from "./locales";

export {
  ACTIVE_LOCALES,
  SUPPORTED_LOCALE_CATALOG,
  mergeWithEnglishFallback,
  type LocaleDescriptor,
  type PartialTranslationDictionary,
  type ScriptFamily,
} from "./locales";

export const dictionaries: Record<string, TranslationDictionary> = {
  en,
  cs,
};

/**
 * Normalizes a saved or browser locale tag (e.g. "cs-CZ" -> "cs") and returns
 * a supported active language code, safely falling back to "en".
 */
export function resolveLanguageCode(raw: string | null | undefined): string {
  if (!raw) return "en";
  const normalized = raw.trim().toLowerCase();
  if (normalized in dictionaries) return normalized;
  const primary = normalized.split(/[-_]/)[0];
  if (primary && primary in dictionaries) return primary;
  return "en";
}

export function resolveDictionary(
  language: string | null | undefined,
  extraDictionaries?: Record<string, PartialTranslationDictionary>
): TranslationDictionary {
  const code = resolveLanguageCode(language);
  const direct = dictionaries[code];
  if (direct) return direct;
  if (extraDictionaries && language && language in extraDictionaries) {
    return mergeWithEnglishFallback(en, extraDictionaries[language]);
  }
  return en;
}

interface I18nContextValue {
  language: AppLanguage;
  resolvedLanguage: string;
  activeLocales: readonly LocaleDescriptor[];
  t: TranslationDictionary;
  setLanguage: (lang: AppLanguage) => void;
}

const I18nContext = createContext<I18nContextValue>({
  language: "en",
  resolvedLanguage: "en",
  activeLocales: ACTIVE_LOCALES,
  t: en,
  setLanguage: () => {},
});

export function I18nProvider({
  language,
  setLanguage,
  children,
}: {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  children: ReactNode;
}) {
  const value = useMemo<I18nContextValue>(() => {
    const resolvedLanguage = resolveLanguageCode(language);
    return {
      language,
      resolvedLanguage,
      activeLocales: ACTIVE_LOCALES,
      t: resolveDictionary(resolvedLanguage),
      setLanguage,
    };
  }, [language, setLanguage]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
