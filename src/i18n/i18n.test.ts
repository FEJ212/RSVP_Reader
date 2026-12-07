import { describe, expect, it } from "vitest";
import {
  ACTIVE_LOCALES,
  SUPPORTED_LOCALE_CATALOG,
  dictionaries,
  mergeWithEnglishFallback,
  resolveDictionary,
  resolveLanguageCode,
} from "./index";

function collectKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") {
      return collectKeys(value as Record<string, unknown>, path);
    }
    return [path];
  });
}

describe("i18n dictionaries & locale catalog", () => {
  it("keeps all active translation dictionaries in complete key parity with EN", () => {
    const enKeys = collectKeys(dictionaries.en!).sort();
    for (const locale of ACTIVE_LOCALES) {
      const dict = dictionaries[locale.code];
      expect(dict, `Missing dictionary for active locale '${locale.code}'`).toBeDefined();
      expect(collectKeys(dict!).sort()).toEqual(enKeys);
    }
  });

  it("registers Latin, Korean (Hangul), Cyrillic, and Greek scripts for future expansion", () => {
    const scripts = new Set(SUPPORTED_LOCALE_CATALOG.map((l) => l.script));
    expect(scripts.has("latin")).toBe(true);
    expect(scripts.has("hangul")).toBe(true);
    expect(scripts.has("cyrillic")).toBe(true);
    expect(scripts.has("greek")).toBe(true);
    expect(SUPPORTED_LOCALE_CATALOG.some((l) => l.code === "ko")).toBe(true);
  });

  it("normalizes BCP-47 tags and falls back gracefully to English", () => {
    expect(resolveLanguageCode("cs-CZ")).toBe("cs");
    expect(resolveLanguageCode("EN_US")).toBe("en");
    expect(resolveLanguageCode("ko-KR")).toBe("en");
    expect(resolveDictionary("unknown").appName).toBe(dictionaries.en!.appName);

    const partialKo = mergeWithEnglishFallback(dictionaries.en!, {
      nav: { library: "서재" },
    });
    expect(partialKo.nav.library).toBe("서재");
    expect(partialKo.nav.reader).toBe(dictionaries.en!.nav.reader);
  });
});
