import { createContext, useContext, type ReactNode } from "react";
import type { AppLanguage } from "../domain/types";
import { en, type TranslationDictionary } from "./en";
import { cs } from "./cs";

export const dictionaries: Record<AppLanguage, TranslationDictionary> = {
  en,
  cs,
};

interface I18nContextValue {
  language: AppLanguage;
  t: TranslationDictionary;
  setLanguage: (lang: AppLanguage) => void;
}

const I18nContext = createContext<I18nContextValue>({
  language: "en",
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
  return (
    <I18nContext.Provider
      value={{
        language,
        t: dictionaries[language],
        setLanguage,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
