import { useEffect, useState } from "react";
import { BookOpen, Library, Settings, Zap } from "lucide-react";
import {
  DEFAULT_SETTINGS,
  type AppLanguage,
  type AppSettings,
  type AppTheme,
  type ReaderViewMode,
  type StartupBehavior,
} from "./domain/types";
import { I18nProvider, useI18n } from "./i18n";
import {
  checkBackendHealth,
  type HealthCheckResult,
} from "./services/backend";

type ActiveTab = "library" | "reader" | "rsvp" | "settings";

function AppContent({
  settings,
  onUpdateSettings,
  health,
}: {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  health: HealthCheckResult | null;
}) {
  const { t, language, setLanguage } = useI18n();
  const [activeTab, setActiveTab] = useState<ActiveTab>("library");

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
          <section className="card">
            <h1>{t.library.title}</h1>
            <h2>{t.library.emptyTitle}</h2>
            <p className="muted">{t.library.emptyDescription}</p>
          </section>
        )}

        {activeTab === "reader" && (
          <section className="card">
            <h1>{t.reader.title}</h1>
            <p className="muted">{t.reader.placeholder}</p>
          </section>
        )}

        {activeTab === "rsvp" && (
          <section className="card">
            <h1>{t.rsvp.title}</h1>
            <p className="muted">{t.rsvp.placeholder}</p>
          </section>
        )}

        {activeTab === "settings" && (
          <section className="card">
            <h1>{t.settings.title}</h1>
            <div className="settings-grid">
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
                  {t.settings.rsvpWpmLabel}: <strong>{settings.rsvp.wpm}</strong>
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
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [health, setHealth] = useState<HealthCheckResult | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme);
    document.documentElement.setAttribute("lang", settings.language);
  }, [settings.theme, settings.language]);

  useEffect(() => {
    let active = true;
    void checkBackendHealth().then((res) => {
      if (active) setHealth(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSetLanguage = (language: AppLanguage) => {
    setSettings((prev) => ({ ...prev, language }));
  };

  return (
    <I18nProvider language={settings.language} setLanguage={handleSetLanguage}>
      <AppContent
        settings={settings}
        onUpdateSettings={setSettings}
        health={health}
      />
    </I18nProvider>
  );
}

export default App;
