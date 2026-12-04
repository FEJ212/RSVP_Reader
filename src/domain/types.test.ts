import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./types";

describe("DEFAULT_SETTINGS", () => {
  it("uses light theme and English language by default", () => {
    expect(DEFAULT_SETTINGS.theme).toBe("light");
    expect(DEFAULT_SETTINGS.language).toBe("en");
  });

  it("provides sane defaults for RSVP and reader", () => {
    expect(DEFAULT_SETTINGS.rsvp.wpm).toBeGreaterThanOrEqual(100);
    expect(DEFAULT_SETTINGS.reader.viewMode).toBe("scroll");
    expect(DEFAULT_SETTINGS.startupBehavior).toBe("home");
  });
});
