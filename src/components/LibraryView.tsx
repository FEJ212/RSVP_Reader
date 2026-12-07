import { useMemo, useRef, useState } from "react";
import {
  BookOpen,
  FilePlus2,
  FolderOpen,
  Pencil,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  countBooksByStatus,
  filterBooks,
  groupBooksByStatus,
} from "../domain/libraryFilters";
import type {
  BookFilter,
  BookStatus,
  LibraryBookView,
  LibraryOverview,
} from "../domain/types";
import { useI18n } from "../i18n";
import { isTauriRuntime } from "../services/backend";
import { MetadataModal } from "./MetadataModal";

function getBookFormatBadge(relativePath: string): string {
  const lower = relativePath.toLowerCase();
  if (lower.endsWith(".fb2.zip") || lower.endsWith(".fb2")) return "FB2";
  if (lower.endsWith(".epub")) return "EPUB";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "MD";
  if (lower.endsWith(".txt")) return "TXT";
  if (lower.endsWith(".docx")) return "DOCX";
  if (lower.endsWith(".odt")) return "ODT";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "HTML";
  return "DOC";
}

interface LibraryViewProps {
  overview: LibraryOverview | null;
  busy: boolean;
  error: string | null;
  rescanNotice: string | null;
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
}

export function LibraryView({
  overview,
  busy,
  error,
  rescanNotice,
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
}: LibraryViewProps) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<BookFilter>("all");
  const [query, setQuery] = useState("");
  const [editingSha, setEditingSha] = useState<string | null>(null);
  const epubInputRef = useRef<HTMLInputElement | null>(null);

  const books = overview?.books ?? [];
  const counts = useMemo(() => countBooksByStatus(books), [books]);
  const visibleBooks = useMemo(
    () => filterBooks(books, filter, query),
    [books, filter, query]
  );

  const groupedSections = useMemo(
    () => groupBooksByStatus(visibleBooks),
    [visibleBooks]
  );

  const sectionLabel = (status: BookStatus) => {
    if (status === "reading") return t.library.sectionReading;
    if (status === "completed") return t.library.sectionCompleted;
    return t.library.sectionNew;
  };

  const editingBook = useMemo(
    () => books.find((b) => b.sha256 === editingSha) ?? null,
    [books, editingSha]
  );

  const handleAddEpubClick = async () => {
    if (isTauriRuntime()) {
      await onAddEpubTauri();
    } else {
      epubInputRef.current?.click();
    }
  };

  const handleBrowserEpubInput = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      await onAddEpubBrowserFile(file);
    }
  };

  const statusLabel = (status: BookStatus) => {
    switch (status) {
      case "new":
        return t.library.statusNew;
      case "reading":
        return t.library.statusReading;
      case "completed":
        return t.library.statusCompleted;
    }
  };

  const primaryActionLabel = (status: BookStatus) => {
    switch (status) {
      case "reading":
        return t.library.continueReading;
      case "completed":
        return t.library.readAgain;
      case "new":
        return t.library.openBook;
    }
  };

  return (
    <div className="library-container">
      <section className="card library-toolbar">
        <div className="library-toolbar-top">
          <div>
            <h1 className="page-title">{t.library.title}</h1>
            <div className="folder-meta">
              <span className="muted small">
                {t.library.connectedFolder}:{" "}
              </span>
              <code className="folder-path">
                {overview?.libraryDirectory ?? t.library.noFolderConnected}
              </code>
            </div>
          </div>

          <div className="button-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void onConnectFolder()}
              disabled={busy}
            >
              <FolderOpen size={16} />
              {overview?.libraryDirectory
                ? t.library.changeFolder
                : t.library.connectFolder}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleAddEpubClick()}
              disabled={busy}
            >
              <FilePlus2 size={16} />
              {t.library.addEpub}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void onRescan()}
              disabled={busy}
              aria-label={t.library.rescan}
              title={t.library.rescan}
            >
              <RefreshCw size={16} className={busy ? "spin" : ""} />
              {t.library.rescan}
            </button>
            <input
              ref={epubInputRef}
              type="file"
              accept=".epub,.txt,.md,.markdown,.fb2,.fb2.zip,.docx,.odt,.html,.htm,application/epub+zip,text/plain,text/markdown,text/html,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text"
              className="sr-only"
              onChange={(e) => void handleBrowserEpubInput(e)}
            />
          </div>
        </div>

        <div className="library-toolbar-filters">
          <div className="filter-pills" role="tablist">
            {(
              [
                ["all", t.library.filterAll, counts.all],
                ["reading", t.library.filterReading, counts.reading],
                ["new", t.library.filterNew, counts.new],
                ["completed", t.library.filterCompleted, counts.completed],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={`pill ${filter === key ? "active" : ""}`}
                onClick={() => setFilter(key)}
              >
                <span>{label}</span>
                <span className="pill-count">{count}</span>
              </button>
            ))}
          </div>

          <div className="search-box">
            <Search size={15} className="search-icon" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.library.searchPlaceholder}
              aria-label={t.library.searchPlaceholder}
            />
          </div>
        </div>

        {rescanNotice && (
          <div className="alert alert-success" role="status">
            {rescanNotice}
          </div>
        )}
        {error && <div className="alert alert-error">{error}</div>}
        {overview && overview.skippedFiles.length > 0 && (
          <div className="alert alert-warn">
            <strong>{t.library.skippedWarning}</strong>
            <ul>
              {overview.skippedFiles.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {books.length === 0 ? (
        <section className="card empty-state">
          <h2>{t.library.emptyTitle}</h2>
          <p className="muted">{t.library.emptyDescription}</p>
        </section>
      ) : visibleBooks.length === 0 ? (
        <section className="card empty-state">
          <p className="muted">{t.library.noMatches}</p>
        </section>
      ) : (
        <div className="library-sections">
          {groupedSections.map((group, groupIdx) => (
            <div key={group.status} className="library-section-wrapper">
              {groupIdx > 0 && (
                <hr className="library-section-divider" aria-hidden="true" />
              )}
              <section
                className="library-section"
                aria-labelledby={`library-section-${group.status}`}
              >
                <div className="library-section-header">
                  <span
                    className={`library-section-dot status-dot-${group.status}`}
                    aria-hidden="true"
                  />
                  <h2
                    id={`library-section-${group.status}`}
                    className="library-section-title"
                  >
                    {sectionLabel(group.status)}
                  </h2>
                  <span className="library-section-count">
                    {group.books.length}
                  </span>
                </div>

                <div className="book-grid">
                  {group.books.map((book) => (
                    <article key={book.sha256} className="book-card">
                      <button
                        type="button"
                        className="book-cover book-cover-trigger"
                        onClick={() => onOpenBook(book)}
                        aria-label={`${primaryActionLabel(book.status)}: ${book.title}`}
                        title={`${primaryActionLabel(book.status)}: ${book.title}`}
                      >
                        {book.coverDataUrl ? (
                          <img
                            src={book.coverDataUrl}
                            alt={book.title}
                            loading="lazy"
                          />
                        ) : (
                          <div className="cover-fallback">
                            <span className="cover-fallback-title">
                              {book.title}
                            </span>
                            <span className="cover-fallback-badge">
                              {t.library.noCoverBadge}
                            </span>
                          </div>
                        )}
                        <span className={`status-badge status-${book.status}`}>
                          {statusLabel(book.status)}
                        </span>
                        <span className="format-badge">
                          {getBookFormatBadge(book.relativePath)}
                        </span>
                      </button>

                      <div className="book-info">
                        <div className="book-title-row">
                          <h3 className="book-title" title={book.title}>
                            {book.title}
                          </h3>
                          {(book.hasCustomTitle ||
                            book.hasCustomAuthor ||
                            book.hasCustomCover) && (
                            <span className="custom-tag">
                              {t.library.customBadge}
                            </span>
                          )}
                        </div>
                        <p className="book-author" title={book.author}>
                          {book.author}
                        </p>
                        <p className="muted tiny">
                          {book.totalWords.toLocaleString()}{" "}
                          {t.library.wordsLabel}
                        </p>

                        {book.status === "reading" && (
                          <div className="progress-block">
                            <div
                              className="progress-track"
                              role="progressbar"
                              aria-valuenow={Math.round(book.percentage)}
                              aria-valuemin={0}
                              aria-valuemax={100}
                            >
                              <div
                                className="progress-fill"
                                style={{
                                  width: `${Math.min(100, book.percentage)}%`,
                                }}
                              />
                            </div>
                            <span className="progress-label">
                              {Math.round(book.percentage)}%
                            </span>
                          </div>
                        )}

                        <div className="book-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => onOpenBook(book)}
                          >
                            <BookOpen size={14} />
                            {primaryActionLabel(book.status)}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditingSha(book.sha256)}
                            aria-label={t.library.editMetadata}
                            title={t.library.editMetadata}
                          >
                            <Pencil size={14} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          ))}
        </div>
      )}

      {editingBook && (
        <MetadataModal
          book={editingBook}
          busy={busy}
          onClose={() => setEditingSha(null)}
          onSaveMetadata={onSaveMetadata}
          onUploadCoverTauri={onUploadCoverTauri}
          onUploadCoverFile={onUploadCoverFile}
          onClearCover={onClearCover}
          onChangeStatus={onChangeStatus}
          onDeleteBook={onDeleteBook}
        />
      )}
    </div>
  );
}
