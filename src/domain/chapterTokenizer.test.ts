import { describe, expect, it } from "vitest";
import {
  decodeHtmlEntities,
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

    // Block boundaries set paragraphBreakAfter on the last word of each block
    expect(result.tokens[1]?.paragraphBreakAfter).toBe(true);
    expect(result.tokens[4]?.paragraphBreakAfter).toBe(true);
    expect(result.tokens[6]?.paragraphBreakAfter).toBe(true);
    expect(result.tokens[0]?.paragraphBreakAfter).toBe(false);

    // Annotated HTML preserves inline formatting and assigns matching data-w attributes
    expect(result.annotatedHtml).toContain('data-w="0">Chapter</span>');
    expect(result.annotatedHtml).toContain(
      '<em><span class="rsvp-word" data-w="3">world</span></em>'
    );
  });

  it("handles inline formatting splits cleanly without dropping text", () => {
    const html = "<p>Read <strong>fast</strong> and <i>clearly</i>.</p>";
    const result = tokenizeSanitizedChapter(0, html);
    expect(result.tokens.map((t) => t.text)).toEqual([
      "Read",
      "fast",
      "and",
      "clearly",
      ".",
    ]);
  });

  it("decodes named and numeric HTML entities", () => {
    expect(decodeHtmlEntities("A &amp; B &#8212; &#x2026;")).toBe("A & B — …");
  });
});
