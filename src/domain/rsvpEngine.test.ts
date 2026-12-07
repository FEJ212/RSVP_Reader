import { describe, expect, it } from "vitest";
import type { ChapterWordToken } from "./chapterTokenizer";
import {
  computeAdaptiveFontScale,
  computeOrpIndex,
  computeWordDelayMs,
  findNextParagraphIndex,
  findNextSentenceIndex,
  findPreviousParagraphIndex,
  findPreviousSentenceIndex,
  splitWordForOrp,
} from "./rsvpEngine";
import { DEFAULT_SETTINGS } from "./types";

describe("rsvpEngine ORP calculation", () => {
  it("aligns pivot according to core word length", () => {
    expect(splitWordForOrp("I")).toEqual({
      before: "",
      pivot: "I",
      after: "",
      orpIndex: 0,
    });
    expect(splitWordForOrp("read")).toEqual({
      before: "r",
      pivot: "e",
      after: "ad",
      orpIndex: 1,
    });
    expect(splitWordForOrp("reading")).toEqual({
      before: "re",
      pivot: "a",
      after: "ding",
      orpIndex: 2,
    });
    expect(splitWordForOrp("presentation")).toEqual({
      before: "pre",
      pivot: "s",
      after: "entation",
      orpIndex: 3,
    });
    expect(splitWordForOrp("synchronization")).toEqual({
      before: "sync",
      pivot: "h",
      after: "ronization",
      orpIndex: 4,
    });
  });

  it("handles leading quotes and Czech diacritics without splitting characters", () => {
    // „čtečka“ -> core "čtečka" (6 chars -> core ORP 2 -> 'e', shifted +1 for „ -> index 3)
    const parts = splitWordForOrp("„čtečka“");
    expect(parts.pivot).toBe("e");
    expect(parts.before).toBe("„čt");
    expect(parts.after).toBe("čka“");
    expect(computeOrpIndex("„čtečka“")).toBe(3);
  });

  it("keeps NFD combining diacritics intact across Latin languages (e.g. Czech, Vietnamese, Spanish)", () => {
    // NFD "c\u030Ctec\u030Cka" = 6 user-perceived graphemes -> pivot is 'e' at grapheme index 2
    const nfdWord = "c\u030Ctec\u030Cka";
    const parts = splitWordForOrp(nfdWord);
    expect(parts.pivot).toBe("e");
    expect(parts.before).toBe("c\u030Ct");
    expect(parts.after).toBe("c\u030Cka");

    // Spanish inverted punctuation keeps ORP on the letter
    const spanish = splitWordForOrp("¿Hola?");
    expect(spanish.before).toBe("¿H");
    expect(spanish.pivot).toBe("o");
    expect(spanish.after).toBe("la?");
  });

  it("computes tailored ORP and timing for Korean Hangul eojeol words", () => {
    // 5 Hangul syllables -> Hangul ORP index 2 ('하')
    const korean = splitWordForOrp("안녕하세요");
    expect(korean.before).toBe("안녕");
    expect(korean.pivot).toBe("하");
    expect(korean.after).toBe("세요");

    const settings = { ...DEFAULT_SETTINGS.rsvp, wpm: 300, rampUpEnabled: false };
    const plainKo = computeWordDelayMs(
      { text: "한국어", paragraphBreakAfter: false },
      settings,
      10
    );
    const sentenceKo = computeWordDelayMs(
      { text: "독서합니다。", paragraphBreakAfter: false },
      settings,
      10
    );
    expect(plainKo).toBeGreaterThan(200);
    expect(sentenceKo).toBeGreaterThan(plainKo);
  });
});

