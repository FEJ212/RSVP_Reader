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
    emptyTitle: "No library directory connected yet",
    emptyDescription:
      "Connect a folder with your .epub files in Phase 1 to browse books, track reading progress, and customize covers.",
    statusNew: "New",
    statusReading: "Reading",
    statusCompleted: "Completed",
  },
  reader: {
    title: "EPUB Reader",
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
  },
  runtime: {
    tauriConnected: "Tauri Rust backend connected",
    browserPreview: "Browser dev preview (mock backend)",
  },
} as const;

type DeepStringRecord<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringRecord<T[K]>;
};

export type TranslationDictionary = DeepStringRecord<typeof en>;
