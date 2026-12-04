import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type BookStatus,
  type LibraryBookView,
  type LibraryOverview,
} from "../domain/types";
import { sortBooks } from "../domain/libraryFilters";

export interface HealthCheckResult {
  status: string;
  runtime: "tauri" | "browser-mock";
  appVersion: string;
}

const BROWSER_STORAGE_KEY = "rsvpreader.browser-preview.v1";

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
    settings: DEFAULT_SETTINGS,
    skippedFiles: [],
    books: sortBooks([
      {
        sha256: "1".repeat(64),
        relativePath: "sci-fi/dune-sample.epub",
        absolutePath: "/demo-library/sci-fi/dune-sample.epub",
        title: "Dune (Demo)",
        author: "Frank Herbert",
        epubTitle: "Dune (Demo)",
        epubAuthor: "Frank Herbert",
        hasCustomTitle: false,
        hasCustomAuthor: false,
        hasCustomCover: false,
        coverDataUrl: null,
        status: "reading",
        percentage: 42.5,
        totalWords: 187240,
        chapterWordCounts: [4500, 6200, 5800],
        progress: {
          anchor: { spineIndex: 1, wordIndex: 1204, charOffset: 0 },
          percentage: 42.5,
          updatedAt: now,
        },
        lastOpenedAt: now,
        updatedAt: now,
      },
      {
        sha256: "2".repeat(64),
        relativePath: "classics/the-pragmatic-reader.epub",
        absolutePath: "/demo-library/classics/the-pragmatic-reader.epub",
        title: "The Pragmatic Reader (Demo)",
        author: "Ada Lovelace",
        epubTitle: "The Pragmatic Reader (Demo)",
        epubAuthor: "Ada Lovelace",
        hasCustomTitle: false,
        hasCustomAuthor: false,
        hasCustomCover: false,
        coverDataUrl: null,
        status: "new",
        percentage: 0,
        totalWords: 54320,
        chapterWordCounts: [3000, 4200],
        progress: null,
        lastOpenedAt: null,
        updatedAt: now,
      },
      {
        sha256: "3".repeat(64),
        relativePath: "short-stories/speed-reading-handbook.epub",
        absolutePath: "/demo-library/short-stories/speed-reading-handbook.epub",
        title: "Speed Reading Handbook (Demo)",
        author: "M. K. Vance",
        epubTitle: "Speed Reading Handbook (Demo)",
        epubAuthor: "M. K. Vance",
        hasCustomTitle: false,
        hasCustomAuthor: false,
        hasCustomCover: false,
        coverDataUrl: null,
        status: "completed",
        percentage: 100,
        totalWords: 21500,
        chapterWordCounts: [5000, 6500, 10000],
        progress: {
          anchor: { spineIndex: 2, wordIndex: 9999, charOffset: 0 },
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
    // Ignore storage quota errors in browser preview
  }
  return sorted;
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
    throw new Error("Unsupported image format. Please choose JPEG, PNG, WebP, or GIF.");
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
    return null; // Handled via native <input type="file" accept=".epub"> in LibraryView for browser preview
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
  const exists = current.books.some((b) => b.sha256 === sha256);
  if (exists) {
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
    totalWords: Math.max(500, Math.round(file.size / 12)),
    chapterWordCounts: [Math.max(500, Math.round(file.size / 12))],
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
    return null; // Handled via <input type="file"> in MetadataModal for browser preview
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
