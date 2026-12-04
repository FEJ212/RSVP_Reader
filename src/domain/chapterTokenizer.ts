export interface ChapterWordToken {
  spineIndex: number;
  wordIndex: number;
  text: string;
  charOffset: number;
  paragraphBreakAfter: boolean;
}

export interface TokenizedChapter {
  spineIndex: number;
  annotatedHtml: string;
  tokens: ChapterWordToken[];
}

const BLOCK_BOUNDARY_TAGS = new Set([
  "p",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "li",
  "blockquote",
  "pre",
  "tr",
  "section",
  "article",
  "br",
  "hr",
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g,
    (match, body: string) => {
      if (body.startsWith("#x") || body.startsWith("#X")) {
        const cp = Number.parseInt(body.slice(2), 16);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
      }
      if (body.startsWith("#")) {
        const cp = Number.parseInt(body.slice(1), 10);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
      }
      return NAMED_ENTITIES[body.toLowerCase()] ?? match;
    }
  );
}

function extractTagName(rawTag: string): { name: string; isClosing: boolean } {
  const inner = rawTag.slice(1, -1).trim();
  const isClosing = inner.startsWith("/");
  const clean = isClosing ? inner.slice(1).trim() : inner;
  const name = clean.split(/[\s/>]/)[0]?.toLowerCase() ?? "";
  return { name, isClosing };
}

/**
 * Deterministically wraps every visible word in already-sanitized EPUB HTML with
 * `<span class="rsvp-word" data-w="N">...</span>` and returns the matching
 * ordered token list (`tokens[N]` <-> `[data-w="N"]`).
 */
export function tokenizeSanitizedChapter(
  spineIndex: number,
  sanitizedHtml: string
): TokenizedChapter {
  const tokens: ChapterWordToken[] = [];
  const htmlParts: string[] = [];

  let cursor = 0;
  let plainCharOffset = 0;
  const len = sanitizedHtml.length;

  while (cursor < len) {
    if (sanitizedHtml[cursor] === "<") {
      const closeIdx = sanitizedHtml.indexOf(">", cursor);
      if (closeIdx === -1) {
        // Malformed trailing '<' — emit escaped
        htmlParts.push(sanitizedHtml.slice(cursor));
        break;
      }
      const rawTag = sanitizedHtml.slice(cursor, closeIdx + 1);
      const { name, isClosing } = extractTagName(rawTag);

      if (
        (isClosing || name === "br" || name === "hr") &&
        BLOCK_BOUNDARY_TAGS.has(name) &&
        tokens.length > 0
      ) {
        const prev = tokens[tokens.length - 1];
        if (prev) {
          prev.paragraphBreakAfter = true;
        }
      }

      htmlParts.push(rawTag);
      cursor = closeIdx + 1;
    } else {
      const nextTag = sanitizedHtml.indexOf("<", cursor);
      const textEnd = nextTag === -1 ? len : nextTag;
      const rawText = sanitizedHtml.slice(cursor, textEnd);

      // Split into alternating whitespace and non-whitespace runs while keeping raw HTML entities intact
      const pieces = rawText.split(/(\s+)/);
      for (const piece of pieces) {
        if (!piece) continue;
        if (/^\s+$/.test(piece)) {
          htmlParts.push(piece);
          plainCharOffset += piece.length;
        } else {
          const decoded = decodeHtmlEntities(piece).trim();
          if (!decoded) {
            htmlParts.push(piece);
            plainCharOffset += piece.length;
            continue;
          }
          const wordIndex = tokens.length;
          tokens.push({
            spineIndex,
            wordIndex,
            text: decoded,
            charOffset: plainCharOffset,
            paragraphBreakAfter: false,
          });
          htmlParts.push(
            `<span class="rsvp-word" data-w="${wordIndex}">${piece}</span>`
          );
          plainCharOffset += decoded.length;
        }
      }

      cursor = textEnd;
    }
  }

  return {
    spineIndex,
    annotatedHtml: htmlParts.join(""),
    tokens,
  };
}
