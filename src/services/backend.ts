import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type BookStatus,
  type BookStructureView,
  type LibraryBookView,
  type LibraryOverview,
  type LoadedChapter,
  type WordAnchor,
} from "../domain/types";
import { sortBooks } from "../domain/libraryFilters";

export interface HealthCheckResult {
  status: string;
  runtime: "tauri" | "browser-mock";
  appVersion: string;
}

const BROWSER_STORAGE_KEY = "rsvpreader.browser-preview.v2";

interface BrowserDemoChapter {
  title: string;
  sanitizedHtml: string;
  wordCount: number;
}

const DEMO_BOOK_CHAPTERS: Record<string, BrowserDemoChapter[]> = {
  ["1".repeat(64)]: [
    {
      title: "Chapter 1: How Rapid Reading Works",
      wordCount: 118,
      sanitizedHtml: `
        <h1>Chapter 1: How Rapid Reading Works</h1>
        <p>Traditional reading asks your eyes to jump across lines in short movements called saccades. Each jump consumes valuable milliseconds, and every line break forces a longer return sweep back to the left margin.</p>
        <p>Rapid Serial Visual Presentation removes horizontal eye travel completely. Instead of scanning a wide page, words appear one at a time at a fixed focal point aligned on the Optimal Recognition Point.</p>
        <blockquote><p>Calm focus, steady pacing, and natural pauses at punctuation turn rapid presentation into comfortable reading.</p></blockquote>
        <p>Try clicking any word in this paragraph to select and highlight it, or switch between Scroll and Pages mode in the toolbar above.</p>
      `,
    },
    {
      title: "Chapter 2: Rhythm and Punctuation",
      wordCount: 112,
      sanitizedHtml: `
        <h1>Chapter 2: Rhythm and Punctuation</h1>
        <p>Reading speed is never flat. Short connecting words are recognized almost instantly, whereas unfamiliar technical terms, numbers, and long compound words benefit from a slightly longer display window.</p>
        <p>Just as important are sentence boundaries and paragraph breaks. A brief pause after a comma, period, or question mark gives working memory room to integrate each thought before the next clause arrives.</p>
        <p>When you switch from the normal EPUB reader into RSVP mode, playback starts from the exact word you pick. When you exit RSVP, the reader scrolls or flips straight back and highlights the last word you saw.</p>
      `,
    },
    {
      title: "Chapter 3: Building an Offline Library",
      wordCount: 96,
      sanitizedHtml: `
        <h1>Chapter 3: Building an Offline Library</h1>
        <p>An offline-first reader keeps every book, highlight, and reading position under your direct control. Identifying each file by its SHA-256 content hash ensures that renaming a book or reorganizing folders never resets your progress.</p>
        <p>All reading progress and custom covers live safely inside a hidden state folder beside your books, leaving every original EPUB archive untouched.</p>
        <p>Reach the end of this final chapter to see the book automatically marked as Completed in your Library.</p>
      `,
    },
  ],
  ["2".repeat(64)]: [
    {
      title: "Chapter 1: Clean Typography",
      wordCount: 74,
      sanitizedHtml: `
        <h1>Chapter 1: Clean Typography</h1>
        <p>Comfortable digital reading starts with generous line height, clear contrast, and distraction-free margins. Whether you prefer light paper tones by day or dark slate surfaces at night, typography should fade into the background.</p>
        <p>You can adjust font size directly from the reader toolbar, jump between chapters using the table of contents drawer, and switch smoothly between continuous scroll and crisp paginated columns.</p>
      `,
    },
    {
      title: "Chapter 2: Word-Level Anchoring",
      wordCount: 68,
      sanitizedHtml: `
        <h1>Chapter 2: Word-Level Anchoring</h1>
        <p>Each sanitized chapter is tokenized deterministically so every word receives a stable index. That shared coordinate system bridges normal reading and RSVP playback without losing your place across devices or screen sizes.</p>
        <p>Even if you resize your window or switch from desktop to a phone screen, the exact word anchor remains valid.</p>
      `,
    },
  ],
  ["3".repeat(64)]: [
    {
      title: "Chapter 1: Practice Notes",
      wordCount: 58,
      sanitizedHtml: `
        <h1>Chapter 1: Practice Notes</h1>
        <p>Start around 250 to 300 words per minute until the central fixation point feels effortless. Increase speed gradually in small increments while verifying comprehension at the end of every chapter.</p>
        <p>Short daily sessions consistently outperform long exhausting marathons when building speed-reading stamina.</p>
      `,
    },
  ],
};

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function checkBackendHealth(): Promise<HealthCheckResult> {
  if (!isTauriRuntime()) {
    return {
      status: "ok",
      runtime: "browser-mock",
      appVersion: "0.1.0",
    };
  }
  return invoke<HealthCheckResult>("health_check");
}

