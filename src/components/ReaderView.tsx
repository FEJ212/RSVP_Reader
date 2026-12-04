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
  X,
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
  onFinishBook: (sha256: string, anchor: WordAnchor) => Promise<void>;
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
  onFinishBook,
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
  const [pendingPickAnchor, setPendingPickAnchor] = useState<WordAnchor | null>(
    null
  );
  const [selectedAnchor, setSelectedAnchor] = useState<WordAnchor | null>(null);
  const [isMobileOrTouch, setIsMobileOrTouch] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(max-width: 640px), (pointer: coarse)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 640px), (pointer: coarse)");
    const sync = () => setIsMobileOrTouch(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const paginatedViewportRef = useRef<HTMLDivElement | null>(null);
  const paginatedContentRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(680);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const pendingScrollTargetRef = useRef<WordAnchor | null>(null);
  const pendingHashTargetRef = useRef<{
    spineIndex: number;
    hash: string;
  } | null>(null);
  const pendingJumpToLastPageRef = useRef<boolean>(false);
  const lastAppliedExternalAnchorRef = useRef<WordAnchor | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const scrollTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  const tokenized = useMemo(() => {
    if (!chapter) return null;
    return tokenizeSanitizedChapter(chapter.spineIndex, chapter.sanitizedHtml);
  }, [chapter]);

  const effectiveHighlight =
    pickWordMode && pendingPickAnchor ? pendingPickAnchor : selectedAnchor;
  const bookSha = book?.sha256 ?? null;

  // Load book structure when book changes
  useEffect(() => {
    if (!book || !bookSha) {
      setStructure(null);
      setChapter(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setPickWordMode(false);
    setTocOpen(false);

    const initialAnchor = highlightedAnchor ?? book.progress?.anchor ?? null;
    lastAppliedExternalAnchorRef.current = highlightedAnchor;
    const targetSpine = initialAnchor?.spineIndex ?? 0;
    pendingScrollTargetRef.current = initialAnchor;
    setSelectedAnchor(initialAnchor);

    void getBookStructure(bookSha)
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
  }, [bookSha]);

  // Activate pick-word mode when requested from RSVP view
  useEffect(() => {
    if (startInPickWordMode) {
      setPickWordMode(true);
      setPendingPickAnchor(null);
      onConsumePickWordMode();
    }
  }, [startInPickWordMode, onConsumePickWordMode]);

  // React ONLY when a genuinely new external highlightedAnchor arrives (e.g. returning from RSVP)
  useEffect(() => {
    if (
      !highlightedAnchor ||
      !structure ||
      highlightedAnchor === lastAppliedExternalAnchorRef.current
    ) {
      return;
    }
    lastAppliedExternalAnchorRef.current = highlightedAnchor;
    pendingScrollTargetRef.current = highlightedAnchor;
    setSelectedAnchor(highlightedAnchor);
    setSpineIndex(
      Math.min(
        highlightedAnchor.spineIndex,
        Math.max(0, structure.chapters.length - 1)
      )
    );
  }, [highlightedAnchor, structure]);

  // Load chapter content when bookSha, structure, or spineIndex changes
  useEffect(() => {
    if (!bookSha || !structure) return;
    let active = true;
    setLoading(true);
    setError(null);
    setCurrentPage(0);

    void getBookChapter(bookSha, spineIndex)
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
  }, [bookSha, structure, spineIndex]);

  const cancelPendingSave = useCallback(() => {
    if (progressTimerRef.current !== null) {
      window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  const scheduleProgressSave = useCallback(
    (anchor: WordAnchor) => {
      if (!bookSha) return;
      cancelPendingSave();
      progressTimerRef.current = window.setTimeout(() => {
        void onSaveProgress(bookSha, anchor, false);
      }, 350);
    },
    [bookSha, cancelPendingSave, onSaveProgress]
  );

  useEffect(() => cancelPendingSave, [cancelPendingSave]);

  // 1. Track paginated viewport width via ResizeObserver (TOC is an overlay so width stays stable)
  useEffect(() => {
    if (readerSettings.viewMode !== "paginated") return;
    const viewport = paginatedViewportRef.current;
    if (!viewport) return;

    const measureWidth = () => {
      const w = Math.max(280, Math.floor(viewport.clientWidth));
      setViewportWidth((prev) => (prev !== w ? w : prev));
    };

    measureWidth();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measureWidth);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [readerSettings.viewMode, loading]);

  // 2. Measure totalPages AFTER viewportWidth, fontSize, or chapter HTML commits to DOM
  useEffect(() => {
    if (readerSettings.viewMode !== "paginated" || !tokenized) return;
    const content = paginatedContentRef.current;
    if (!content) return;

    let raf1 = 0;
    let raf2 = 0;

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const stride = viewportWidth + PAGINATED_GAP_PX;
        const pages = Math.max(
          1,
          Math.round((content.scrollWidth + PAGINATED_GAP_PX) / stride)
        );
        setTotalPages(pages);
        if (pendingJumpToLastPageRef.current) {
          pendingJumpToLastPageRef.current = false;
          const lastIdx = pages - 1;
          setCurrentPage(lastIdx);
          const pageStartX = lastIdx * stride;
          const contentRect = content.getBoundingClientRect();
          const words = content.querySelectorAll<HTMLElement>("[data-w]");
          let saved = false;
          for (const el of words) {
            const relX = el.getBoundingClientRect().left - contentRect.left;
            if (relX >= pageStartX - 2) {
              const w = Number(el.dataset.w ?? 0);
              const token = tokenized.tokens[w];
              scheduleProgressSave({
                spineIndex,
                wordIndex: w,
                charOffset: token?.charOffset ?? 0,
              });
              saved = true;
              break;
            }
          }
          if (!saved) {
            const lastTok = tokenized.tokens[tokenized.tokens.length - 1];
            if (lastTok) {
              scheduleProgressSave({
                spineIndex,
                wordIndex: lastTok.wordIndex,
                charOffset: lastTok.charOffset,
              });
            }
          }
        } else {
          setCurrentPage((prev) => Math.min(prev, pages - 1));
        }
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [
    readerSettings.viewMode,
    readerSettings.fontSizePx,
    viewportWidth,
    tokenized,
    spineIndex,
    scheduleProgressSave,
  ]);

  const findAnchorElement = useCallback(
    (host: HTMLElement, hash: string): HTMLElement | null => {
      const escaped = CSS.escape(hash);
      return (
        host.querySelector<HTMLElement>(`[id="${escaped}"]`) ??
        host.querySelector<HTMLElement>(`a[name="${escaped}"]`)
      );
    },
    []
  );

  const saveWordProgressForElement = useCallback(
    (host: HTMLElement, targetEl: HTMLElement, targetSpine: number) => {
      if (!tokenized) return;
      const directWord =
        targetEl.matches("[data-w]")
          ? targetEl
          : targetEl.querySelector<HTMLElement>("[data-w]");
      if (directWord) {
        const w = Number(directWord.dataset.w ?? 0);
        const token = tokenized.tokens[w];
        scheduleProgressSave({
          spineIndex: targetSpine,
          wordIndex: w,
          charOffset: token?.charOffset ?? 0,
        });
        return;
      }
      const targetTop = targetEl.getBoundingClientRect().top;
      const words = host.querySelectorAll<HTMLElement>("[data-w]");
      for (const el of words) {
        if (el.getBoundingClientRect().top >= targetTop - 4) {
          const w = Number(el.dataset.w ?? 0);
          const token = tokenized.tokens[w];
          scheduleProgressSave({
            spineIndex: targetSpine,
            wordIndex: w,
            charOffset: token?.charOffset ?? 0,
          });
          return;
        }
      }
      scheduleProgressSave({
        spineIndex: targetSpine,
        wordIndex: 0,
        charOffset: 0,
      });
    },
    [tokenized, scheduleProgressSave]
  );

  // Apply word highlight class & navigate to pending target anchor
  useEffect(() => {
    const host =
      readerSettings.viewMode === "paginated"
        ? paginatedContentRef.current
        : scrollContainerRef.current;
    if (
      loading ||
      !host ||
      !tokenized ||
      !chapter ||
      chapter.spineIndex !== spineIndex
    ) {
      return;
    }

    host
      .querySelectorAll(".word-highlighted")
      .forEach((el) => el.classList.remove("word-highlighted"));

    if (effectiveHighlight && effectiveHighlight.spineIndex === spineIndex) {
      const targetEl = host.querySelector<HTMLElement>(
        `[data-w="${effectiveHighlight.wordIndex}"]`
      );
      if (targetEl) {
        targetEl.classList.add("word-highlighted");
      }
    }

    let raf1 = 0;
    let raf2 = 0;

    const pendingHash = pendingHashTargetRef.current;
    if (pendingHash) {
      pendingHashTargetRef.current = null;
      if (pendingHash.spineIndex === spineIndex) {
        const hashEl = findAnchorElement(host, pendingHash.hash);
        if (hashEl) {
          if (readerSettings.viewMode === "scroll") {
            hashEl.scrollIntoView({ behavior: "auto", block: "start" });
            saveWordProgressForElement(host, hashEl, spineIndex);
          } else if (paginatedContentRef.current) {
            raf1 = requestAnimationFrame(() => {
              raf2 = requestAnimationFrame(() => {
                const content = paginatedContentRef.current;
                if (!content) return;
                const contentRect = content.getBoundingClientRect();
                const hashRect = hashEl.getBoundingClientRect();
                const stride = viewportWidth + PAGINATED_GAP_PX;
                const pages = Math.max(
                  1,
                  Math.round((content.scrollWidth + PAGINATED_GAP_PX) / stride)
                );
                const relX = hashRect.left - contentRect.left;
                const page = Math.max(
                  0,
                  Math.min(pages - 1, Math.floor(relX / stride))
                );
                setCurrentPage(page);
                saveWordProgressForElement(content, hashEl, spineIndex);
              });
            });
          }
        } else {
          scheduleProgressSave({ spineIndex, wordIndex: 0, charOffset: 0 });
        }
      }
    }

    const pending = pendingScrollTargetRef.current;
    if (pending && pending.spineIndex === spineIndex) {
      pendingScrollTargetRef.current = null;
      const targetEl = host.querySelector<HTMLElement>(
        `[data-w="${pending.wordIndex}"]`
      );
      if (targetEl) {
        if (readerSettings.viewMode === "scroll") {
          targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        } else if (paginatedContentRef.current) {
          raf1 = requestAnimationFrame(() => {
            raf2 = requestAnimationFrame(() => {
              const content = paginatedContentRef.current;
              if (!content) return;
              const contentRect = content.getBoundingClientRect();
              const wordRect = targetEl.getBoundingClientRect();
              const stride = viewportWidth + PAGINATED_GAP_PX;
              const pages = Math.max(
                1,
                Math.round((content.scrollWidth + PAGINATED_GAP_PX) / stride)
              );
              const relX = wordRect.left - contentRect.left;
              const page = Math.max(
                0,
                Math.min(pages - 1, Math.floor(relX / stride))
              );
              setCurrentPage(page);
            });
          });
        }
      }
    }

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [
    loading,
    chapter,
    tokenized,
    effectiveHighlight,
    spineIndex,
    readerSettings.viewMode,
    viewportWidth,
    findAnchorElement,
    saveWordProgressForElement,
    scheduleProgressSave,
  ]);

  // Track scroll progress in Scroll mode (never prematurely auto-completes; user clicks Finish book)
  const handleScrollProgress = useCallback(() => {
    if (readerSettings.viewMode !== "scroll" || !scrollContainerRef.current) {
      return;
    }
    if (!tokenized) return;

    const container = scrollContainerRef.current;
    const containerRect = container.getBoundingClientRect();
    const words = container.querySelectorAll<HTMLElement>("[data-w]");
    for (const el of words) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom >= containerRect.top + 16) {
        const w = Number(el.dataset.w ?? 0);
        const token = tokenized.tokens[w];
        scheduleProgressSave({
          spineIndex,
          wordIndex: w,
          charOffset: token?.charOffset ?? 0,
        });
        break;
      }
    }
  }, [readerSettings.viewMode, tokenized, spineIndex, scheduleProgressSave]);

  // Track page progress in Paginated mode (never prematurely auto-completes; user clicks Finish book)
  const savePaginatedPosition = useCallback(
    (pageIndex: number) => {
      if (!tokenized || !paginatedContentRef.current) return;
      const stride = viewportWidth + PAGINATED_GAP_PX;
      const pageStartX = pageIndex * stride;
      const contentRect = paginatedContentRef.current.getBoundingClientRect();
      const words =
        paginatedContentRef.current.querySelectorAll<HTMLElement>("[data-w]");
      for (const el of words) {
        const relX = el.getBoundingClientRect().left - contentRect.left;
        if (relX >= pageStartX - 2) {
          const w = Number(el.dataset.w ?? 0);
          const token = tokenized.tokens[w];
          scheduleProgressSave({
            spineIndex,
            wordIndex: w,
            charOffset: token?.charOffset ?? 0,
          });
          break;
        }
      }
    },
    [tokenized, spineIndex, viewportWidth, scheduleProgressSave]
  );

  const goToChapter = useCallback(
    (
      nextSpine: number,
      options?: { jumpToLastPage?: boolean; hash?: string | null }
    ) => {
      if (!structure) return;
      const clamped = Math.max(
        0,
        Math.min(nextSpine, structure.chapters.length - 1)
      );
      const jumpToLastPage = Boolean(options?.jumpToLastPage);
      const cleanHash =
        options?.hash && options.hash.trim().length > 0
          ? options.hash.trim()
          : null;

      // Always clear stale pending navigation targets so previous hyperlinks never bleed
      pendingScrollTargetRef.current = null;
      pendingJumpToLastPageRef.current = jumpToLastPage;
      setSelectedAnchor(null);
      setTocOpen(false);

      // Navigating within the already-loaded chapter (e.g. TOC / hyperlink to #hash or chapter top)
      if (clamped === spineIndex && chapter && chapter.spineIndex === clamped) {
        pendingHashTargetRef.current = null;
        const host =
          readerSettings.viewMode === "paginated"
            ? paginatedContentRef.current
            : scrollContainerRef.current;

        if (cleanHash && host) {
          const hashEl = findAnchorElement(host, cleanHash);
          if (hashEl) {
            if (readerSettings.viewMode === "scroll") {
              hashEl.scrollIntoView({ behavior: "smooth", block: "start" });
            } else if (paginatedContentRef.current) {
              const contentRect =
                paginatedContentRef.current.getBoundingClientRect();
              const hashRect = hashEl.getBoundingClientRect();
              const stride = viewportWidth + PAGINATED_GAP_PX;
              const relX = hashRect.left - contentRect.left;
              const page = Math.max(
                0,
                Math.min(totalPages - 1, Math.floor(relX / stride))
              );
              setCurrentPage(page);
            }
            saveWordProgressForElement(host, hashEl, clamped);
            return;
          }
        }

        // Same chapter without hash (or hash missing): reset cleanly to the very start
        setCurrentPage(0);
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = 0;
        }
        scheduleProgressSave({
          spineIndex: clamped,
          wordIndex: 0,
          charOffset: 0,
        });
        return;
      }

      pendingHashTargetRef.current = cleanHash
        ? { spineIndex: clamped, hash: cleanHash }
        : null;
      setSpineIndex(clamped);
      setCurrentPage(0);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      if (!jumpToLastPage && !cleanHash) {
        scheduleProgressSave({
          spineIndex: clamped,
          wordIndex: 0,
          charOffset: 0,
        });
      }
    },
    [
      structure,
      spineIndex,
      chapter,
      readerSettings.viewMode,
      viewportWidth,
      totalPages,
      findAnchorElement,
      saveWordProgressForElement,
      scheduleProgressSave,
    ]
  );

  const handleFinishBook = useCallback(() => {
    if (!bookSha) return;
    cancelPendingSave();
    const lastToken = tokenized?.tokens[tokenized.tokens.length - 1];
    void onFinishBook(bookSha, {
      spineIndex,
      wordIndex: lastToken?.wordIndex ?? 0,
      charOffset: lastToken?.charOffset ?? 0,
    });
  }, [bookSha, cancelPendingSave, tokenized, spineIndex, onFinishBook]);

  const handleNextPage = useCallback(() => {
    if (currentPage < totalPages - 1) {
      const next = currentPage + 1;
      setCurrentPage(next);
      savePaginatedPosition(next);
    } else if (structure && spineIndex < structure.chapters.length - 1) {
      goToChapter(spineIndex + 1);
    } else {
      handleFinishBook();
    }
  }, [
    currentPage,
    totalPages,
    savePaginatedPosition,
    structure,
    spineIndex,
    goToChapter,
    handleFinishBook,
  ]);

  const handlePrevPage = useCallback(() => {
    if (currentPage > 0) {
      const prev = currentPage - 1;
      setCurrentPage(prev);
      savePaginatedPosition(prev);
    } else if (spineIndex > 0) {
      // Going backward across a chapter boundary lands on the LAST page of the previous chapter
      goToChapter(spineIndex - 1, { jumpToLastPage: true });
    }
  }, [currentPage, savePaginatedPosition, spineIndex, goToChapter]);

  // Keyboard navigation: Left/Right in Paginated mode, Up/Down/PageUp/PageDown in Scroll mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        tocOpen
      ) {
        return;
      }

      if (readerSettings.viewMode === "paginated") {
        if (e.key === "ArrowRight" || e.key === "PageDown") {
          e.preventDefault();
          handleNextPage();
        } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
          e.preventDefault();
          handlePrevPage();
        }
        return;
      }

      // Continuous Scroll mode keyboard scrolling (ArrowUp / ArrowDown / PageUp / PageDown)
      const pane = scrollContainerRef.current;
      if (!pane) return;
      const behavior: ScrollBehavior = e.repeat ? "auto" : "smooth";
      if (e.key === "ArrowDown") {
        e.preventDefault();
        pane.scrollBy({ top: 96, behavior });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        pane.scrollBy({ top: -96, behavior });
      } else if (e.key === "PageDown") {
        e.preventDefault();
        pane.scrollBy({ top: Math.round(pane.clientHeight * 0.82), behavior });
      } else if (e.key === "PageUp") {
        e.preventDefault();
        pane.scrollBy({ top: -Math.round(pane.clientHeight * 0.82), behavior });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [readerSettings.viewMode, tocOpen, handleNextPage, handlePrevPage]);

  // Content click handler:
  // 1. Intercept internal EPUB hyperlinks (<a href="...">) so WebView NEVER reloads the app.
  // 2. Desktop: clicking a word launches RSVP immediately; Mobile/touch: requires RSVP pick mode + confirm.
  const handleContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const linkEl = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>(
      "a"
    );
    if (linkEl) {
      e.preventDefault();
      e.stopPropagation();

      const targetSpineAttr = linkEl.getAttribute("data-epub-spine");
      const targetHash = linkEl.getAttribute("data-epub-hash");

      if (targetSpineAttr !== null) {
        const targetSpine = Number(targetSpineAttr);
        if (Number.isFinite(targetSpine)) {
          goToChapter(targetSpine, { hash: targetHash });
        }
      }
      return;
    }

    if (!tokenized) return;
    if (isMobileOrTouch && !pickWordMode) return;

    const dragSelection = window.getSelection()?.toString().trim();
    if (dragSelection) return;

    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      ".rsvp-word"
    );
    if (!target) return;
    const wordIndex = Number(target.dataset.w);
    if (!Number.isFinite(wordIndex)) return;
    const token = tokenized.tokens[wordIndex];
    if (!token) return;

    const anchor: WordAnchor = {
      spineIndex,
      wordIndex,
      charOffset: token.charOffset,
    };

    if (pickWordMode && isMobileOrTouch) {
      // Mobile two-step confirmation to avoid accidental misclicks
      setPendingPickAnchor(anchor);
      setSelectedAnchor(anchor);
      return;
    }

    // Desktop direct click (or desktop pickWordMode): launch RSVP immediately from this word
    setSelectedAnchor(anchor);
    scheduleProgressSave(anchor);
    setPickWordMode(false);
    setPendingPickAnchor(null);
    onSelectWordForRsvp(anchor, tokenized.tokens, true);
  };

  const handleConfirmPendingRsvp = () => {
    if (!tokenized || !pendingPickAnchor) return;
    scheduleProgressSave(pendingPickAnchor);
    setPickWordMode(false);
    const chosen = pendingPickAnchor;
    setPendingPickAnchor(null);
    onSelectWordForRsvp(chosen, tokenized.tokens, true);
  };

  const handleCancelPickMode = () => {
    setPickWordMode(false);
    setPendingPickAnchor(null);
  };

  // Start RSVP immediately from the current visible word / bookmarked word
  const handleStartRsvpFromCurrent = () => {
    if (!tokenized) return;
    const fallbackWord =
      selectedAnchor && selectedAnchor.spineIndex === spineIndex
        ? selectedAnchor.wordIndex
        : 0;
    const token = tokenized.tokens[fallbackWord] ?? tokenized.tokens[0];
    const anchor: WordAnchor = {
      spineIndex,
      wordIndex: token?.wordIndex ?? 0,
      charOffset: token?.charOffset ?? 0,
    };
    setPickWordMode(false);
    setPendingPickAnchor(null);
    onSelectWordForRsvp(anchor, tokenized.tokens, true);
  };

  // Horizontal touch swipe gestures for Paginated mode on Android / mobile
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pickWordMode || e.touches.length !== 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pickWordMode || !touchStartRef.current) return;
    const touch = e.changedTouches[0];
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!touch) return;

    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) {
        handleNextPage();
      } else {
        handlePrevPage();
      }
    }
  };

  // Horizontal touch swipe in Scroll mode to jump chapters ONLY when at the bottom/top edge
  // (also automatically satisfied when a chapter is shorter than the viewport).
  const handleScrollTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pickWordMode || e.touches.length !== 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    scrollTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleScrollTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pickWordMode || !scrollTouchStartRef.current) return;
    const touch = e.changedTouches[0];
    const start = scrollTouchStartRef.current;
    scrollTouchStartRef.current = null;
    const pane = scrollContainerRef.current;
    if (!touch || !structure || !pane) return;

    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.6) {
      return;
    }

    const edgeThresholdPx = 64;
    const isNearBottom =
      pane.scrollTop + pane.clientHeight >= pane.scrollHeight - edgeThresholdPx;
    const isNearTop = pane.scrollTop <= edgeThresholdPx;

    if (dx < 0 && isNearBottom && spineIndex < structure.chapters.length - 1) {
      goToChapter(spineIndex + 1);
    } else if (dx > 0 && isNearTop && spineIndex > 0) {
      goToChapter(spineIndex - 1);
    }
  };

  const setViewMode = (viewMode: ReaderViewMode) => {
    if (selectedAnchor) {
      pendingScrollTargetRef.current = selectedAnchor;
    }
    onUpdateReaderSettings({ ...readerSettings, viewMode });
  };

  const adjustFontSize = (delta: number) => {
    const nextSize = Math.max(
      12,
      Math.min(34, readerSettings.fontSizePx + delta)
    );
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
  const isLastPageOfBook = isLastChapter && currentPage >= totalPages - 1;
  const pendingPickToken =
    tokenized &&
    pendingPickAnchor &&
    pendingPickAnchor.spineIndex === spineIndex
      ? tokenized.tokens[pendingPickAnchor.wordIndex]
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
              onClick={handleCancelPickMode}
            >
              {t.reader.cancelWordPick}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-accent-orp btn-sm"
              onClick={() => {
                setPendingPickAnchor(null);
                setPickWordMode(true);
              }}
            >
              <Zap size={14} />
              {t.reader.chooseWordForRsvp}
            </button>
          )}
        </div>
      </div>

      {pickWordMode && (
        <div className="reader-banner reader-banner-rsvp">
          <div className="reader-banner-rsvp-left">
            <Zap size={16} />
            {pendingPickToken ? (
              <span>
                {t.reader.selectedWordLabel}:{" "}
                <strong>„{pendingPickToken.text}“</strong>
              </span>
            ) : (
              <span>{t.reader.rsvpPickPrompt}</span>
            )}
          </div>
          <div className="button-row">
            {pendingPickToken ? (
              <button
                type="button"
                className="btn btn-accent-orp btn-sm"
                onClick={handleConfirmPendingRsvp}
              >
                <Zap size={14} />
                {t.reader.confirmStartRsvp}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleStartRsvpFromCurrent}
              >
                {t.reader.startRsvpHere}
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleCancelPickMode}
            >
              {t.reader.cancelWordPick}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      <div className="reader-workspace">
        {tocOpen && structure && (
          <>
            <div
              className="toc-backdrop"
              onClick={() => setTocOpen(false)}
              aria-hidden="true"
            />
            <aside className="card reader-toc-overlay" aria-label={t.reader.tocTitle}>
              <div className="toc-header">
                <h2>{t.reader.tocTitle}</h2>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setTocOpen(false)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
              <ol className="toc-list">
                {structure.toc.map((item, idx) => {
                  const chSummary = structure.chapters[item.spineIndex];
                  const isActive = item.spineIndex === spineIndex;
                  const hashIdx = item.href.indexOf("#");
                  const rawHash =
                    hashIdx >= 0 ? item.href.slice(hashIdx + 1) : null;
                  const tocHash =
                    rawHash && !rawHash.startsWith("spine-") ? rawHash : null;
                  return (
                    <li key={`${item.spineIndex}-${idx}`}>
                      <button
                        type="button"
                        className={`toc-item ${isActive ? "active" : ""}`}
                        onClick={() =>
                          goToChapter(item.spineIndex, { hash: tocHash })
                        }
                      >
                        <span className="toc-item-title">{item.title}</span>
                        {chSummary && (
                          <span className="toc-item-meta">
                            {chSummary.wordCount.toLocaleString()}{" "}
                            {t.library.wordsLabel}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </aside>
          </>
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
              onTouchStart={handleScrollTouchStart}
              onTouchEnd={handleScrollTouchEnd}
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
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              <div
                ref={paginatedContentRef}
                className="reader-paginated-content"
                onClick={handleContentClick}
                style={{
                  fontSize: `${readerSettings.fontSizePx}px`,
                  lineHeight: readerSettings.lineHeight,
                  fontFamily: readerSettings.fontFamily,
                  width: `${viewportWidth}px`,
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
                {isLastPageOfBook ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleFinishBook}
                  >
                    <CheckCircle2 size={15} />
                    {t.reader.markBookFinished}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleNextPage}
                  >
                    {currentPage >= totalPages - 1 && !isLastChapter
                      ? t.reader.nextChapter
                      : t.reader.nextPage}
                    <ChevronRight size={15} />
                  </button>
                )}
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
                <span className="muted tiny reader-desktop-hint">
                  {t.reader.selectWordHint}
                </span>
                {isLastChapter ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleFinishBook}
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
