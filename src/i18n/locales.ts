import type { TranslationDictionary } from "./en";

export type ScriptFamily = "latin" | "hangul" | "cyrillic" | "greek";

export interface LocaleDescriptor {
  /** BCP-47 primary language subtag (e.g. "en", "cs", "ko", "de"). */
  code: string;
  /** Language name in its own script (shown in the Settings dropdown). */
  nativeName: string;
  /** English display name for documentation & fallback metadata. */
  englishName: string;
  /** Primary script family (all RSVP-compatible space-delimited scripts). */
  script: ScriptFamily;
  /** Text direction (LTR for all Latin, Hangul, Cyrillic, and Greek scripts). */
  dir: "ltr";
  /** Whether a UI translation dictionary is currently shipped. */
  status: "active" | "planned";
}

/**
 * Central catalog of RSVP-friendly languages (all Latin-script languages,
 * Korean Hangul with space-delimited eojeol words, plus Cyrillic & Greek).
 *
 * To activate a planned language:
 *   1. Add `src/i18n/<code>.ts` exporting a `PartialTranslationDictionary` or full `TranslationDictionary`.
 *   2. Register it in `dictionaries` inside `src/i18n/index.tsx`.
 *   3. Flip `status: "planned"` -> `"active"` below.
 */
export const SUPPORTED_LOCALE_CATALOG: readonly LocaleDescriptor[] = [
  // Active UI languages
  { code: "en", nativeName: "English", englishName: "English", script: "latin", dir: "ltr", status: "active" },
  { code: "cs", nativeName: "Čeština", englishName: "Czech", script: "latin", dir: "ltr", status: "active" },

  // Planned Latin-script languages
  { code: "sk", nativeName: "Slovenčina", englishName: "Slovak", script: "latin", dir: "ltr", status: "planned" },
  { code: "de", nativeName: "Deutsch", englishName: "German", script: "latin", dir: "ltr", status: "planned" },
  { code: "pl", nativeName: "Polski", englishName: "Polish", script: "latin", dir: "ltr", status: "planned" },
  { code: "fr", nativeName: "Français", englishName: "French", script: "latin", dir: "ltr", status: "planned" },
  { code: "es", nativeName: "Español", englishName: "Spanish", script: "latin", dir: "ltr", status: "planned" },
  { code: "pt", nativeName: "Português", englishName: "Portuguese", script: "latin", dir: "ltr", status: "planned" },
  { code: "it", nativeName: "Italiano", englishName: "Italian", script: "latin", dir: "ltr", status: "planned" },
  { code: "nl", nativeName: "Nederlands", englishName: "Dutch", script: "latin", dir: "ltr", status: "planned" },
  { code: "sv", nativeName: "Svenska", englishName: "Swedish", script: "latin", dir: "ltr", status: "planned" },
  { code: "nb", nativeName: "Norsk", englishName: "Norwegian", script: "latin", dir: "ltr", status: "planned" },
  { code: "da", nativeName: "Dansk", englishName: "Danish", script: "latin", dir: "ltr", status: "planned" },
  { code: "fi", nativeName: "Suomi", englishName: "Finnish", script: "latin", dir: "ltr", status: "planned" },
  { code: "hu", nativeName: "Magyar", englishName: "Hungarian", script: "latin", dir: "ltr", status: "planned" },
  { code: "ro", nativeName: "Română", englishName: "Romanian", script: "latin", dir: "ltr", status: "planned" },
  { code: "hr", nativeName: "Hrvatski", englishName: "Croatian", script: "latin", dir: "ltr", status: "planned" },
  { code: "sl", nativeName: "Slovenščina", englishName: "Slovenian", script: "latin", dir: "ltr", status: "planned" },
  { code: "lt", nativeName: "Lietuvių", englishName: "Lithuanian", script: "latin", dir: "ltr", status: "planned" },
  { code: "lv", nativeName: "Latviešu", englishName: "Latvian", script: "latin", dir: "ltr", status: "planned" },
  { code: "et", nativeName: "Eesti", englishName: "Estonian", script: "latin", dir: "ltr", status: "planned" },
  { code: "tr", nativeName: "Türkçe", englishName: "Turkish", script: "latin", dir: "ltr", status: "planned" },
  { code: "vi", nativeName: "Tiếng Việt", englishName: "Vietnamese", script: "latin", dir: "ltr", status: "planned" },
  { code: "id", nativeName: "Bahasa Indonesia", englishName: "Indonesian", script: "latin", dir: "ltr", status: "planned" },

  // Planned Korean (Hangul — space-delimited eojeol works naturally with RSVP)
  { code: "ko", nativeName: "한국어", englishName: "Korean", script: "hangul", dir: "ltr", status: "planned" },

  // Planned Cyrillic & Greek (space-delimited alphabetic scripts suited for RSVP)
  { code: "uk", nativeName: "Українська", englishName: "Ukrainian", script: "cyrillic", dir: "ltr", status: "planned" },
  { code: "bg", nativeName: "Български", englishName: "Bulgarian", script: "cyrillic", dir: "ltr", status: "planned" },
  { code: "sr", nativeName: "Српски", englishName: "Serbian", script: "cyrillic", dir: "ltr", status: "planned" },
  { code: "el", nativeName: "Ελληνικά", englishName: "Greek", script: "greek", dir: "ltr", status: "planned" },
] as const;

export const ACTIVE_LOCALES: readonly LocaleDescriptor[] =
  SUPPORTED_LOCALE_CATALOG.filter((locale) => locale.status === "active");

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Record<string, unknown> ? DeepPartial<T[K]> : T[K];
};

export type PartialTranslationDictionary = DeepPartial<TranslationDictionary>;

/**
 * Recursively merges a (possibly partial) locale dictionary over the canonical
 * English dictionary so missing keys never render undefined in the UI.
 */
export function mergeWithEnglishFallback(
  base: TranslationDictionary,
  override?: PartialTranslationDictionary
): TranslationDictionary {
  if (!override) return base;

  const mergeSection = <T extends Record<string, unknown>>(
    baseObj: T,
    overrideObj?: Record<string, unknown>
  ): T => {
    const out: Record<string, unknown> = { ...baseObj };
    if (!overrideObj) return out as T;
    for (const key of Object.keys(baseObj)) {
      const baseVal = baseObj[key];
      const overVal = overrideObj[key];
      if (overVal === undefined) continue;
      if (
        baseVal &&
        typeof baseVal === "object" &&
        overVal &&
        typeof overVal === "object"
      ) {
        out[key] = mergeSection(
          baseVal as Record<string, unknown>,
          overVal as Record<string, unknown>
        );
      } else if (typeof overVal === "string") {
        out[key] = overVal;
      }
    }
    return out as T;
  };

  return mergeSection(
    base as unknown as Record<string, unknown>,
    override as unknown as Record<string, unknown>
  ) as unknown as TranslationDictionary;
}