function createInitialBrowserDemoState(): LibraryOverview {
  const now = new Date().toISOString();
  return {
    libraryDirectory: "/demo-library (browser preview)",
    lastOpenedBookSha256: "1".repeat(64),
    settings: DEFAULT_SETTINGS,
    skippedFiles: [],
    books: sortBooks([
      {
        sha256: "1".repeat(64),
        relativePath: "guides/signal-and-focus.epub",
        absolutePath: "/demo-library/guides/signal-and-focus.epub",
        title: "Signal & Focus (Demo)",
        author: "A. Lindqvist",
        epubTitle: "Signal & Focus (Demo)",
        epubAuthor: "A. Lindqvist",
        hasCustomTitle: false,
        hasCustomAuthor: false,
        hasCustomCover: false,
        coverDataUrl: null,
        status: "reading",
        percentage: 36,
        totalWords: 326,
        chapterWordCounts: [118, 112, 96],
        progress: {
          anchor: { spineIndex: 1, wordIndex: 0, charOffset: 0 },
          percentage: 36,
          updatedAt: now,
        },
        lastOpenedAt: now,
        updatedAt: now,
      },
      {
        sha256: "2".repeat(64),
        relativePath: "design/clean-typography-notes.epub",
        absolutePath: "/demo-library/design/clean-typography-notes.epub",
        title: "Clean Typography Notes (Demo)",
        author: "K. Novak",
        epubTitle: "Clean Typography Notes (Demo)",
        epubAuthor: "K. Novak",
        hasCustomTitle: false,
        hasCustomAuthor: false,
        hasCustomCover: false,
        coverDataUrl: null,
        status: "new",
        percentage: 0,
        totalWords: 142,
        chapterWordCounts: [74, 68],
        progress: null,
        lastOpenedAt: null,
        updatedAt: now,
      },
      {
        sha256: "3".repeat(64),
        relativePath: "notes/rsvp-practice-guide.epub",
        absolutePath: "/demo-library/notes/rsvp-practice-guide.epub",
        title: "RSVP Practice Guide (Demo)",
        author: "M. K. Vance",
        epubTitle: "RSVP Practice Guide (Demo)",
        epubAuthor: "M. K. Vance",
        hasCustomTitle: false,
        hasCustomAuthor: false,
        hasCustomCover: false,
        coverDataUrl: null,
        status: "completed",
        percentage: 100,
        totalWords: 58,
        chapterWordCounts: [58],
        progress: {
          anchor: { spineIndex: 0, wordIndex: 57, charOffset: 0 },
          percentage: 100,
          updatedAt: now,
        },
        lastOpenedAt: "2026-12-01T18:00:00Z",
        updatedAt: now,
      },
    ]),
  };
}