describe("rsvpEngine adaptive timing", () => {
  const settings = { ...DEFAULT_SETTINGS.rsvp, wpm: 300, rampUpEnabled: false };

  it("uses base 200ms at 300 WPM for short plain words", () => {
    const ms = computeWordDelayMs(
      { text: "focus", paragraphBreakAfter: false },
      settings,
      10
    );
    expect(ms).toBe(200);
  });

  it("adds progressively longer pauses for commas, sentence ends, long words, and paragraph breaks", () => {
    const plain = computeWordDelayMs(
      { text: "focus", paragraphBreakAfter: false },
      settings,
      10
    );
    const comma = computeWordDelayMs(
      { text: "focus,", paragraphBreakAfter: false },
      settings,
      10
    );
    const sentence = computeWordDelayMs(
      { text: "focus.", paragraphBreakAfter: false },
      settings,
      10
    );
    const paragraph = computeWordDelayMs(
      { text: "focus.", paragraphBreakAfter: true },
      settings,
      10
    );
    const longWord = computeWordDelayMs(
      { text: "internationalization", paragraphBreakAfter: false },
      settings,
      10
    );

    expect(comma).toBeGreaterThan(plain);
    expect(sentence).toBeGreaterThan(comma);
    expect(paragraph).toBeGreaterThan(sentence);
    expect(longWord).toBeGreaterThan(plain);
  });

  it("applies gentle ramp-up on the first words when enabled", () => {
    const rampSettings = { ...settings, rampUpEnabled: true };
    const first = computeWordDelayMs(
      { text: "start", paragraphBreakAfter: false },
      rampSettings,
      0
    );
    const steady = computeWordDelayMs(
      { text: "start", paragraphBreakAfter: false },
      rampSettings,
      5
    );
    expect(first).toBeGreaterThan(steady);
  });

  it("protects very long words with extra dwell time and adaptive font scaling", () => {
    const fastSettings = { ...settings, wpm: 600 };
    const veryLong = computeWordDelayMs(
      { text: "nejneobhospodařovávatelnějšími", paragraphBreakAfter: false },
      fastSettings,
      10
    );
    const medium = computeWordDelayMs(
      { text: "reading", paragraphBreakAfter: false },
      fastSettings,
      10
    );
    expect(veryLong).toBeGreaterThanOrEqual(240);
    expect(veryLong).toBeGreaterThan(medium * 2);
    expect(computeAdaptiveFontScale("short")).toBe(1.0);
    expect(computeAdaptiveFontScale("nejneobhospodařovávatelnějšími")).toBeLessThan(0.7);
  });
});

describe("rsvpEngine sentence and paragraph navigation", () => {
  const tokens: ChapterWordToken[] = [
    { spineIndex: 0, wordIndex: 0, kind: "word", text: "First", charOffset: 0, paragraphBreakAfter: false },
    { spineIndex: 0, wordIndex: 1, kind: "word", text: "sentence.", charOffset: 6, paragraphBreakAfter: false },
    { spineIndex: 0, wordIndex: 2, kind: "word", text: "Second", charOffset: 16, paragraphBreakAfter: false },
    { spineIndex: 0, wordIndex: 3, kind: "word", text: "line!", charOffset: 23, paragraphBreakAfter: true },
    { spineIndex: 0, wordIndex: 4, kind: "word", text: "New", charOffset: 29, paragraphBreakAfter: false },
    { spineIndex: 0, wordIndex: 5, kind: "word", text: "paragraph.", charOffset: 33, paragraphBreakAfter: true },
  ];

  it("navigates sentences cleanly backward and forward", () => {
    expect(findNextSentenceIndex(tokens, 0)).toBe(2);
    expect(findNextSentenceIndex(tokens, 2)).toBe(4);
    expect(findPreviousSentenceIndex(tokens, 3)).toBe(2);
    expect(findPreviousSentenceIndex(tokens, 2)).toBe(0);
  });

  it("navigates paragraphs cleanly backward and forward", () => {
    expect(findNextParagraphIndex(tokens, 0)).toBe(4);
    expect(findPreviousParagraphIndex(tokens, 5)).toBe(4);
    expect(findPreviousParagraphIndex(tokens, 4)).toBe(0);
  });
});
