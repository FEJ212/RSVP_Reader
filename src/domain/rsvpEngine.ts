import type { ChapterWordToken } from "./chapterTokenizer";
import type { RsvpSettings } from "./types";

export interface OrpWordParts {
  before: string;
  pivot: string;
  after: string;
  orpIndex: number;
}

const LEADING_PUNCT_RE = /^[\s"'„“”‘’«»(\[{—–-]+/;
const TRAILING_PUNCT_RE = /[\s"'„“”‘’«»)\]}.,!?;:…—–-]+$/;
const SENTENCE_END_RE = /[.!?…]["'„“”‘’)\]}»]*$/;
const CLAUSE_PAUSE_RE = /[,;:—–-]["'„“”‘’)\]}»]*$/;
const HAS_DIGIT_RE = /\d/;

const RAMP_UP_FACTORS = [1.45, 1.28, 1.15, 1.06] as const;

/**
 * Computes the Optimal Recognition Point (ORP) character index for a word,
 * ignoring leading/trailing punctuation so fixation always lands on a real letter.
 */
export function computeOrpIndex(word: string): number {
  const chars = Array.from(word);
  if (chars.length <= 1) return 0;

  const leadingMatch = word.match(LEADING_PUNCT_RE);
  const leadingLen = leadingMatch ? Array.from(leadingMatch[0]).length : 0;

  const trailingMatch = word.match(TRAILING_PUNCT_RE);
  const trailingLen = trailingMatch ? Array.from(trailingMatch[0]).length : 0;

  const coreLen = chars.length - leadingLen - trailingLen;
  if (coreLen <= 0) {
    return Math.min(Math.floor(chars.length / 2), chars.length - 1);
  }

  let coreOrp: number;
  if (coreLen <= 1) {
    coreOrp = 0;
  } else if (coreLen <= 5) {
    coreOrp = 1;
  } else if (coreLen <= 9) {
    coreOrp = 2;
  } else if (coreLen <= 13) {
    coreOrp = 3;
  } else {
    coreOrp = 4;
  }

  return Math.min(leadingLen + coreOrp, chars.length - 1);
}

/**
 * Splits a word into prefix, ORP pivot character, and suffix for fixed-axis rendering.
 */
export function splitWordForOrp(word: string): OrpWordParts {
  const chars = Array.from(word);
  if (chars.length === 0) {
    return { before: "", pivot: "", after: "", orpIndex: 0 };
  }
  const orpIndex = computeOrpIndex(word);
  return {
    before: chars.slice(0, orpIndex).join(""),
    pivot: chars[orpIndex] ?? "",
    after: chars.slice(orpIndex + 1).join(""),
    orpIndex,
  };
}

/**
 * Computes adaptive display duration (in milliseconds) for a token following
 * RSVP readability standards: word length, digits, clause/sentence punctuation,
 * paragraph breaks, and optional ramp-up after play/resume.
 */
export function computeWordDelayMs(
  token: Pick<ChapterWordToken, "text" | "paragraphBreakAfter">,
  settings: Pick<
    RsvpSettings,
    "wpm" | "punctuationPauseFactor" | "longWordPauseFactor" | "rampUpEnabled"
  >,
  wordsShownSinceResume: number
): number {
  const clampedWpm = Math.max(60, Math.min(1500, settings.wpm));
  const baseMs = 60_000 / clampedWpm;

  const stripped = token.text
    .replace(LEADING_PUNCT_RE, "")
    .replace(TRAILING_PUNCT_RE, "");
  const coreLen = Array.from(stripped).length;

  // 1. Length & numeric complexity factor (with extra proportional time for very long words)
  const longFactor = Math.max(1.0, settings.longWordPauseFactor);
  let lengthMult = 1.0;
  if (coreLen >= 12 || HAS_DIGIT_RE.test(token.text)) {
    lengthMult = longFactor;
  } else if (coreLen >= 8) {
    lengthMult = 1.0 + (longFactor - 1.0) * 0.5;
  }

  // Extra per-character dwell time for very long words (> 10 chars) so they never flash past
  const extraLongChars = Math.max(0, coreLen - 10);
  const extraLongMs = extraLongChars * Math.min(28, baseMs * 0.14);

  // 2. Punctuation & paragraph boundary factor
  const punctFactor = Math.max(1.0, settings.punctuationPauseFactor);
  let pauseMult = 1.0;
  if (SENTENCE_END_RE.test(token.text)) {
    pauseMult = punctFactor;
  } else if (CLAUSE_PAUSE_RE.test(token.text)) {
    pauseMult = 1.0 + (punctFactor - 1.0) * 0.55;
  }

  if (token.paragraphBreakAfter) {
    pauseMult = Math.max(pauseMult, punctFactor * 1.15);
  }

  // 3. Gentle ramp-up on the first few words after play/resume
  let rampMult = 1.0;
  if (settings.rampUpEnabled && wordsShownSinceResume < RAMP_UP_FACTORS.length) {
    rampMult = RAMP_UP_FACTORS[wordsShownSinceResume] ?? 1.0;
  }

  const computed = Math.round((baseMs * lengthMult + extraLongMs) * pauseMult * rampMult);
  if (coreLen >= 12) {
    return Math.max(computed, Math.round(Math.max(240, baseMs * longFactor)));
  }
  return computed;
}

/**
 * Gently scales down RSVP font size for unusually long single words so they
 * remain completely visible without clipping on narrow screens.
 */
export function computeAdaptiveFontScale(word: string): number {
  const len = Array.from(word).length;
  if (len <= 11) return 1.0;
  if (len <= 15) return 0.86;
  if (len <= 20) return 0.72;
  return 0.6;
}

export function isSentenceEndToken(
  token: Pick<ChapterWordToken, "text" | "paragraphBreakAfter">
): boolean {
  return token.paragraphBreakAfter || SENTENCE_END_RE.test(token.text);
}

/**
 * Finds the start index of the current sentence (or previous sentence if already at sentence start).
 */
export function findPreviousSentenceIndex(
  tokens: ChapterWordToken[],
  currentIndex: number
): number {
  if (tokens.length === 0 || currentIndex <= 0) return 0;

  let i = Math.min(currentIndex - 1, tokens.length - 1);
  // If we're right after a sentence end, step back over it to reach the preceding sentence
  if (i > 0 && isSentenceEndToken(tokens[i]!)) {
    i -= 1;
  }
  while (i > 0) {
    if (isSentenceEndToken(tokens[i - 1]!)) {
      return i;
    }
    i -= 1;
  }
  return 0;
}

/**
 * Finds the first word index of the next sentence after `currentIndex`.
 */
export function findNextSentenceIndex(
  tokens: ChapterWordToken[],
  currentIndex: number
): number {
  if (tokens.length === 0) return 0;
  const last = tokens.length - 1;
  for (let i = Math.max(0, currentIndex); i < last; i += 1) {
    if (isSentenceEndToken(tokens[i]!)) {
      return i + 1;
    }
  }
  return last;
}

export function findPreviousParagraphIndex(
  tokens: ChapterWordToken[],
  currentIndex: number
): number {
  if (tokens.length === 0 || currentIndex <= 0) return 0;
  let i = Math.min(currentIndex - 1, tokens.length - 1);
  if (i > 0 && tokens[i]?.paragraphBreakAfter) {
    i -= 1;
  }
  while (i > 0) {
    if (tokens[i - 1]?.paragraphBreakAfter) {
      return i;
    }
    i -= 1;
  }
  return 0;
}

export function findNextParagraphIndex(
  tokens: ChapterWordToken[],
  currentIndex: number
): number {
  if (tokens.length === 0) return 0;
  const last = tokens.length - 1;
  for (let i = Math.max(0, currentIndex); i < last; i += 1) {
    if (tokens[i]?.paragraphBreakAfter) {
      return i + 1;
    }
  }
  return last;
}