function readBrowserState(): LibraryOverview {
  try {
    const raw = window.localStorage.getItem(BROWSER_STORAGE_KEY);
    if (!raw) {
      const initial = createInitialBrowserDemoState();
      writeBrowserState(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as LibraryOverview;
    return {
      ...parsed,
      lastOpenedBookSha256: parsed.lastOpenedBookSha256 ?? null,
      books: sortBooks(parsed.books ?? []),
      settings: {
        ...DEFAULT_SETTINGS,
        ...parsed.settings,
        rsvp: { ...DEFAULT_SETTINGS.rsvp, ...parsed.settings?.rsvp },
        reader: { ...DEFAULT_SETTINGS.reader, ...parsed.settings?.reader },
      },
    };
  } catch {
    return createInitialBrowserDemoState();
  }
}

function writeBrowserState(state: LibraryOverview): LibraryOverview {
  const sorted: LibraryOverview = {
    ...state,
    books: sortBooks(state.books),
  };
  try {
    window.localStorage.setItem(BROWSER_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore quota errors in browser preview
  }
  return sorted;
}

function getDemoChaptersForBook(book: LibraryBookView): BrowserDemoChapter[] {
  const preset = DEMO_BOOK_CHAPTERS[book.sha256];
  if (preset) return preset;
  return [
    {
      title: `Chapter 1: ${book.title}`,
      wordCount: 52,
      sanitizedHtml: `
        <h1>${book.title}</h1>
        <p>This book was added in Browser Dev Preview mode. When running as a native Tauri v2 app, Rust parses the real EPUB archive, sanitizes every chapter, and embeds internal illustrations offline.</p>
        <p>You can still test Scroll mode, Paginated mode, word selection, and progress tracking right here.</p>
      `,
    },
  ];
}

async function hashFileSha256Browser(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function fileToNormalizedCoverDataUrl(file: File): Promise<string> {
  const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  if (!allowed.includes(file.type)) {
    throw new Error(
      "Unsupported image format. Please choose JPEG, PNG, WebP, or GIF."
    );
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to decode selected image"));
      el.src = bitmapUrl;
    });

    const maxW = 480;
    const maxH = 720;
    const scale = Math.min(1, maxW / img.width, maxH / img.height);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas context unavailable");
    }
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/webp", 0.85);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function getLibraryOverview(): Promise<LibraryOverview> {
  if (!isTauriRuntime()) {
    return readBrowserState();
  }
  return invoke<LibraryOverview>("get_library_overview");
}

export async function pickAndSetLibraryDirectory(): Promise<LibraryOverview | null> {
  if (!isTauriRuntime()) {
    const current = readBrowserState();
    const entered = window.prompt(
      "Browser preview: enter a simulated library folder path:",
      current.libraryDirectory ?? "/books"
    );
    if (!entered || !entered.trim()) {
      return null;
    }
    return writeBrowserState({
      ...current,
      libraryDirectory: entered.trim(),
    });
  }

  const selected = await open({
    directory: true,
    multiple: false,
  });
  if (typeof selected !== "string") {
    return null;
  }
  return invoke<LibraryOverview>("set_library_directory", {
    directoryPath: selected,
  });
}

export async function rescanLibrary(): Promise<LibraryOverview> {
  if (!isTauriRuntime()) {
    return readBrowserState();
  }
  return invoke<LibraryOverview>("rescan_library");
}

export async function pickAndAddEpubFile(): Promise<LibraryOverview | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const selected = await open({
    directory: false,
    multiple: false,
    filters: [{ name: "EPUB Books", extensions: ["epub"] }],
  });
  if (typeof selected !== "string") {
    return null;
  }
  return invoke<LibraryOverview>("add_epub_file", { filePath: selected });
}

export async function addBrowserPreviewEpubFile(
  file: File
): Promise<LibraryOverview> {
  if (!file.name.toLowerCase().endsWith(".epub")) {
    throw new Error("Selected file must have a .epub extension.");
  }
  const sha256 = await hashFileSha256Browser(file);
  const current = readBrowserState();
  if (current.books.some((b) => b.sha256 === sha256)) {
    return current;
  }

  const stem = file.name.replace(/\.epub$/i, "").replace(/[-_]+/g, " ");
  const now = new Date().toISOString();
  const newBook: LibraryBookView = {
    sha256,
    relativePath: file.name,
    absolutePath: `${current.libraryDirectory ?? "/demo-library"}/${file.name}`,
    title: stem || "Untitled EPUB",
    author: "Unknown Author",
    epubTitle: stem || "Untitled EPUB",
    epubAuthor: "Unknown Author",
    hasCustomTitle: false,
    hasCustomAuthor: false,
    hasCustomCover: false,
    coverDataUrl: null,
    status: "new",
    percentage: 0,
    totalWords: 52,
    chapterWordCounts: [52],
    progress: null,
    lastOpenedAt: null,
    updatedAt: now,
  };

  return writeBrowserState({
    ...current,
    books: [...current.books, newBook],
  });
}

export async function updateBookMetadata(
  sha256: string,
  title: string | null,
  author: string | null,
  resetToEpub: boolean
): Promise<LibraryOverview> {
  if (!isTauriRuntime()) {
    const current = readBrowserState();
    const now = new Date().toISOString();
    const books = current.books.map((book) => {
      if (book.sha256 !== sha256) return book;
      if (resetToEpub) {
        return {
          ...book,
          title: book.epubTitle,
          author: book.epubAuthor,
          hasCustomTitle: false,
          hasCustomAuthor: false,
          updatedAt: now,
        };
      }
      const nextTitle = title?.trim() || book.epubTitle;
      const nextAuthor = author?.trim() || book.epubAuthor;
      return {
        ...book,
        title: nextTitle,
        author: nextAuthor,
        hasCustomTitle: nextTitle !== book.epubTitle,
        hasCustomAuthor: nextAuthor !== book.epubAuthor,
        updatedAt: now,
      };
    });
    return writeBrowserState({ ...current, books });
  }

  return invoke<LibraryOverview>("update_book_metadata", {
    sha256,
    title,
    author,
    resetToEpub,
  });
}

export async function pickAndSetBookCover(
  sha256: string
): Promise<LibraryOverview | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const selected = await open({
    directory: false,
    multiple: false,
    filters: [
      { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] },
    ],
  });
  if (typeof selected !== "string") {
    return null;
  }
  return invoke<LibraryOverview>("set_book_cover_from_path", {
    sha256,
    imagePath: selected,
  });
}

export async function setBrowserPreviewBookCover(
  sha256: string,
  file: File
): Promise<LibraryOverview> {
  const coverDataUrl = await fileToNormalizedCoverDataUrl(file);
  const current = readBrowserState();
  const now = new Date().toISOString();
  const books = current.books.map((book) =>
    book.sha256 === sha256
      ? { ...book, coverDataUrl, hasCustomCover: true, updatedAt: now }
      : book
  );
  return writeBrowserState({ ...current, books });
}

