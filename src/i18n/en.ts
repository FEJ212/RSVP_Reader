export const en = {
  appName: "RSVPreader",
  tagline: "Offline-first EPUB reader with word-accurate RSVP mode",
  nav: {
    library: "Library",
    reader: "Reader",
    rsvp: "RSVP",
    settings: "Settings",
  },
  library: {
    title: "Library",
    connectedFolder: "Connected folder",
    noFolderConnected: "No folder connected",
    connectFolder: "Connect folder",
    changeFolder: "Change folder",
    rescan: "Rescan",
    addEpub: "Add EPUB",
    searchPlaceholder: "Search by title or author...",
    filterAll: "All",
    filterReading: "Reading",
    filterNew: "New",
    filterCompleted: "Completed",
    emptyTitle: "No EPUB books found yet",
    emptyDescription:
      "Connect a folder containing your .epub files or add an individual .epub file to start reading.",
    noMatches: "No books match the current filter or search query.",
    statusNew: "New",
    statusReading: "Reading",
    statusCompleted: "Completed",
    wordsLabel: "words",
    openBook: "Open",
    continueReading: "Continue",
    readAgain: "Read again",
    editMetadata: "Edit metadata",
    noCoverBadge: "No cover",
    customBadge: "Custom",
    skippedWarning: "Some files could not be parsed:",
  },
  metadataModal: {
    title: "Edit Book Metadata & Cover",
    bookTitleLabel: "Title",
    authorLabel: "Author",
    originalFromEpub: "Original in EPUB",
    coverLabel: "Book cover",
    uploadCover: "Upload custom cover",
    removeCover: "Remove custom cover",
    coverHint:
      "Accepts JPEG, PNG, WebP, or GIF. Stored safely inside .rsvpreader/covers without modifying the original .epub file.",
    statusLabel: "Reading status",
    markCompleted: "Mark as completed",
    resetProgress: "Reset to New",
    resetMetadata: "Reset title & author",
    cancel: "Cancel",
    save: "Save changes",
  },
  reader: {
    title: "EPUB Reader",
    activeBookLabel: "Selected book",
    noBookSelected: "Select a book from your Library to start reading.",
    placeholder:
      "Standard EPUB reader (Continuous Scroll & Paginated) with word selection for RSVP will be implemented in Phase 2.",
  },
  rsvp: {
    title: "RSVP Mode",
    placeholder:
      "ORP-aligned RSVP playback with adaptive punctuation timing and reader synchronization will be implemented in Phase 3.",
  },
  settings: {
    title: "Settings",
    themeLabel: "Theme",
    themeLight: "Light",
    themeDark: "Dark",
    languageLabel: "Language",
    readerModeLabel: "Reader view mode",
    readerModeScroll: "Continuous scroll",
    readerModePaginated: "Paginated",
    startupLabel: "On startup",
    startupHome: "Open library",
    startupResume: "Resume last book",
    rsvpWpmLabel: "RSVP speed (WPM)",
    libraryDirLabel: "Library directory",
  },
  runtime: {
    tauriConnected: "Tauri Rust backend connected",
    browserPreview: "Browser dev preview (local demo store)",
  },
} as const;

type DeepStringRecord<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringRecord<T[K]>;
};

export type TranslationDictionary = DeepStringRecord<typeof en>;
