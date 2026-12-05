import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import orpDiagramUrl from "../assets/orp-diagram.png";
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
  platform?: "desktop" | "android" | "browser";
  appVersion: string;
}

let cachedPlatform: "desktop" | "android" | "browser" | null = null;

async function detectPlatform(): Promise<"desktop" | "android" | "browser"> {
  if (cachedPlatform) return cachedPlatform;
  if (!isTauriRuntime()) {
    cachedPlatform = "browser";
    return cachedPlatform;
  }
  const health = await invoke<HealthCheckResult>("health_check");
  cachedPlatform = health.platform === "android" ? "android" : "desktop";
  return cachedPlatform;
}

const BROWSER_STORAGE_KEY = "rsvpreader.browser-preview.v2";

interface BrowserDemoChapter {
  title: string;
  sanitizedHtml: string;
  wordCount: number;
}

function buildLongFormTestChapters(): BrowserDemoChapter[] {
  const ch1Paragraphs = [
    "Modern digital readers spend most of their time fighting two opposite goals: offering a calm, paper-like reading surface while also giving people fast ways to move through dense technical manuals, essays, and long books. This extended test chapter contains over twelve hundred words specifically designed so you can flip across multiple pages in Paginated mode, test smooth scrolling, pick any word midway through the chapter, run RSVP across paragraphs, and verify that returning from RSVP lands back on the exact highlighted word.",
    "Consider what happens when your eyes move across a printed page. Even skilled readers do not glide smoothly across a sentence; instead, their gaze hops in discrete bursts called saccades, pausing briefly at fixation points lasting roughly two hundred to two hundred fifty milliseconds. During each fixation, the retina captures sharp detail only inside a tiny central region called the fovea, spanning roughly six to eight characters around the focal letter.",
    "Because horizontal eye movements take measurable time and occasionally overshoot their target, readers unconsciously backtrack several times per paragraph. Those micro-regressions are helpful when a sentence turns unexpectedly, yet on straightforward prose they silently cut reading speed in half without improving understanding.",
    "Rapid Serial Visual Presentation approaches the problem from a different angle. By holding every word steady at a single focal anchor aligned on the Optimal Recognition Point, the visual system no longer spends effort planning horizontal jumps or hunting for the start of the next line after a carriage return.",
    "Getting the Optimal Recognition Point right makes an immediate perceptual difference. If words are simply center-aligned, the brain has to shift its landing spot slightly left on long words and slightly right on short ones, creating subtle visual jitter that causes fatigue after just a few minutes.",
    "When the pivot character sits slightly left of center—usually the second letter of short words, the third letter of medium words, and the fourth or fifth letter of long compound words—the eye recognizes the whole shape in a single glance. Highlighting that anchor character with a crisp accent color gives your gaze an effortless landmark.",
    "Equal timing for every word is another classic mistake in naive speed-reading prototypes. Human comprehension fluctuates constantly with linguistic load. Common function words such as articles and prepositions register almost automatically, whereas rare vocabulary, proper nouns, numerical figures, and hyphenated terms demand extra milliseconds.",
    "Punctuation acts as the musical rhythm of written prose. A comma signals a minor clause boundary where working memory groups a phrase together. A period, exclamation mark, or question mark signals that a complete proposition has ended and needs a brief beat to consolidate before the next sentence begins.",
    "Paragraph breaks carry an even stronger structural cue. They tell the reader that an argument is shifting perspective, introducing evidence, or transitioning to a new scene. Adding a slightly longer breath at the end of each paragraph prevents rapid playback from feeling like an unbroken wall of noise.",
    "Just as valuable is a gentle speed ramp-up whenever playback starts or resumes after a pause. Jumping straight from stillness into four hundred or five hundred words per minute often causes the reader to miss the first two words while their eyes lock onto the reticle. Starting the first four words progressively faster eliminates that jarring entry.",
    "Yet pure RSVP is rarely ideal for every single page of a book. Diagrams, tables, footnotes, poetry, and complex technical proofs benefit tremendously from spatial layout where you can glance back and forth across a page at your own pace.",
    "That is why combining a full-featured EPUB reader with word-accurate bidirectional RSVP synchronization is so effective. You can browse a table of contents, inspect an illustration or read an introductory section comfortably in traditional scroll or paginated view, tap any exact word to launch RSVP through long narrative stretches, and exit right back into the formatted page with the final word clearly highlighted.",
    "Building that bridge reliably requires a shared coordinate system between the document layout and the playback engine. Relying on raw scroll percentages breaks immediately whenever the user resizes a window, rotates a phone screen, or changes the font size by two pixels.",
    "Instead, deterministic tokenization assigns every visible word inside each sanitized chapter an immutable sequential index alongside its character offset. Both the normal reader and the RSVP player speak the same WordAnchor language, so jumping from page four into RSVP and stopping eighty words later reliably flips the paginated layout to the exact column containing that word.",
    "Pagination itself poses interesting engineering constraints on top of arbitrary EPUB HTML. Multi-column CSS layout lets the browser engine handle line wrapping, hyphenation, blockquotes, and embedded figures natively while cleanly slicing the chapter into fixed-width viewport pages.",
    "To keep page turns exact across ten or twenty pages, the column stride must equal the measured viewport width plus the column gap down to the pixel. Whenever the window resizes or the user increases the font size, recalculating the total column count and re-centering on the current word anchor preserves continuity.",
    "Security matters just as much in an offline reader as in a networked web browser. An EPUB archive is fundamentally a compressed ZIP container holding untrusted XHTML markup, stylesheets, and media assets gathered from anywhere on the internet.",
    "A defensive parser validates every archive entry path against directory traversal before extracting a single byte, enforces strict limits on entry counts, uncompressed byte totals, and suspicious compression ratios to neutralize zip bombs, and strips every script tag, inline event handler, iframe, and external URL scheme.",
    "Even images deserve careful handling. By decoding embedded illustrations and user-uploaded book covers through a strict raster decoder, rejecting active formats such as raw scripted SVG, and normalizing them into clean WebP assets, the reader stays fast, lightweight, and completely immune to remote tracking pixels.",
    "Finally, storing reading progress, book states, and non-invasive metadata overrides inside a compact hidden folder right beside your EPUB files respects ownership of your library. Because every book is keyed by its SHA-256 content hash, renaming files or sorting them into new genre folders never erases your reading history.",
    "If you have flipped all the way to the end of this first long chapter in Paginated mode, try clicking one of the final words to start RSVP, watch it seamlessly transition into Chapter 2, and notice how your library progress bar updates continuously along the way.",
  ];

  const ch2Paragraphs = [
    "Welcome to Chapter 2 of the Long-Form Reading Lab. If you arrived here automatically from RSVP mode, cross-chapter playback transition worked smoothly without losing rhythm or requiring manual intervention.",
    "This shorter concluding chapter gives you a quick way to verify end-of-book behavior. Whether you scroll to the bottom, flip past the final page in Paginated mode, or let RSVP read through the closing sentence, the application saves your final word anchor at one hundred percent and automatically marks this book as Completed in your Library.",
    "You can also test switching back to the Library while partway through a chapter, opening a second book, and returning later—each book retains its own independent reading position and status badge.",
    "Feel free to adjust your reading speed, experiment with dark mode, switch the interface between English and Czech, or upload a custom cover image through the metadata editor without ever altering the underlying book file.",
  ];

  const ch1Html = `<h1>Chapter 1: Deep Dive into Paginated &amp; RSVP Reading</h1>\n${ch1Paragraphs
    .map((p, idx) => {
      if (idx === 3) {
        return `<p>${p}</p>\n<figure><img src="${orpDiagramUrl}" alt="Optimal Recognition Point (ORP) Alignment Diagram" /><figcaption>Figure 1: Fixed focal axis aligned on the Optimal Recognition Point.</figcaption></figure>`;
      }
      if (idx === 5) {
        return `<blockquote><p>${p}</p></blockquote>`;
      }
      return `<p>${p}</p>`;
    })
    .join("\n")}`;

  const ch2Html = `<h1>Chapter 2: Seamless Transitions &amp; Completion</h1>\n${ch2Paragraphs
    .map((p) => `<p>${p}</p>`)
    .join("\n")}`;

  const countWords = (text: string) =>
    text
      .replace(/<[^>]+>/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

  return [
    {
      title: "Chapter 1: Deep Dive into Paginated & RSVP Reading",
      sanitizedHtml: ch1Html,
      wordCount: countWords(ch1Html),
    },
    {
      title: "Chapter 2: Seamless Transitions & Completion",
      sanitizedHtml: ch2Html,
      wordCount: countWords(ch2Html),
    },
  ];
}

const LONG_FORM_BOOK_SHA = "4".repeat(64);
const LONG_FORM_CHAPTERS = buildLongFormTestChapters();

const DEMO_BOOK_CHAPTERS: Record<string, BrowserDemoChapter[]> = {
  [LONG_FORM_BOOK_SHA]: LONG_FORM_CHAPTERS,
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
      appVersion: "0.2.2",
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
        sha256: LONG_FORM_BOOK_SHA,
        relativePath: "tests/long-form-reading-lab.epub",
        absolutePath: "/demo-library/tests/long-form-reading-lab.epub",
        title: "Long-Form Reading Lab (1500+ words)",
        author: "RSVPreader QA",
        epubTitle: "Long-Form Reading Lab (1500+ words)",
        epubAuthor: "RSVPreader QA",
        hasCustomTitle: false,
        hasCustomAuthor: false,
        hasCustomCover: false,
        coverDataUrl: null,
        status: "new",
        percentage: 0,
        totalWords: LONG_FORM_CHAPTERS.reduce((sum, c) => sum + c.wordCount, 0),
        chapterWordCounts: LONG_FORM_CHAPTERS.map((c) => c.wordCount),
        progress: null,
        lastOpenedAt: null,
        updatedAt: now,
      },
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
    const defaults = createInitialBrowserDemoState();
    const existingBooks = parsed.books ?? [];
    const missingPresetBooks = defaults.books.filter(
      (preset) => !existingBooks.some((b) => b.sha256 === preset.sha256)
    );
    const mergedBooks = sortBooks([...existingBooks, ...missingPresetBooks]);
    const hydrated: LibraryOverview = {
      ...parsed,
      lastOpenedBookSha256: parsed.lastOpenedBookSha256 ?? null,
      books: mergedBooks,
      settings: {
        ...DEFAULT_SETTINGS,
        ...parsed.settings,
        rsvp: { ...DEFAULT_SETTINGS.rsvp, ...parsed.settings?.rsvp },
        reader: { ...DEFAULT_SETTINGS.reader, ...parsed.settings?.reader },
      },
    };
    if (missingPresetBooks.length > 0) {
      writeBrowserState(hydrated);
    }
    return hydrated;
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

  if ((await detectPlatform()) === "android") {
    return invoke<LibraryOverview | null>("pick_android_library_directory");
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
  if ((await detectPlatform()) === "android") {
    return invoke<LibraryOverview | null>("pick_android_epub_file");
  }
  const selected = await open({
    directory: false,
    multiple: false,
    filters: [
      {
        name: "Supported Books & Documents",
        extensions: ["epub", "txt", "md", "markdown", "fb2", "zip", "docx", "odt", "html", "htm"],
      },
    ],
  });
  if (typeof selected !== "string") {
    return null;
  }
  return invoke<LibraryOverview>("add_epub_file", { filePath: selected });
}

export async function addBrowserPreviewEpubFile(
  file: File
): Promise<LibraryOverview> {
  const lower = file.name.toLowerCase();
  const supported = [
    ".epub",
    ".txt",
    ".md",
    ".markdown",
    ".fb2",
    ".fb2.zip",
    ".docx",
    ".odt",
    ".html",
    ".htm",
  ];
  if (!supported.some((ext) => lower.endsWith(ext))) {
    throw new Error(
      "Unsupported file format. Supported: .epub, .txt, .md, .fb2, .fb2.zip, .docx, .odt, .html, .htm."
    );
  }
  const sha256 = await hashFileSha256Browser(file);
  const current = readBrowserState();
  if (current.books.some((b) => b.sha256 === sha256)) {
    return current;
  }

  const stem = file.name
    .replace(/\.(fb2\.zip|epub|txt|markdown|md|fb2|docx|odt|html|htm)$/i, "")
    .replace(/[-_]+/g, " ");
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
  if ((await detectPlatform()) === "android") {
    return invoke<LibraryOverview | null>("pick_android_book_cover", {
      sha256,
    });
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

export async function deleteBook(sha256: string): Promise<LibraryOverview> {
  if (!isTauriRuntime()) {
    const current = readBrowserState();
    return writeBrowserState({
      ...current,
      lastOpenedBookSha256:
        current.lastOpenedBookSha256 === sha256
          ? null
          : current.lastOpenedBookSha256,
      books: current.books.filter((b) => b.sha256 !== sha256),
    });
  }
  return invoke<LibraryOverview>("delete_book", { sha256 });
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
      const completed = reachedEnd;
      const pct = completed ? 100 : Math.min(99, rawPct);
      return {
        ...book,
        status: (completed ? "completed" : "reading") as BookStatus,
        percentage: pct,
        progress: {
          anchor,
          percentage: pct,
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