export async function clearBookCover(sha256: string): Promise<LibraryOverview> {
  if (!isTauriRuntime()) {
    const current = readBrowserState();
    const now = new Date().toISOString();
    const books = current.books.map((book) =>
      book.sha256 === sha256
        ? { ...book, coverDataUrl: null, hasCustomCover: false, updatedAt: now }
        : book
    );
    return writeBrowserState({ ...current, books });
  }
  return invoke<LibraryOverview>("clear_book_cover", { sha256 });
}

export async function setBookStatus(
  sha256: string,
  status: BookStatus
): Promise<LibraryOverview> {
  if (!isTauriRuntime()) {
    const current = readBrowserState();
    const now = new Date().toISOString();
    const books = current.books.map((book) => {
      if (book.sha256 !== sha256) return book;
      const percentage =
        status === "completed" ? 100 : status === "new" ? 0 : book.percentage;
      return {
        ...book,
        status,
        percentage,
        progress: status === "new" ? null : book.progress,
        updatedAt: now,
      };
    });
    return writeBrowserState({ ...current, books });
  }
  return invoke<LibraryOverview>("set_book_status", { sha256, status });
}

export async function saveAppSettings(
  settings: AppSettings
): Promise<AppSettings> {
  if (!isTauriRuntime()) {
    const current = readBrowserState();
    writeBrowserState({ ...current, settings });
    return settings;
  }
  return invoke<AppSettings>("save_app_settings", { settings });
}

export async function getBookStructure(
  sha256: string
): Promise<BookStructureView> {
  if (!isTauriRuntime()) {
    const current = readBrowserState();
    const book = current.books.find((b) => b.sha256 === sha256);
    if (!book) {
      throw new Error("Book not found in preview library");
    }
    const now = new Date().toISOString();
    const updatedBooks = current.books.map((b) =>
      b.sha256 === sha256 ? { ...b, lastOpenedAt: now } : b
    );
    writeBrowserState({
      ...current,
      lastOpenedBookSha256: sha256,
      books: updatedBooks,
    });

    const chapters = getDemoChaptersForBook(book);
    return {
      sha256: book.sha256,
      title: book.title,
      author: book.author,
      chapters: chapters.map((ch, idx) => ({
        spineIndex: idx,
        title: ch.title,
        wordCount: ch.wordCount,
      })),
      toc: chapters.map((ch, idx) => ({
        title: ch.title,
        spineIndex: idx,
        href: `#chapter-${idx}`,
      })),
    };
  }

  return invoke<BookStructureView>("get_book_structure", { sha256 });
}

export async function getBookChapter(
  sha256: string,
  spineIndex: number
): Promise<LoadedChapter> {
  if (!isTauriRuntime()) {
    const current = readBrowserState();
    const book = current.books.find((b) => b.sha256 === sha256);
    if (!book) {
      throw new Error("Book not found in preview library");
    }
    const chapters = getDemoChaptersForBook(book);
    const ch = chapters[spineIndex];
    if (!ch) {
      throw new Error(`Chapter ${spineIndex} out of bounds`);
    }
    return {
      spineIndex,
      title: ch.title,
      sanitizedHtml: ch.sanitizedHtml,
      wordCount: ch.wordCount,
    };
  }

  return invoke<LoadedChapter>("get_book_chapter", { sha256, spineIndex });
}

export async function updateReadingProgress(
  sha256: string,
  anchor: WordAnchor,
  reachedEnd: boolean
): Promise<LibraryOverview> {
  if (!isTauriRuntime()) {
    const current = readBrowserState();
    const now = new Date().toISOString();
    const books = current.books.map((book) => {
      if (book.sha256 !== sha256) return book;
      const wordsBefore = book.chapterWordCounts
        .slice(0, anchor.spineIndex)
        .reduce((sum, n) => sum + n, 0);
      const cap = book.chapterWordCounts[anchor.spineIndex] ?? 0;
      const inChapter = Math.min(anchor.wordIndex, cap);
      const rawPct =
        reachedEnd || book.totalWords === 0
          ? 100
          : Math.min(100, Math.max(0, ((wordsBefore + inChapter) / book.totalWords) * 100));
      const completed = reachedEnd || rawPct >= 99.5;
      return {
        ...book,
        status: (completed ? "completed" : "reading") as BookStatus,
        percentage: completed ? 100 : rawPct,
        progress: {
          anchor,
          percentage: completed ? 100 : rawPct,
          updatedAt: now,
        },
        lastOpenedAt: now,
        updatedAt: now,
      };
    });
    return writeBrowserState({
      ...current,
      lastOpenedBookSha256: sha256,
      books,
    });
  }

  return invoke<LibraryOverview>("update_reading_progress", {
    sha256,
    anchor,
    reachedEnd,
  });
}
