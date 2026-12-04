import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  List,
  Minus,
  Plus,
  ScrollText,
  Zap,
} from "lucide-react";
import {
  tokenizeSanitizedChapter,
  type ChapterWordToken,
} from "../domain/chapterTokenizer";
import type {
  BookStructureView,
  LibraryBookView,
  LoadedChapter,
  ReaderSettings,
  ReaderViewMode,
  WordAnchor,
} from "../domain/types";
import { useI18n } from "../i18n";
import { getBookChapter, getBookStructure } from "../services/backend";

interface ReaderViewProps {
  book: LibraryBookView | null;
  readerSettings: ReaderSettings;
  highlightedAnchor: WordAnchor | null;
  startInPickWordMode: boolean;
  onConsumePickWordMode: () => void;
  onBackToLibrary: () => void;
  onUpdateReaderSettings: (next: ReaderSettings) => void;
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
}

const PAGINATED_GAP_PX = 48;

export function ReaderView({
  book,
  readerSettings,
  highlightedAnchor,
  startInPickWordMode,
  onConsumePickWordMode,
  onBackToLibrary,
  onUpdateReaderSettings,
  onSaveProgress,
  onSelectWordForRsvp,
}: ReaderViewProps) {
  const { t } = useI18n();
  const [structure, setStructure] = useState<BookStructureView | null>(null);
  const [spineIndex, setSpineIndex] = useState<number>(0);
  const [chapter, setChapter] = useState<LoadedChapter | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tocOpen, setTocOpen] = useState(false);
  const [pickWordMode, setPickWordMode] = useState(false);
  const [selectedAnchor, setSelectedAnchor] = useState<WordAnchor | null>(null);

  // Pagination layout measurements
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const paginatedViewportRef = useRef<HTMLDivElement | null>(null);
  const paginatedContentRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(680);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const pendingScrollTargetRef = useRef<WordAnchor | null>(null);
  const progressTimerRef = useRef<number | null>(null);

  const tokenized = useMemo(() => {
    if (!chapter) return null;
    return tokenizeSanitizedChapter(chapter.spineIndex, chapter.sanitizedHtml);
  }, [chapter]);

  const effectiveHighlight = selectedAnchor ?? highlightedAnchor;

  // Load book structure when book changes
  useEffect(() => {
    if (!book) {
      setStructure(null);
      setChapter(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setPickWordMode(false);

    const initialAnchor = highlightedAnchor ?? book.progress?.anchor ?? null;
    const targetSpine = initialAnchor?.spineIndex ?? 0;
    pendingScrollTargetRef.current = initialAnchor;
    setSelectedAnchor(initialAnchor);

    void getBookStructure(book.sha256)
      .then((struct) => {
        if (!active) return;
        setStructure(struct);
        const clampedSpine = Math.min(
          targetSpine,
          Math.max(0, struct.chapters.length - 1)
        );
        setSpineIndex(clampedSpine);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.sha256]);

  // Activate pick-word mode when requested from RSVP view
  useEffect(() => {
    if (startInPickWordMode) {
      setPickWordMode(true);
      onConsumePickWordMode();
    }
  }, [startInPickWordMode, onConsumePickWordMode]);

  // React to external highlightedAnchor (e.g. returning from RSVP mode)
  useEffect(() => {
    if (!highlightedAnchor || !structure) return;
    pendingScrollTargetRef.current = highlightedAnchor;
    setSelectedAnchor(highlightedAnchor);
    if (highlightedAnchor.spineIndex !== spineIndex) {
      setSpineIndex(
        Math.min(
          highlightedAnchor.spineIndex,
          Math.max(0, structure.chapters.length - 1)
        )
      );
    }
  }, [highlightedAnchor, spineIndex, structure]);

  // Load chapter content when spineIndex or book changes
  useEffect(() => {
    if (!book || !structure) return;
    let active = true;
    setLoading(true);
    setError(null);
    setCurrentPage(0);

    void getBookChapter(book.sha256, spineIndex)
      .then((loaded) => {
        if (!active) return;
        setChapter(loaded);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [book, structure, spineIndex]);

  const scheduleProgressSave = useCallback(
    (anchor: WordAnchor, reachedEnd: boolean) => {
      if (!book) return;
      if (progressTimerRef.current !== null) {
        window.clearTimeout(progressTimerRef.current);
      }
      progressTimerRef.current = window.setTimeout(() => {
        void onSaveProgress(book.sha256, anchor, reachedEnd);
      }, 350);
    },
    [book, onSaveProgress]
  );

  useEffect(() => {
    return () => {
      if (progressTimerRef.current !== null) {
        window.clearTimeout(progressTimerRef.current);
      }
    };
  }, []);

  // Measure paginated viewport width & total pages
  const recomputePagination = useCallback(() => {
    if (readerSettings.viewMode !== "paginated") return;
    const viewport = paginatedViewportRef.current;
    const content = paginatedContentRef.current;
    if (!viewport || !content) return;

    const width = Math.max(280, Math.floor(viewport.clientWidth));
    setViewportWidth(width);

    requestAnimationFrame(() => {
      const stride = width + PAGINATED_GAP_PX;
      const pages = Math.max(
        1,
        Math.round((content.scrollWidth + PAGINATED_GAP_PX) / stride)
      );
      setTotalPages(pages);
      setCurrentPage((prev) => Math.min(prev, pages - 1));
    });
  }, [readerSettings.viewMode]);

  useEffect(() => {
    recomputePagination();
    if (readerSettings.viewMode !== "paginated") return;
    const viewport = paginatedViewportRef.current;
    if (!viewport || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => recomputePagination());
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [
    recomputePagination,
    readerSettings.viewMode,
    readerSettings.fontSizePx,
    tokenized?.annotatedHtml,
  ]);

  // Apply word highlight class & navigate to pending target anchor
  useEffect(() => {
    const host =
      readerSettings.viewMode === "paginated"
        ? paginatedContentRef.current
        : scrollContainerRef.current;
    if (!host || !tokenized) return;

    host
      .querySelectorAll(".rsvp-word.word-highlighted")
      .forEach((el) => el.classList.remove("word-highlighted"));

    if (effectiveHighlight && effectiveHighlight.spineIndex === spineIndex) {
      const targetEl = host.querySelector<HTMLElement>(
        `.rsvp-word[data-w="${effectiveHighlight.wordIndex}"]`
      );
      if (targetEl) {
        targetEl.classList.add("word-highlighted");
      }
    }

    const pending = pendingScrollTargetRef.current;
    if (pending && pending.spineIndex === spineIndex) {
      pendingScrollTargetRef.current = null;
      const targetEl = host.querySelector<HTMLElement>(
        `.rsvp-word[data-w="${pending.wordIndex}"]`
      );
      if (targetEl) {
        if (readerSettings.viewMode === "scroll") {
          targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        } else if (paginatedContentRef.current) {
          requestAnimationFrame(() => {
            const contentRect =
              paginatedContentRef.current?.getBoundingClientRect();
            const wordRect = targetEl.getBoundingClientRect();
            if (contentRect) {
              const stride = viewportWidth + PAGINATED_GAP_PX;
              const relX = wordRect.left - contentRect.left;
              const page = Math.max(0, Math.floor(relX / stride));
              setCurrentPage(page);
            }
          });
        }
      }
    }
  }, [
    tokenized,
    effectiveHighlight,
    spineIndex,
    readerSettings.viewMode,
    viewportWidth,
  ]);

  // Track scroll progress in Scroll mode
  const handleScrollProgress = useCallback(() => {
    if (readerSettings.viewMode !== "scroll" || !scrollContainerRef.current) {
      return;
    }
    if (!tokenized || !structure) return;

    const container = scrollContainerRef.current;
    const containerRect = container.getBoundingClientRect();
    const isLastChapter = spineIndex >= structure.chapters.length - 1;
    const atBottom =
      container.scrollTop + container.clientHeight >=
      container.scrollHeight - 24;

    if (isLastChapter && atBottom) {
      const lastToken = tokenized.tokens[tokenized.tokens.length - 1];
      scheduleProgressSave(
        {
          spineIndex,
          wordIndex: lastToken?.wordIndex ?? 0,
          charOffset: lastToken?.charOffset ?? 0,
        },
        true
      );
      return;
    }

    const words = container.querySelectorAll<HTMLElement>(".rsvp-word");
    for (const el of words) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom >= containerRect.top + 16) {
        const w = Number(el.dataset.w ?? 0);
        const token = tokenized.tokens[w];
        scheduleProgressSave(
          {
            spineIndex,
            wordIndex: w,
            charOffset: token?.charOffset ?? 0,
          },
          false
        );
        break;
      }
    }
  }, [
    readerSettings.viewMode,
    tokenized,
    structure,
    spineIndex,
    scheduleProgressSave,
  ]);

  // Track page progress in Paginated mode
  const savePaginatedPosition = useCallback(
    (pageIndex: number) => {
      if (!tokenized || !structure || !paginatedContentRef.current) return;
      const isLastChapter = spineIndex >= structure.chapters.length - 1;
      const isLastPage = pageIndex >= totalPages - 1;

      if (isLastChapter && isLastPage) {
        const lastToken = tokenized.tokens[tokenized.tokens.length - 1];
        scheduleProgressSave(
          {
            spineIndex,
            wordIndex: lastToken?.wordIndex ?? 0,
            charOffset: lastToken?.charOffset ?? 0,
          },
          true
        );
        return;
      }

      const stride = viewportWidth + PAGINATED_GAP_PX;
      const pageStartX = pageIndex * stride;
      const contentRect = paginatedContentRef.current.getBoundingClientRect();
      const words =
        paginatedContentRef.current.querySelectorAll<HTMLElement>(".rsvp-word");
      for (const el of words) {
        const relX = el.getBoundingClientRect().left - contentRect.left;
        if (relX >= pageStartX - 2) {
          const w = Number(el.dataset.w ?? 0);
          const token = tokenized.tokens[w];
          scheduleProgressSave(
            {
              spineIndex,
              wordIndex: w,
              charOffset: token?.charOffset ?? 0,
            },
            false
          );
          break;
        }
      }
    },
    [
      tokenized,
      structure,
      spineIndex,
      totalPages,
      viewportWidth,
      scheduleProgressSave,
    ]
  );

  const goToChapter = useCallback(
    (nextSpine: number) => {
      if (!structure) return;
      const clamped = Math.max(
        0,
        Math.min(nextSpine, structure.chapters.length - 1)
      );
      setSpineIndex(clamped);
      setCurrentPage(0);
      setTocOpen(false);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      scheduleProgressSave(
        { spineIndex: clamped, wordIndex: 0, charOffset: 0 },
        false
      );
    },
    [structure, scheduleProgressSave]
  );

  const handleNextPage = useCallback(() => {
    if (currentPage < totalPages - 1) {
      const next = currentPage + 1;
      setCurrentPage(next);
      savePaginatedPosition(next);
    } else if (structure && spineIndex < structure.chapters.length - 1) {
      goToChapter(spineIndex + 1);
    } else if (tokenized) {
      const lastToken = tokenized.tokens[tokenized.tokens.length - 1];
      scheduleProgressSave(
        {
          spineIndex,
          wordIndex: lastToken?.wordIndex ?? 0,
          charOffset: lastToken?.charOffset ?? 0,
        },
        true
      );
    }
  }, [
    currentPage,
    totalPages,
    savePaginatedPosition,
    structure,
    spineIndex,
    goToChapter,
    tokenized,
    scheduleProgressSave,
  ]);

  const handlePrevPage = useCallback(() => {
    if (currentPage > 0) {
      const prev = currentPage - 1;
      setCurrentPage(prev);
      savePaginatedPosition(prev);
    } else if (spineIndex > 0) {
      goToChapter(spineIndex - 1);
    }
  }, [currentPage, savePaginatedPosition, spineIndex, goToChapter]);

  // Keyboard navigation in Paginated mode
  useEffect(() => {
    if (readerSettings.viewMode !== "paginated") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        handleNextPage();
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        handlePrevPage();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [readerSettings.viewMode, handleNextPage, handlePrevPage]);

  // Word click handler: select & highlight word (or jump straight to RSVP in pickWordMode)
  const handleContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      ".rsvp-word"
    );
    if (!target || !tokenized) return;
    const wordIndex = Number(target.dataset.w);
    if (!Number.isFinite(wordIndex)) return;
    const token = tokenized.tokens[wordIndex];
    if (!token) return;

    const anchor: WordAnchor = {
      spineIndex,
      wordIndex,
      charOffset: token.charOffset,
    };
    setSelectedAnchor(anchor);
    scheduleProgressSave(anchor, false);

    if (pickWordMode) {
      setPickWordMode(false);
      onSelectWordForRsvp(anchor, tokenized.tokens, true);
    } else {
      onSelectWordForRsvp(anchor, tokenized.tokens, false);
    }
  };

  const setViewMode = (viewMode: ReaderViewMode) => {
    if (selectedAnchor) {
      pendingScrollTargetRef.current = selectedAnchor;
    }
    onUpdateReaderSettings({ ...readerSettings, viewMode });
  };

  const adjustFontSize = (delta: number) => {
    const nextSize = Math.max(12, Math.min(34, readerSettings.fontSizePx + delta));
    onUpdateReaderSettings({ ...readerSettings, fontSizePx: nextSize });
  };

  if (!book) {
    return (
      <section className="card empty-state">
        <BookOpen size={36} className="muted" />
        <h1>{t.reader.title}</h1>
        <p className="muted">{t.reader.noBookSelected}</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={onBackToLibrary}
        >
          <ArrowLeft size={15} />
          {t.reader.backToLibrary}
        </button>
      </section>
    );
  }

  const chapterCount = structure?.chapters.length ?? 1;
  const isLastChapter = spineIndex >= chapterCount - 1;
  const selectedToken =
    tokenized && effectiveHighlight?.spineIndex === spineIndex
      ? tokenized.tokens[effectiveHighlight.wordIndex]
      : null;

  const pageStride = viewportWidth + PAGINATED_GAP_PX;

  return (
    <div className="reader-shell">
      <div className="card reader-toolbar">
        <div className="reader-toolbar-left">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onBackToLibrary}
          >
            <ArrowLeft size={15} />
            {t.reader.backToLibrary}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tocOpen ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setTocOpen((v) => !v)}
          >
            <List size={15} />
            {t.reader.toggleToc}
          </button>
          <div className="reader-book-meta">
            <strong className="reader-book-title">{book.title}</strong>
            <span className="muted tiny">
              {t.reader.chapterOf} {spineIndex + 1} / {chapterCount} ·{" "}
              {Math.round(book.percentage)}%
            </span>
          </div>
        </div>

        <div className="reader-toolbar-right">
          <div className="segmented" role="group" aria-label="Reader view mode">
            <button
              type="button"
              className={readerSettings.viewMode === "scroll" ? "active" : ""}
              onClick={() => setViewMode("scroll")}
            >
              <ScrollText size={14} /> {t.reader.modeScroll}
            </button>
            <button
              type="button"
              className={
                readerSettings.viewMode === "paginated" ? "active" : ""
              }
              onClick={() => setViewMode("paginated")}
            >
              <Columns2 size={14} /> {t.reader.modePaginated}
            </button>
          </div>

          <div className="font-controls">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => adjustFontSize(-2)}
              aria-label={t.reader.fontSmaller}
              title={t.reader.fontSmaller}
            >
              <Minus size={14} />
            </button>
            <span className="tiny muted">{readerSettings.fontSizePx}px</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => adjustFontSize(2)}
              aria-label={t.reader.fontLarger}
              title={t.reader.fontLarger}
            >
              <Plus size={14} />
            </button>
          </div>

          {pickWordMode ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setPickWordMode(false)}
            >
              {t.reader.cancelWordPick}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setPickWordMode(true)}
            >
              <Zap size={14} />
              {t.reader.chooseWordForRsvp}
            </button>
          )}
        </div>
      </div>

      {pickWordMode && (
        <div className="reader-banner reader-banner-rsvp">
          <Zap size={16} />
          <span>{t.reader.rsvpPickPrompt}</span>
        </div>
      )}

      {!pickWordMode && selectedToken && (
        <div className="reader-banner reader-banner-info">
          <span>
            {t.reader.selectedWordLabel}: <strong>„{selectedToken.text}“</strong>
          </span>
          {tokenized && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                onSelectWordForRsvp(
                  {
                    spineIndex,
                    wordIndex: selectedToken.wordIndex,
                    charOffset: selectedToken.charOffset,
                  },
                  tokenized.tokens,
                  true
                )
              }
            >
              <Zap size={14} />
              {t.reader.startRsvpFromWord}
            </button>
          )}
        </div>
      )}

      {book.status === "completed" && isLastChapter && (
        <div className="reader-banner reader-banner-done">
          <CheckCircle2 size={16} />
          <span>{t.reader.bookCompletedBanner}</span>
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      <div className="reader-workspace">
        {tocOpen && structure && (
          <aside className="card reader-toc" aria-label={t.reader.tocTitle}>
            <h2>{t.reader.tocTitle}</h2>
            <ol className="toc-list">
              {structure.toc.map((item, idx) => (
                <li key={`${item.spineIndex}-${idx}`}>
                  <button
                    type="button"
                    className={`toc-item ${
                      item.spineIndex === spineIndex ? "active" : ""
                    }`}
                    onClick={() => goToChapter(item.spineIndex)}
                  >
                    {item.title}
                  </button>
                </li>
              ))}
            </ol>
          </aside>
        )}

        <section
          className={`card reader-surface ${pickWordMode ? "pick-word-active" : ""}`}
        >
          {loading || !tokenized ? (
            <p className="muted">{t.reader.loadingChapter}</p>
          ) : readerSettings.viewMode === "scroll" ? (
            <div
              ref={scrollContainerRef}
              className="reader-scroll-pane"
              onScroll={handleScrollProgress}
              onClick={handleContentClick}
              style={{
                fontSize: `${readerSettings.fontSizePx}px`,
                lineHeight: readerSettings.lineHeight,
                fontFamily: readerSettings.fontFamily,
              }}
              dangerouslySetInnerHTML={{ __html: tokenized.annotatedHtml }}
            />
          ) : (
            <div
              ref={paginatedViewportRef}
              className="reader-paginated-viewport"
            >
              <div
                ref={paginatedContentRef}
                className="reader-paginated-content"
                onClick={handleContentClick}
                style={{
                  fontSize: `${readerSettings.fontSizePx}px`,
                  lineHeight: readerSettings.lineHeight,
                  fontFamily: readerSettings.fontFamily,
                  columnWidth: `${viewportWidth}px`,
                  columnGap: `${PAGINATED_GAP_PX}px`,
                  transform: `translateX(-${currentPage * pageStride}px)`,
                }}
                dangerouslySetInnerHTML={{ __html: tokenized.annotatedHtml }}
              />
            </div>
          )}

          <div className="reader-footer">
            {readerSettings.viewMode === "paginated" ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handlePrevPage}
                  disabled={spineIndex === 0 && currentPage === 0}
                >
                  <ChevronLeft size={15} />
                  {t.reader.prevPage}
                </button>
                <span className="muted small">
                  {t.reader.pageOf} {currentPage + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleNextPage}
                >
                  {isLastChapter && currentPage >= totalPages - 1
                    ? t.reader.markBookFinished
                    : t.reader.nextPage}
                  <ChevronRight size={15} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => goToChapter(spineIndex - 1)}
                  disabled={spineIndex === 0}
                >
                  <ChevronLeft size={15} />
                  {t.reader.prevChapter}
                </button>
                <span className="muted tiny">{t.reader.selectWordHint}</span>
                {isLastChapter ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      const lastToken =
                        tokenized?.tokens[tokenized.tokens.length - 1];
                      if (book) {
                        void onSaveProgress(
                          book.sha256,
                          {
                            spineIndex,
                            wordIndex: lastToken?.wordIndex ?? 0,
                            charOffset: lastToken?.charOffset ?? 0,
                          },
                          true
                        );
                      }
                    }}
                  >
                    <CheckCircle2 size={15} />
                    {t.reader.markBookFinished}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => goToChapter(spineIndex + 1)}
                  >
                    {t.reader.nextChapter}
                    <ChevronRight size={15} />
                  </button>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
