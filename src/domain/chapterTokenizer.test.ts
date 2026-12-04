import { describe, expect, it } from "vitest";
import {
  decodeHtmlEntities,
  splitCompoundRawPiece,
  tokenizeSanitizedChapter,
} from "./chapterTokenizer";

describe("chapterTokenizer", () => {
  it("wraps every word deterministically with matching data-w indices", () => {
    const html =
      "<h1>Chapter One</h1><p>Hello <em>world</em> ready?</p><p>Next paragraph.</p>";
    const result = tokenizeSanitizedChapter(2, html);

    expect(result.spineIndex).toBe(2);
    expect(result.tokens.map((t) => t.text)).toEqual([
      "Chapter",
      "One",
      "Hello",
      "world",
      "ready?",
      "Next",
      "paragraph.",
    ]);
    expect(result.tokens.map((t) => t.wordIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);

    expect(result.tokens[1]?.paragraphBreakAfter).toBe(true);
    expect(result.tokens[4]?.paragraphBreakAfter).toBe(true);
    expect(result.tokens[6]?.paragraphBreakAfter).toBe(true);
    expect(result.tokens[0]?.paragraphBreakAfter).toBe(false);

    expect(result.annotatedHtml).toContain('data-w="0">Chapter</span>');
    expect(result.annotatedHtml).toContain(
      '<em><span class="rsvp-word" data-w="3">world</span></em>'
    );
  });

  it("splits hyphenated and em-dash compound words cleanly for RSVP", () => {
    expect(splitCompoundRawPiece("slovo1-slovo2")).toEqual([
      "slovo1-",
      "slovo2",
    ]);
    expect(splitCompoundRawPiece("center—usually")).toEqual([
      "center—",
      "usually",
    ]);
    expect(splitCompoundRawPiece("e-mail")).toEqual(["e-mail"]);

    const html = "<p>Read slovo1-slovo2 and center&mdash;usually now.</p>";
    const result = tokenizeSanitizedChapter(0, html);
    expect(result.tokens.map((t) => t.text)).toEqual([
      "Read",
      "slovo1-",
      "slovo2",
      "and",
      "center—",
      "usually",
      "now.",
    ]);
  });

  it("emits image tokens for embedded img tags in chapter order", () => {
    const html =
      '<p>Before image.</p><figure><img src="data:image/webp;base64,AAA" alt="ORP Diagram" /></figure><p>After image.</p>';
    const result = tokenizeSanitizedChapter(1, html);

    expect(result.tokens.map((t) => ({ kind: t.kind, text: t.text }))).toEqual([
      { kind: "word", text: "Before" },
      { kind: "word", text: "image." },
      { kind: "image", text: "ORP Diagram" },
      { kind: "word", text: "After" },
      { kind: "word", text: "image." },
    ]);
    expect(result.tokens[2]?.imageSrc).toBe("data:image/webp;base64,AAA");
    expect(result.annotatedHtml).toContain('data-w="2"');
  });

  it("decodes named and numeric HTML entities", () => {
    expect(decodeHtmlEntities("A &amp; B &#8212; &#x2026;")).toBe("A & B — …");
  });
});
