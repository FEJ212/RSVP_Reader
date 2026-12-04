import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Library, Settings, Zap } from "lucide-react";
import { LibraryView } from "./components/LibraryView";
import { ReaderView } from "./components/ReaderView";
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
  type StartupBehavior,
  type WordAnchor,
} from "./domain/types";
import { I18nProvider, useI18n } from "./i18n";
import {
  addBrowserPreviewEpubFile,
  checkBackendHealth,
  clearBookCover,
  getLibraryOverview,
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

function AppContent({
  overview,
  settings,
  activeBook,
  highlightedAnchor,
  rsvpSelectedWordText,
  busy,
  error,
  health,
  activeTab,
  setActiveTab,
  onUpdateSettings,
  onUpdateReaderSettings,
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
  onSaveProgress,
  onSelectWordForRsvp,
}: {
  overview: LibraryOverview | null;
  settings: AppSettings;
  activeBook: LibraryBookView | null;
  highlightedAnchor: WordAnchor | null;
  rsvpSelectedWordText: string | null;
  busy: boolean;
  error: string | null;
  health: HealthCheckResult | null;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onUpdateSettings: (next: AppSettings) => void;
  onUpdateReaderSettings: (next: ReaderSettings) => void;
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
  onSaveProgress: (
    sha256: string,
    anchor: WordAnchor,
    reachedEnd: boolean
  ) => Promise<void>;
  onSelectWordForRsvp: (
    anchor: WordAnchor,
    tokens: ChapterWordToken[],
    startImmediately: boolean
  ) => void;
}) {
  const { t, language, setLanguage } = useI18n();

  const setTheme = (theme: AppTheme) =>
    onUpdateSettings({ ...settings, theme });
  const setReaderMode = (viewMode: ReaderViewMode) =>
    onUpdateSettings({
      ...settings,
      reader: { ...settings.reader, viewMode },
    });
  const setStartup = (startupBehavior: StartupBehavior) =>
    onUpdateSettings({ ...settings, startupBehavior });
  const setWpm = (wpm: number) =>
    onUpdateSettings({
      ...settings,
      rsvp: { ...settings.rsvp, wpm },
    });

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-badge" aria-hidden="true">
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
          />
        )}

        {activeTab === "reader" && (
          <ReaderView
            book={activeBook}
            readerSettings={settings.reader}
            highlightedAnchor={highlightedAnchor}
            onBackToLibrary={() => setActiveTab("library")}
            onUpdateReaderSettings={onUpdateReaderSettings}
            onSaveProgress={onSaveProgress}
            onSelectWordForRsvp={onSelectWordForRsvp}
          />
        )}

        {activeTab === "rsvp" && (
          <section className="card">
            <h1>{t.rsvp.title}</h1>
            {activeBook && rsvpSelectedWordText && (
              <p>
                <strong>{activeBook.title}</strong> — {t.reader.selectedWordLabel}:{" "}
                <strong>„{rsvpSelectedWordText}“</strong>
              </p>
            )}
            <p className="muted">{t.rsvp.placeholder}</p>
          </section>
        )}

        {activeTab === "settings" && (
          <section className="card">
            <h1>{t.settings.title}</h1>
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
                <label>{t.settings.languageLabel}</label>
                <div className="segmented">
                  <button
                    type="button"
                    className={language === "en" ? "active" : ""}
                    onClick={() => setLanguage("en")}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    className={language === "cs" ? "active" : ""}
                    onClick={() => setLanguage("cs")}
                  >
                    Čeština
                  </button>
                </div>
              </div>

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
                  onChange={(e) => setWpm(Number(e.target.value))}
                />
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
  const [rsvpSelectedWordText, setRsvpSelectedWordText] = useState<
    string | null
  >(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("library");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const startupHandledRef = useRef(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme);
    document.documentElement.setAttribute("lang", settings.language);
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

  const handleSelectWordForRsvp = useCallback(
    (
      anchor: WordAnchor,
      tokens: ChapterWordToken[],
      startImmediately: boolean
    ) => {
      setHighlightedAnchor(anchor);
      setRsvpSelectedWordText(tokens[anchor.wordIndex]?.text ?? null);
      if (startImmediately) {
        setActiveTab("rsvp");
      }
    },
    []
  );

  const activeBook =
    overview?.books.find((b) => b.sha256 === activeBookSha) ?? null;

  return (
    <I18nProvider language={settings.language} setLanguage={handleSetLanguage}>
      <AppContent
        overview={overview}
        settings={settings}
        activeBook={activeBook}
        highlightedAnchor={highlightedAnchor}
        rsvpSelectedWordText={rsvpSelectedWordText}
        busy={busy}
        error={error}
        health={health}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onUpdateSettings={handleUpdateSettings}
        onUpdateReaderSettings={handleUpdateReaderSettings}
        onConnectFolder={() => runAction(() => pickAndSetLibraryDirectory())}
        onRescan={() => runAction(() => rescanLibrary())}
        onAddEpubTauri={() => runAction(() => pickAndAddEpubFile())}
        onAddEpubBrowserFile={(file) =>
          runAction(() => addBrowserPreviewEpubFile(file))
        }
        onOpenBook={(book) => {
          setActiveBookSha(book.sha256);
          setHighlightedAnchor(book.progress?.anchor ?? null);
          setRsvpSelectedWordText(null);
          setActiveTab("reader");
        }}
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
        onSaveProgress={handleSaveProgress}
        onSelectWordForRsvp={handleSelectWordForRsvp}
      />
    </I18nProvider>
  );
}

export default App;
