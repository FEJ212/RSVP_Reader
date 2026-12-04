export type ChapterTokenKind = "word" | "image";

export interface ChapterWordToken {
  spineIndex: number;
  wordIndex: number;
  kind: ChapterTokenKind;
  text: string;
  charOffset: number;
  paragraphBreakAfter: boolean;
  imageSrc?: string;
  imageAlt?: string;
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
  "figure",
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

function extractAttribute(rawTag: string, attrName: string): string | undefined {
  const re = new RegExp(
    `\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
    "i"
  );
  const match = rawTag.match(re);
  const value = match?.[1] ?? match?.[2];
  return value !== undefined ? value : undefined;
}

function annotateImgTag(rawTag: string, wordIndex: number): string {
  const insert = ` data-w="${wordIndex}"`;
  if (rawTag.endsWith("/>")) {
    return `${rawTag.slice(0, -2)}${insert} />`;
  }
  return `${rawTag.slice(0, -1)}${insert}>`;
}

/**
 * Splits compound words joined by em-dash / en-dash (always) or hyphen (when
 * both sides have >= 2 word chars and total decoded length >= 8) so RSVP never
 * flashes two joined words as a single oversized chunk.
 * Preserves the exact raw HTML fragments so inline rendering remains identical.
 */
export function splitCompoundRawPiece(rawPiece: string): string[] {
  // 1. Always split after em-dash / en-dash (Unicode or HTML entity) when followed by more text
  const dashSplit = rawPiece
    .split(/(?<=—|–|&mdash;|&ndash;)(?=\S)/)
    .filter((s) => s.length > 0);

  const result: string[] = [];
  for (const part of dashSplit) {
    const decoded = decodeHtmlEntities(part);
    // 2. Split hyphenated compounds like "slovo1-slovo2" / "word-accurate" (>= 8 chars)
    if (decoded.length >= 8 && part.includes("-")) {
      const hyphenParts = part.split(/(?<=-)(?=\S)/);
      // Only keep the split if segments look like genuine word halves (>= 2 alnum chars)
      const looksCompound =
        hyphenParts.length > 1 &&
        hyphenParts.every((seg) => {
          const clean = decodeHtmlEntities(seg).replace(/-/g, "");
          return /[\p{L}\p{N}]{2,}/u.test(clean);
        });
      if (looksCompound) {
        result.push(...hyphenParts);
        continue;
      }
    }
    result.push(part);
  }

  return result;
}

/**
 * Deterministically wraps every visible word in already-sanitized EPUB HTML with
 * `<span class="rsvp-word" data-w="N">...</span>`, tags embedded `<img>` elements
 * as `kind: "image"` tokens, and returns the matching ordered token list.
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
        htmlParts.push(sanitizedHtml.slice(cursor));
        break;
      }
      const rawTag = sanitizedHtml.slice(cursor, closeIdx + 1);
      const { name, isClosing } = extractTagName(rawTag);

      if (!isClosing && name === "img") {
        const src = extractAttribute(rawTag, "src")?.trim();
        const altRaw = extractAttribute(rawTag, "alt")?.trim();
        const alt = altRaw ? decodeHtmlEntities(altRaw) : undefined;
        if (src) {
          const wordIndex = tokens.length;
          tokens.push({
            spineIndex,
            wordIndex,
            kind: "image",
            text: alt && alt.length > 0 ? alt : "[Image]",
            charOffset: plainCharOffset,
            paragraphBreakAfter: true,
            imageSrc: src,
            imageAlt: alt,
          });
          htmlParts.push(annotateImgTag(rawTag, wordIndex));
          cursor = closeIdx + 1;
          continue;
        }
      }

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

      const pieces = rawText.split(/(\s+)/);
      for (const piece of pieces) {
        if (!piece) continue;
        if (/^\s+$/.test(piece)) {
          htmlParts.push(piece);
          plainCharOffset += piece.length;
        } else {
          const subPieces = splitCompoundRawPiece(piece);
          for (const sub of subPieces) {
            const decoded = decodeHtmlEntities(sub).trim();
            if (!decoded) {
              htmlParts.push(sub);
              plainCharOffset += sub.length;
              continue;
            }
            const wordIndex = tokens.length;
            tokens.push({
              spineIndex,
              wordIndex,
              kind: "word",
              text: decoded,
              charOffset: plainCharOffset,
              paragraphBreakAfter: false,
            });
            htmlParts.push(
              `<span class="rsvp-word" data-w="${wordIndex}">${sub}</span>`
            );
            plainCharOffset += decoded.length;
          }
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
