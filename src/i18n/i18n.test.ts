import { describe, expect, it } from "vitest";
import { dictionaries } from "./index";

function collectKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") {
      return collectKeys(value as Record<string, unknown>, path);
    }
    return [path];
  });
}

describe("i18n dictionaries", () => {
  it("keeps EN and CS translation keys in complete parity", () => {
    const enKeys = collectKeys(dictionaries.en).sort();
    const csKeys = collectKeys(dictionaries.cs).sort();
    expect(csKeys).toEqual(enKeys);
  });
});
