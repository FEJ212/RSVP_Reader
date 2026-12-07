export type BookStatus = "new" | "reading" | "completed";

export type BookFilter = "all" | BookStatus;

export type AppTheme = "system" | "light" | "dark";

export type BuiltinLanguage = "en" | "cs";

export type AppLanguage = BuiltinLanguage | (string & {});

export type ReaderViewMode = "scroll" | "paginated";

export type StartupBehavior = "home" | "resume";

export interface WordAnchor {
  spineIndex: number;
  wordIndex: number;
  charOffset: number;
}

export interface ReadingProgress {
  anchor: WordAnchor;
  percentage: number;
  updatedAt: string;
}

export interface BookMetadataOverride {
  title?: string;
  author?: string;
  customCoverFile?: string;
}

export interface LibraryBookView {
  sha256: string;
  relativePath: string;
  absolutePath: string;
  title: string;
  author: string;
  epubTitle: string;
  epubAuthor: string;
  hasCustomTitle: boolean;
  hasCustomAuthor: boolean;
  hasCustomCover: boolean;
  coverDataUrl: string | null;
  status: BookStatus;
  percentage: number;
  totalWords: number;
  chapterWordCounts: number[];
  progress: ReadingProgress | null;
  lastOpenedAt: string | null;
  updatedAt: string;
}

export interface LibraryOverview {
  libraryDirectory: string | null;
  lastOpenedBookSha256: string | null;
  books: LibraryBookView[];
  settings: AppSettings;
  skippedFiles: string[];
}

export interface TocItem {
  title: string;
  spineIndex: number;
  href: string;
}

export interface ChapterSummary {
  spineIndex: number;
  title: string;
  wordCount: number;
}

export interface BookStructureView {
  sha256: string;
  title: string;
  author: string;
  chapters: ChapterSummary[];
  toc: TocItem[];
}

export interface LoadedChapter {
  spineIndex: number;
  title: string;
  sanitizedHtml: string;
  wordCount: number;
}

export interface RsvpToken {
  spineIndex: number;
  wordIndex: number;
  text: string;
  orpIndex: number;
  pauseMultiplier: number;
  paragraphBreakAfter: boolean;
}

export interface RsvpSettings {
  wpm: number;
  fontSizePx: number;
  orpColor: string;
  showReticle: boolean;
  punctuationPauseFactor: number;
  longWordPauseFactor: number;
  rampUpEnabled: boolean;
  autoPauseOnBlur: boolean;
}

export interface ReaderSettings {
  viewMode: ReaderViewMode;
  fontSizePx: number;
  fontFamily: string;
  lineHeight: number;
}

export interface AppSettings {
  theme: AppTheme;
  language: AppLanguage;
  startupBehavior: StartupBehavior;
  rsvp: RsvpSettings;
  reader: ReaderSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  language: "en",
  startupBehavior: "home",
  rsvp: {
    wpm: 300,
    fontSizePx: 48,
    orpColor: "#c83e2b",
    showReticle: true,
    punctuationPauseFactor: 1.8,
    longWordPauseFactor: 1.3,
    rampUpEnabled: true,
    autoPauseOnBlur: true,
  },
  reader: {
    viewMode: "scroll",
    fontSizePx: 18,
    fontFamily: "system-ui, -apple-system, sans-serif",
    lineHeight: 1.65,
  },
};
