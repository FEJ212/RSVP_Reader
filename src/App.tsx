import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Library, Settings, Zap } from "lucide-react";
import { FolderSetupModal } from "./components/FolderSetupModal";
import { LibraryView } from "./components/LibraryView";
import { ReaderView } from "./components/ReaderView";
import { RsvpView } from "./components/RsvpView";
import type { ChapterWordToken } from "./domain/chapterTokenizer";
import {
  DEFAULT_SETTINGS,
  type AppLanguage,
  type AppSettings,
  type AppTheme,
  type BookStatus,
  type LibraryBookView,
  type LibraryOverview,
  type ReaderSettings,
  type ReaderViewMode,
  type RsvpSettings,
  type StartupBehavior,
  type WordAnchor,
} from "./domain/types";
import { I18nProvider, useI18n } from "./i18n";
import {
  addBrowserPreviewEpubFile,
  checkBackendHealth,
  clearBookCover,
  deleteBook,
  getLibraryOverview,
  isTauriRuntime,
  pickAndAddEpubFile,
  pickAndSetBookCover,
  pickAndSetLibraryDirectory,
  rescanLibrary,
  saveAppSettings,
  setBookStatus,
  setBrowserPreviewBookCover,
  updateBookMetadata,
  updateReadingProgress,
  type HealthCheckResult,
} from "./services/backend";

type ActiveTab = "library" | "reader" | "rsvp" | "settings";

const ORP_COLOR_PRESETS = ["#c83e2b", "#c26a19", "#2b6cb0", "#2e7d52", "#6b46c1"];

const READER_FONT_OPTIONS = [
  { key: "sans", value: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' },
  { key: "serif", value: 'Georgia, "Iowan Old Style", "Palatino Linotype", serif' },
  { key: "mono", value: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace' },
] as const;

function AppContent({
  overview,
  settings,
  activeBook,
  highlightedAnchor,
  rsvpAutoStart,
  requestPickWordInReader,
  busy,
  error,
  rescanNotice,
  health,
  activeTab,
  setActiveTab,
  onConsumePickWordInReader,
  onUpdateSettings,
  onUpdateReaderSettings,
  onUpdateRsvpSettings,
  onConnectFolder,
  onRescan,
  onAddEpubTauri,
  onAddEpubBrowserFile,
  onOpenBook,
  onSaveMetadata,
  onUploadCoverTauri,
  onUploadCoverFile,
  onClearCover,
  onChangeStatus,
  onDeleteBook,
  onSaveProgress,
  onFinishBook,
  onSelectWordForRsvp,
  onExitRsvpToReader,
  onPickWordFromRsvp,
}: {
  overview: LibraryOverview | null;
  settings: AppSettings;
  activeBook: LibraryBookView | null;
  highlightedAnchor: WordAnchor | null;
  rsvpAutoStart: boolean;
  requestPickWordInReader: boolean;
  busy: boolean;
  error: string | null;
  rescanNotice: string | null;
  health: HealthCheckResult | null;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onConsumePickWordInReader: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onUpdateReaderSettings: (next: ReaderSettings) => void;
  onUpdateRsvpSettings: (next: RsvpSettings) => void;
  onConnectFolder: () => Promise<void>;
  onRescan: () => Promise<void>;
  onAddEpubTauri: () => Promise<void>;
  onAddEpubBrowserFile: (file: File) => Promise<void>;
  onOpenBook: (book: LibraryBookView) => void;
  onSaveMetadata: (
    sha256: string,
    title: string,
    author: string,
    resetToEpub: boolean
  ) => Promise<void>;
  onUploadCoverTauri: (sha256: string) => Promise<void>;
  onUploadCoverFile: (sha256: string, file: File) => Promise<void>;
  onClearCover: (sha256: string) => Promise<void>;
  onChangeStatus: (sha256: string, status: BookStatus) => Promise<void>;
  onDeleteBook: (sha256: string) => Promise<void>;
  onSaveProgress: (
    sha256: string,
    anchor: WordAnchor,
    reachedEnd: boolean
  ) => Promise<void>;
  onFinishBook: (sha256: string, anchor: WordAnchor) => Promise<void>;
  onSelectWordForRsvp: (
    anchor: WordAnchor,
    tokens: ChapterWordToken[],
    startImmediately: boolean
  ) => void;
  onExitRsvpToReader: (lastAnchor: WordAnchor) => void;
  onPickWordFromRsvp: () => void;
}) {
  const { t, resolvedLanguage, activeLocales, setLanguage } = useI18n();

  const setTheme = (theme: AppTheme) =>
    onUpdateSettings({ ...settings, theme });
  const setReaderMode = (viewMode: ReaderViewMode) =>
    onUpdateReaderSettings({ ...settings.reader, viewMode });
  const setStartup = (startupBehavior: StartupBehavior) =>
    onUpdateSettings({ ...settings, startupBehavior });

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            R
          </span>
          <span>{t.appName}</span>
        </div>

        <nav className="nav-tabs" aria-label="Main navigation">
          <button
            type="button"
            className={`nav-button ${activeTab === "library" ? "active" : ""}`}
            onClick={() => setActiveTab("library")}
          >
            <Library size={16} />
            {t.nav.library}
          </button>
          <button
            type="button"
            className={`nav-button ${activeTab === "reader" ? "active" : ""}`}
            onClick={() => setActiveTab("reader")}
          >
            <BookOpen size={16} />
            {t.nav.reader}
          </button>
          <button
            type="button"
            className={`nav-button ${activeTab === "rsvp" ? "active" : ""}`}
            onClick={() => setActiveTab("rsvp")}
          >
            <Zap size={16} />
            {t.nav.rsvp}
          </button>
          <button
            type="button"
            className={`nav-button ${activeTab === "settings" ? "active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            <Settings size={16} />
            {t.nav.settings}
          </button>
        </nav>
      </header>

      <main className="app-main">
        {activeTab === "library" && (
          <LibraryView
            overview={overview}
            busy={busy}
            error={error}
            rescanNotice={rescanNotice}
            onConnectFolder={onConnectFolder}
            onRescan={onRescan}
            onAddEpubTauri={onAddEpubTauri}
            onAddEpubBrowserFile={onAddEpubBrowserFile}
            onOpenBook={onOpenBook}
            onSaveMetadata={onSaveMetadata}
            onUploadCoverTauri={onUploadCoverTauri}
            onUploadCoverFile={onUploadCoverFile}
            onClearCover={onClearCover}
            onChangeStatus={onChangeStatus}
            onDeleteBook={onDeleteBook}
          />
        )}

        {activeTab === "reader" && (
          <ReaderView
            book={activeBook}
            readerSettings={settings.reader}
            highlightedAnchor={highlightedAnchor}
            startInPickWordMode={requestPickWordInReader}
            onConsumePickWordMode={onConsumePickWordInReader}
            onBackToLibrary={() => setActiveTab("library")}
            onUpdateReaderSettings={onUpdateReaderSettings}
            onSaveProgress={onSaveProgress}
            onFinishBook={onFinishBook}
            onSelectWordForRsvp={onSelectWordForRsvp}
          />
        )}

        {activeTab === "rsvp" && (
          <RsvpView
            book={activeBook}
            initialAnchor={highlightedAnchor}
            autoStart={rsvpAutoStart}
            rsvpSettings={settings.rsvp}
            onUpdateRsvpSettings={onUpdateRsvpSettings}
            onSaveProgress={onSaveProgress}
            onExitToReader={onExitRsvpToReader}
            onPickWordInReader={onPickWordFromRsvp}
            onBackToLibrary={() => setActiveTab("library")}
          />
        )}

        {activeTab === "settings" && (
          <section className="card">
            <h1>{t.settings.title}</h1>

            <div className="settings-section-title">{t.settings.sectionGeneral}</div>
            <div className="settings-grid">
              <div className="setting-row">
                <label>{t.settings.libraryDirLabel}</label>
                <div className="button-row">
                  <code className="folder-path">
                    {overview?.libraryDirectory ?? t.library.noFolderConnected}
                  </code>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void onConnectFolder()}
                    disabled={busy}
                  >
                    {t.library.changeFolder}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <label>{t.settings.themeLabel}</label>
                <div className="segmented">
                  <button
                    type="button"
                    className={settings.theme === "system" ? "active" : ""}
                    onClick={() => setTheme("system")}
                  >
                    {t.settings.themeSystem}
                  </button>
                  <button
                    type="button"
                    className={settings.theme === "light" ? "active" : ""}
                    onClick={() => setTheme("light")}
                  >
                    {t.settings.themeLight}
                  </button>
                  <button
                    type="button"
                    className={settings.theme === "dark" ? "active" : ""}
                    onClick={() => setTheme("dark")}
                  >
                    {t.settings.themeDark}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <label htmlFor="language-select">{t.settings.languageLabel}</label>
                <select
                  id="language-select"
                  className="setting-select"
                  value={resolvedLanguage}
                  onChange={(e) => setLanguage(e.target.value as AppLanguage)}
                >
                  {activeLocales.map((locale) => (
                    <option key={locale.code} value={locale.code}>
                      {locale.nativeName} ({locale.code.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="setting-row">
                <label>{t.settings.startupLabel}</label>
                <div className="segmented">
                  <button
                    type="button"
                    className={
                      settings.startupBehavior === "home" ? "active" : ""
                    }
                    onClick={() => setStartup("home")}
                  >
                    {t.settings.startupHome}
                  </button>
                  <button
                    type="button"
                    className={
                      settings.startupBehavior === "resume" ? "active" : ""
                    }
                    onClick={() => setStartup("resume")}
                  >
                    {t.settings.startupResume}
                  </button>
                </div>
              </div>
            </div>

            <div className="settings-section-title">{t.settings.sectionReader}</div>
            <div className="settings-grid">
              <div className="setting-row">
                <label>{t.settings.readerModeLabel}</label>
                <div className="segmented">
                  <button
                    type="button"
                    className={
                      settings.reader.viewMode === "scroll" ? "active" : ""
                    }
                    onClick={() => setReaderMode("scroll")}
                  >
                    {t.settings.readerModeScroll}
                  </button>
                  <button
                    type="button"
                    className={
                      settings.reader.viewMode === "paginated" ? "active" : ""
                    }
                    onClick={() => setReaderMode("paginated")}
                  >
                    {t.settings.readerModePaginated}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <label>{t.settings.readerFontLabel}</label>
                <div className="segmented">
                  {READER_FONT_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={
                        settings.reader.fontFamily === opt.value ? "active" : ""
                      }
                      onClick={() =>
                        onUpdateReaderSettings({
                          ...settings.reader,
                          fontFamily: opt.value,
                        })
                      }
                    >
                      {opt.key === "sans"
                        ? t.settings.fontSans
                        : opt.key === "serif"
                          ? t.settings.fontSerif
                          : t.settings.fontMono}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <label htmlFor="reader-font-size">
                  {t.settings.readerFontSizeLabel}:{" "}
                  <strong>{settings.reader.fontSizePx}px</strong>
                </label>
                <input
                  id="reader-font-size"
                  type="range"
                  min={14}
                  max={28}
                  step={1}
                  value={settings.reader.fontSizePx}
                  onChange={(e) =>
                    onUpdateReaderSettings({
                      ...settings.reader,
                      fontSizePx: Number(e.target.value),
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <label htmlFor="reader-line-height">
                  {t.settings.readerLineHeightLabel}:{" "}
                  <strong>{settings.reader.lineHeight.toFixed(2)}</strong>
                </label>
                <input
                  id="reader-line-height"
                  type="range"
                  min={1.3}
                  max={2.1}
                  step={0.05}
                  value={settings.reader.lineHeight}
                  onChange={(e) =>
                    onUpdateReaderSettings({
                      ...settings.reader,
                      lineHeight: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>

            <div className="settings-section-title">{t.settings.sectionRsvp}</div>
            <div className="settings-grid">

              <div className="setting-row">
                <label htmlFor="wpm-range">
                  {t.settings.rsvpWpmLabel}:{" "}
                  <strong>{settings.rsvp.wpm}</strong>
                </label>
                <input
                  id="wpm-range"
                  type="range"
                  min={100}
                  max={1000}
                  step={10}
                  value={settings.rsvp.wpm}
                  onChange={(e) =>
                    onUpdateRsvpSettings({
                      ...settings.rsvp,
                      wpm: Number(e.target.value),
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <label htmlFor="rsvp-font-range">
                  {t.settings.rsvpFontSizeLabel}:{" "}
                  <strong>{settings.rsvp.fontSizePx}px</strong>
                </label>
                <input
                  id="rsvp-font-range"
                  type="range"
                  min={28}
                  max={76}
                  step={2}
                  value={settings.rsvp.fontSizePx}
                  onChange={(e) =>
                    onUpdateRsvpSettings({
                      ...settings.rsvp,
                      fontSizePx: Number(e.target.value),
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <label>{t.settings.rsvpOrpColorLabel}</label>
                <div className="color-swatches">
                  {ORP_COLOR_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`color-swatch ${
                        settings.rsvp.orpColor === hex ? "active" : ""
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={hex}
                      onClick={() =>
                        onUpdateRsvpSettings({ ...settings.rsvp, orpColor: hex })
                      }
                    />
                  ))}
                  <input
                    type="color"
                    value={settings.rsvp.orpColor}
                    onChange={(e) =>
                      onUpdateRsvpSettings({
                        ...settings.rsvp,
                        orpColor: e.target.value,
                      })
                    }
                    aria-label={t.settings.rsvpOrpColorLabel}
                  />
                </div>
              </div>

              <div className="setting-row">
                <label>{t.settings.rsvpReticleLabel}</label>
                <div className="segmented">
                  <button
                    type="button"
                    className={settings.rsvp.showReticle ? "active" : ""}
                    onClick={() =>
                      onUpdateRsvpSettings({
                        ...settings.rsvp,
                        showReticle: true,
                      })
                    }
                  >
                    {t.settings.enabled}
                  </button>
                  <button
                    type="button"
                    className={!settings.rsvp.showReticle ? "active" : ""}
                    onClick={() =>
                      onUpdateRsvpSettings({
                        ...settings.rsvp,
                        showReticle: false,
                      })
                    }
                  >
                    {t.settings.disabled}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <label htmlFor="punct-pause-range">
                  {t.settings.rsvpPunctuationPauseLabel}:{" "}
                  <strong>
                    {settings.rsvp.punctuationPauseFactor.toFixed(1)}×
                  </strong>
                </label>
                <input
                  id="punct-pause-range"
                  type="range"
                  min={1.0}
                  max={2.8}
                  step={0.1}
                  value={settings.rsvp.punctuationPauseFactor}
                  onChange={(e) =>
                    onUpdateRsvpSettings({
                      ...settings.rsvp,
                      punctuationPauseFactor: Number(e.target.value),
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <label htmlFor="long-word-range">
                  {t.settings.rsvpLongWordPauseLabel}:{" "}
                  <strong>
                    {settings.rsvp.longWordPauseFactor.toFixed(1)}×
                  </strong>
                </label>
                <input
                  id="long-word-range"
                  type="range"
                  min={1.0}
                  max={2.0}
                  step={0.1}
                  value={settings.rsvp.longWordPauseFactor}
                  onChange={(e) =>
                    onUpdateRsvpSettings({
                      ...settings.rsvp,
                      longWordPauseFactor: Number(e.target.value),
                    })
                  }
                />
              </div>

              <div className="setting-row">
                <label>{t.settings.rsvpRampUpLabel}</label>
                <div className="segmented">
                  <button
                    type="button"
                    className={settings.rsvp.rampUpEnabled ? "active" : ""}
                    onClick={() =>
                      onUpdateRsvpSettings({
                        ...settings.rsvp,
                        rampUpEnabled: true,
                      })
                    }
                  >
                    {t.settings.enabled}
                  </button>
                  <button
                    type="button"
                    className={!settings.rsvp.rampUpEnabled ? "active" : ""}
                    onClick={() =>
                      onUpdateRsvpSettings({
                        ...settings.rsvp,
                        rampUpEnabled: false,
                      })
                    }
                  >
                    {t.settings.disabled}
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <label>{t.settings.rsvpAutoPauseLabel}</label>
                <div className="segmented">
                  <button
                    type="button"
                    className={settings.rsvp.autoPauseOnBlur ? "active" : ""}
                    onClick={() =>
                      onUpdateRsvpSettings({
                        ...settings.rsvp,
                        autoPauseOnBlur: true,
                      })
                    }
                  >
                    {t.settings.enabled}
                  </button>
                  <button
                    type="button"
                    className={!settings.rsvp.autoPauseOnBlur ? "active" : ""}
                    onClick={() =>
                      onUpdateRsvpSettings({
                        ...settings.rsvp,
                        autoPauseOnBlur: false,
                      })
                    }
                  >
                    {t.settings.disabled}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="status-bar">
        <span>{t.tagline}</span>
        <span>
          {health?.runtime === "tauri"
            ? t.runtime.tauriConnected
            : t.runtime.browserPreview}
        </span>
      </footer>
    </div>
  );
}

export function App() {
  const [overview, setOverview] = useState<LibraryOverview | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeBookSha, setActiveBookSha] = useState<string | null>(null);
  const [highlightedAnchor, setHighlightedAnchor] =
    useState<WordAnchor | null>(null);
  const [rsvpAutoStart, setRsvpAutoStart] = useState(false);
  const [requestPickWordInReader, setRequestPickWordInReader] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("library");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rescanNotice, setRescanNotice] = useState<string | null>(null);
  const [showFolderSetup, setShowFolderSetup] = useState(false);
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const startupHandledRef = useRef(false);
  const rescanNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const resolveEffectiveTheme = (pref: AppTheme): "light" | "dark" => {
      if (pref === "light" || pref === "dark") return pref;
      if (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function"
      ) {
        return window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
      }
      return "light";
    };

    const applyTheme = () => {
      document.documentElement.setAttribute(
        "data-theme",
        resolveEffectiveTheme(settings.theme)
      );
    };

    applyTheme();
    document.documentElement.setAttribute("lang", settings.language);

    if (
      settings.theme !== "system" ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = () => applyTheme();
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", handleMediaChange);
      return () => mediaQuery.removeEventListener("change", handleMediaChange);
    }
    mediaQuery.addListener(handleMediaChange);
    return () => mediaQuery.removeListener(handleMediaChange);
  }, [settings.theme, settings.language]);

  useEffect(() => {
    let active = true;
    void checkBackendHealth().then((res) => {
      if (active) setHealth(res);
    });
    void getLibraryOverview()
      .then((data) => {
        if (!active) return;
        setOverview(data);
        setSettings(data.settings);

        if (
          !startupHandledRef.current &&
          isTauriRuntime() &&
          !data.libraryDirectory &&
          data.books.length === 0
        ) {
          setShowFolderSetup(true);
        }

        if (
          !startupHandledRef.current &&
          data.settings.startupBehavior === "resume" &&
          data.lastOpenedBookSha256
        ) {
          const lastBook = data.books.find(
            (b) => b.sha256 === data.lastOpenedBookSha256
          );
          if (lastBook) {
            setActiveBookSha(lastBook.sha256);
            setHighlightedAnchor(lastBook.progress?.anchor ?? null);
            setActiveTab("reader");
          }
        }
        startupHandledRef.current = true;
      })
      .catch((err: unknown) => {
        if (active) setError(String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const runAction = async (fn: () => Promise<LibraryOverview | null>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      if (next) {
        setOverview(next);
        if (next.libraryDirectory) {
          setShowFolderSetup(false);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    void saveAppSettings(next).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err));
    });
  }, []);

  const handleUpdateReaderSettings = useCallback(
    (nextReader: ReaderSettings) => {
      setSettings((prev) => {
        const next = { ...prev, reader: nextReader };
        void saveAppSettings(next).catch((err: unknown) => {
          setError(err instanceof Error ? err.message : String(err));
        });
        return next;
      });
    },
    []
  );

  const handleUpdateRsvpSettings = useCallback((nextRsvp: RsvpSettings) => {
    setSettings((prev) => {
      const next = { ...prev, rsvp: nextRsvp };
      void saveAppSettings(next).catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
      });
      return next;
    });
  }, []);

  const handleSetLanguage = (language: AppLanguage) => {
    handleUpdateSettings({ ...settings, language });
  };

  const handleSaveProgress = useCallback(
    async (sha256: string, anchor: WordAnchor, reachedEnd: boolean) => {
      try {
        const updated = await updateReadingProgress(sha256, anchor, reachedEnd);
        setOverview(updated);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    []
  );

  const handleFinishBook = useCallback(
    async (sha256: string, anchor: WordAnchor) => {
      try {
        const updated = await updateReadingProgress(sha256, anchor, true);
        setOverview(updated);
        setActiveTab("library");
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    []
  );

  const handleRescan = useCallback(async () => {
    setBusy(true);
    setError(null);
    setRescanNotice(null);
    const started = Date.now();
    try {
      const next = await rescanLibrary();
      const elapsed = Date.now() - started;
      if (elapsed < 400) {
        await new Promise((r) => window.setTimeout(r, 400 - elapsed));
      }
      setOverview(next);
      const count = next.books.length;
      const msg =
        settings.language === "cs"
          ? `Knihovna obnovena — ${count} knih aktuálních.`
          : `Library rescanned — ${count} books up to date.`;
      setRescanNotice(msg);
      if (rescanNoticeTimerRef.current !== null) {
        window.clearTimeout(rescanNoticeTimerRef.current);
      }
      rescanNoticeTimerRef.current = window.setTimeout(() => {
        setRescanNotice(null);
      }, 3200);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [settings.language]);

  const handleOpenBook = useCallback((book: LibraryBookView) => {
    setActiveBookSha(book.sha256);
    setRsvpAutoStart(false);

    if (book.status === "completed") {
      // "Read again" immediately switches Completed -> Reading from Chapter 1, word 0
      const startAnchor: WordAnchor = {
        spineIndex: 0,
        wordIndex: 0,
        charOffset: 0,
      };
      setHighlightedAnchor(startAnchor);
      setActiveTab("reader");
      void updateReadingProgress(book.sha256, startAnchor, false)
        .then((updated) => setOverview(updated))
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : String(err));
        });
      return;
    }

    setHighlightedAnchor(book.progress?.anchor ?? null);
    setActiveTab("reader");
  }, []);

  const handleSelectWordForRsvp = useCallback(
    (
      anchor: WordAnchor,
      _tokens: ChapterWordToken[],
      startImmediately: boolean
    ) => {
      setHighlightedAnchor(anchor);
      if (startImmediately) {
        setRsvpAutoStart(true);
        setActiveTab("rsvp");
      }
    },
    []
  );

  const handleExitRsvpToReader = useCallback((lastAnchor: WordAnchor) => {
    setRsvpAutoStart(false);
    setHighlightedAnchor(lastAnchor);
    setActiveTab("reader");
  }, []);

  const handlePickWordFromRsvp = useCallback(() => {
    setRsvpAutoStart(false);
    setRequestPickWordInReader(true);
    setActiveTab("reader");
  }, []);

  const activeBook =
    overview?.books.find((b) => b.sha256 === activeBookSha) ?? null;

  return (
    <I18nProvider language={settings.language} setLanguage={handleSetLanguage}>
      <AppContent
        overview={overview}
        settings={settings}
        activeBook={activeBook}
        highlightedAnchor={highlightedAnchor}
        rsvpAutoStart={rsvpAutoStart}
        requestPickWordInReader={requestPickWordInReader}
        busy={busy}
        error={error}
        rescanNotice={rescanNotice}
        health={health}
        activeTab={activeTab}
        setActiveTab={(tab) => {
          if (tab === "rsvp") {
            // While reading a book, pressing RSVP in navigation enters explicit word-pick mode
            // so normal reading never has accidental word selection taps.
            if (activeTab === "reader" && activeBook) {
              setRequestPickWordInReader(true);
              return;
            }
            setRsvpAutoStart(false);
          }
          setActiveTab(tab);
        }}
        onConsumePickWordInReader={() => setRequestPickWordInReader(false)}
        onUpdateSettings={handleUpdateSettings}
        onUpdateReaderSettings={handleUpdateReaderSettings}
        onUpdateRsvpSettings={handleUpdateRsvpSettings}
        onConnectFolder={() => runAction(() => pickAndSetLibraryDirectory())}
        onRescan={handleRescan}
        onAddEpubTauri={() => runAction(() => pickAndAddEpubFile())}
        onAddEpubBrowserFile={(file) =>
          runAction(() => addBrowserPreviewEpubFile(file))
        }
        onOpenBook={handleOpenBook}
        onSaveMetadata={(sha, title, author, reset) =>
          runAction(() => updateBookMetadata(sha, title, author, reset))
        }
        onUploadCoverTauri={(sha) => runAction(() => pickAndSetBookCover(sha))}
        onUploadCoverFile={(sha, file) =>
          runAction(() => setBrowserPreviewBookCover(sha, file))
        }
        onClearCover={(sha) => runAction(() => clearBookCover(sha))}
        onChangeStatus={(sha, status) =>
          runAction(() => setBookStatus(sha, status))
        }
        onDeleteBook={(sha) =>
          runAction(async () => {
            const updated = await deleteBook(sha);
            if (activeBookSha === sha) {
              setActiveBookSha(null);
              setHighlightedAnchor(null);
            }
            return updated;
          })
        }
        onSaveProgress={handleSaveProgress}
        onFinishBook={handleFinishBook}
        onSelectWordForRsvp={handleSelectWordForRsvp}
        onExitRsvpToReader={handleExitRsvpToReader}
        onPickWordFromRsvp={handlePickWordFromRsvp}
      />
      {showFolderSetup && (
        <FolderSetupModal
          busy={busy}
          error={error}
          onChooseFolder={() => runAction(() => pickAndSetLibraryDirectory())}
          onSkip={() => setShowFolderSetup(false)}
        />
      )}
    </I18nProvider>
  );
}

export default App;
