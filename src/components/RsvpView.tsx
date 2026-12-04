import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Crosshair,
  Minus,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
} from "lucide-react";
import {
  tokenizeSanitizedChapter,
  type ChapterWordToken,
} from "../domain/chapterTokenizer";
import {
  computeAdaptiveFontScale,
  computeWordDelayMs,
  findNextParagraphIndex,
  findNextSentenceIndex,
  findPreviousParagraphIndex,
  findPreviousSentenceIndex,
  splitWordForOrp,
} from "../domain/rsvpEngine";
import type {
  BookStructureView,
  LibraryBookView,
  RsvpSettings,
  WordAnchor,
} from "../domain/types";
import { useI18n } from "../i18n";
import { getBookChapter, getBookStructure } from "../services/backend";

interface RsvpViewProps {
  book: LibraryBookView | null;
  initialAnchor: WordAnchor | null;
  autoStart: boolean;
  rsvpSettings: RsvpSettings;
  onUpdateRsvpSettings: (next: RsvpSettings) => void;
  onSaveProgress: (
    sha256: string,
    anchor: WordAnchor,
    reachedEnd: boolean
  ) => Promise<void>;
  onExitToReader: (lastAnchor: WordAnchor) => void;
  onPickWordInReader: () => void;
  onBackToLibrary: () => void;
}

export function RsvpView({
  book,
  initialAnchor,
  autoStart,
  rsvpSettings,
  onUpdateRsvpSettings,
  onSaveProgress,
  onExitToReader,
  onPickWordInReader,
  onBackToLibrary,
}: RsvpViewProps) {
  const { t } = useI18n();
  const [structure, setStructure] = useState<BookStructureView | null>(null);
  const [spineIndex, setSpineIndex] = useState<number>(
    initialAnchor?.spineIndex ?? book?.progress?.anchor.spineIndex ?? 0
  );
  const [tokens, setTokens] = useState<ChapterWordToken[]>([]);
  const [chapterTitle, setChapterTitle] = useState<string>("");
  const [wordIndex, setWordIndex] = useState<number>(
    initialAnchor?.wordIndex ?? book?.progress?.anchor.wordIndex ?? 0
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [finishedBook, setFinishedBook] = useState<boolean>(false);
  const [activeImageToken, setActiveImageToken] =
    useState<ChapterWordToken | null>(null);
  const activeImageTokenRef = useRef<ChapterWordToken | null>(null);
  activeImageTokenRef.current = activeImageToken;

  const pendingWordIndexRef = useRef<number | null>(
    initialAnchor?.wordIndex ?? book?.progress?.anchor.wordIndex ?? 0
  );
  const resumePlayingAfterLoadRef = useRef<boolean>(autoStart);
  const wordsSinceResumeRef = useRef<number>(0);
  const wordsSinceSaveRef = useRef<number>(0);
  const settingsRef = useRef<RsvpSettings>(rsvpSettings);
  settingsRef.current = rsvpSettings;

  const tokensRef = useRef<ChapterWordToken[]>(tokens);
  tokensRef.current = tokens;
  const wordIndexRef = useRef<number>(wordIndex);
  wordIndexRef.current = wordIndex;
  const spineIndexRef = useRef<number>(spineIndex);
  spineIndexRef.current = spineIndex;
  const bookSha = book?.sha256 ?? null;

  // Load book structure when book changes
  useEffect(() => {
    if (!book || !bookSha) {
      setStructure(null);
      setTokens([]);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setFinishedBook(false);

    const anchor = initialAnchor ?? book.progress?.anchor ?? null;
    pendingWordIndexRef.current = anchor?.wordIndex ?? 0;
    resumePlayingAfterLoadRef.current = autoStart;

    void getBookStructure(bookSha)
      .then((struct) => {
        if (!active) return;
        setStructure(struct);
        const clampedSpine = Math.min(
          anchor?.spineIndex ?? 0,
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

  // Load chapter tokens whenever bookSha, structure, or spineIndex changes
  useEffect(() => {
    if (!bookSha || !structure) return;
    let active = true;
    setLoading(true);
    setError(null);

    void getBookChapter(bookSha, spineIndex)
      .then((loaded) => {
        if (!active) return;
        const tokenized = tokenizeSanitizedChapter(
          loaded.spineIndex,
          loaded.sanitizedHtml
        );
        setTokens(tokenized.tokens);
        setChapterTitle(
          structure.chapters[spineIndex]?.title ?? loaded.title
        );

        const targetWord = pendingWordIndexRef.current ?? 0;
        pendingWordIndexRef.current = null;
        const clampedWord = Math.max(
          0,
          Math.min(targetWord, Math.max(0, tokenized.tokens.length - 1))
        );
        setWordIndex(clampedWord);
        wordIndexRef.current = clampedWord;
        wordsSinceResumeRef.current = 0;

        if (resumePlayingAfterLoadRef.current && tokenized.tokens.length > 0) {
          resumePlayingAfterLoadRef.current = false;
          const startTok = tokenized.tokens[clampedWord];
          if (startTok?.kind === "image" && startTok.imageSrc) {
            setActiveImageToken(startTok);
            setIsPlaying(false);
          } else {
            setIsPlaying(true);
          }
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : String(err));
          setIsPlaying(false);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [bookSha, structure, spineIndex]);

  const currentAnchor = useCallback((): WordAnchor => {
    const idx = wordIndexRef.current;
    const tok = tokensRef.current[idx];
    return {
      spineIndex: spineIndexRef.current,
      wordIndex: tok?.wordIndex ?? idx,
      charOffset: tok?.charOffset ?? 0,
    };
  }, []);

  const persistProgress = useCallback(
    (reachedEnd = false) => {
      if (!bookSha) return;
      void onSaveProgress(bookSha, currentAnchor(), reachedEnd);
      wordsSinceSaveRef.current = 0;
    },
    [bookSha, currentAnchor, onSaveProgress]
  );

  // Drift-free requestAnimationFrame RSVP playback loop
  useEffect(() => {
    if (!isPlaying || loading || !structure || tokens.length === 0) {
      return;
    }

    let rafId = 0;
    let cancelled = false;

    const currentTok = tokensRef.current[wordIndexRef.current];
    if (!currentTok) {
      setIsPlaying(false);
      return;
    }

    if (currentTok.kind === "image" && currentTok.imageSrc) {
      setIsPlaying(false);
      setActiveImageToken(currentTok);
      persistProgress(false);
      return;
    }

    let nextDeadline =
      performance.now() +
      computeWordDelayMs(
        currentTok,
        settingsRef.current,
        wordsSinceResumeRef.current
      );

    const tick = (now: number) => {
      if (cancelled) return;
      if (now >= nextDeadline) {
        const curIdx = wordIndexRef.current;
        const curTokens = tokensRef.current;
        const nextIdx = curIdx + 1;

        if (nextIdx < curTokens.length) {
          wordIndexRef.current = nextIdx;
          setWordIndex(nextIdx);
          wordsSinceResumeRef.current += 1;
          wordsSinceSaveRef.current += 1;

          const nextTok = curTokens[nextIdx]!;
          if (nextTok.kind === "image" && nextTok.imageSrc) {
            setIsPlaying(false);
            setActiveImageToken(nextTok);
            persistProgress(false);
            return;
          }

          if (wordsSinceSaveRef.current >= 15) {
            persistProgress(false);
          }

          const delay = computeWordDelayMs(
            nextTok,
            settingsRef.current,
            wordsSinceResumeRef.current
          );
          nextDeadline = now + delay;
        } else if (spineIndexRef.current < structure.chapters.length - 1) {
          // Seamlessly advance to the next chapter
          persistProgress(false);
          setIsPlaying(false);
          pendingWordIndexRef.current = 0;
          resumePlayingAfterLoadRef.current = true;
          setSpineIndex((s) => s + 1);
          return;
        } else {
          // End of final chapter -> mark book completed
          setIsPlaying(false);
          setFinishedBook(true);
          persistProgress(true);
          return;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, loading, structure, tokens.length, persistProgress]);

  // Auto-pause when window loses focus or tab becomes hidden
  useEffect(() => {
    if (!rsvpSettings.autoPauseOnBlur) return;

    const pauseOnLeave = () => {
      if (isPlaying) {
        setIsPlaying(false);
        persistProgress(false);
      }
    };
    const onVisibility = () => {
      if (document.hidden) pauseOnLeave();
    };

    window.addEventListener("blur", pauseOnLeave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", pauseOnLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [rsvpSettings.autoPauseOnBlur, isPlaying, persistProgress]);

  const dismissImageOverlay = useCallback(() => {
    // Guard against double-invocation (e.g. rapid click or bubbling)
    if (!activeImageTokenRef.current) return;
    activeImageTokenRef.current = null;
    setActiveImageToken(null);

    const curIdx = wordIndexRef.current;
    const curTokens = tokensRef.current;

    // Advance cleanly onto the very next token (1st word after the image) and wait paused
    if (curIdx + 1 < curTokens.length) {
      const nextIdx = curIdx + 1;
      wordIndexRef.current = nextIdx;
      setWordIndex(nextIdx);
      wordsSinceResumeRef.current = 0;
      setIsPlaying(false);
      persistProgress(false);
    } else if (structure && spineIndexRef.current < structure.chapters.length - 1) {
      // Image was at the very end of the chapter -> load next chapter word 0 and wait paused
      persistProgress(false);
      setIsPlaying(false);
      pendingWordIndexRef.current = 0;
      resumePlayingAfterLoadRef.current = false;
      setSpineIndex((s) => s + 1);
    } else {
      wordsSinceResumeRef.current = 0;
      setIsPlaying(false);
      persistProgress(false);
    }
  }, [persistProgress, structure]);

  const togglePlay = useCallback(() => {
    if (activeImageToken) {
      dismissImageOverlay();
      return;
    }
    if (tokens.length === 0) return;
    setFinishedBook(false);
    setIsPlaying((prev) => {
      if (prev) {
        persistProgress(false);
        return false;
      }
      wordsSinceResumeRef.current = 0;
      return true;
    });
  }, [activeImageToken, dismissImageOverlay, tokens.length, persistProgress]);

  const jumpToWord = useCallback(
    (nextIndex: number) => {
      if (tokens.length === 0) return;
      const clamped = Math.max(0, Math.min(nextIndex, tokens.length - 1));
      setFinishedBook(false);
      setWordIndex(clamped);
      wordIndexRef.current = clamped;
      wordsSinceResumeRef.current = 0;
      if (!isPlaying) {
        persistProgress(false);
      }
    },
    [tokens.length, isPlaying, persistProgress]
  );

  const adjustWpm = useCallback(
    (delta: number) => {
      const nextWpm = Math.max(100, Math.min(1200, settingsRef.current.wpm + delta));
      onUpdateRsvpSettings({ ...settingsRef.current, wpm: nextWpm });
    },
    [onUpdateRsvpSettings]
  );

  const handleExitToReader = useCallback(() => {
    setIsPlaying(false);
    const anchor = currentAnchor();
    if (bookSha) {
      void onSaveProgress(bookSha, anchor, finishedBook);
    }
    onExitToReader(anchor);
  }, [bookSha, currentAnchor, finishedBook, onSaveProgress, onExitToReader]);

  // Keyboard shortcuts for ergonomic desktop RSVP control
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (activeImageToken) {
        if (e.code === "Space" || e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          dismissImageOverlay();
        }
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "Escape") {
        e.preventDefault();
        handleExitToReader();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        adjustWpm(25);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        adjustWpm(-25);
      } else if (e.key === "ArrowLeft" && e.shiftKey) {
        e.preventDefault();
        jumpToWord(findPreviousSentenceIndex(tokensRef.current, wordIndexRef.current));
      } else if (e.key === "ArrowRight" && e.shiftKey) {
        e.preventDefault();
        jumpToWord(findNextSentenceIndex(tokensRef.current, wordIndexRef.current));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        jumpToWord(wordIndexRef.current - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        jumpToWord(wordIndexRef.current + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeImageToken,
    dismissImageOverlay,
    togglePlay,
    handleExitToReader,
    adjustWpm,
    jumpToWord,
  ]);

  const currentToken = tokens[wordIndex] ?? null;
  const orpParts = useMemo(
    () => splitWordForOrp(currentToken?.text ?? ""),
    [currentToken?.text]
  );

  if (!book) {
    return (
      <section className="card empty-state">
        <BookOpen size={36} className="muted" />
        <h1>{t.rsvp.title}</h1>
        <p className="muted">{t.rsvp.noBookSelected}</p>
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
  const chapterProgress =
    tokens.length > 1 ? Math.round((wordIndex / (tokens.length - 1)) * 100) : 100;
  const remainingWordsInChapter = Math.max(0, tokens.length - 1 - wordIndex);
  const estMinutes = Math.max(
    1,
    Math.ceil(remainingWordsInChapter / Math.max(60, rsvpSettings.wpm))
  );

  return (
    <div className="rsvp-shell">
      <div className="card rsvp-header-bar">
        <div className="rsvp-header-left">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleExitToReader}
          >
            <ArrowLeft size={15} />
            {t.rsvp.returnToReader}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setIsPlaying(false);
              persistProgress(false);
              onPickWordInReader();
            }}
          >
            <Crosshair size={15} />
            {t.rsvp.pickStartWord}
          </button>
        </div>

        <div className="rsvp-book-info">
          <strong>{book.title}</strong>
          <span className="muted tiny">
            {chapterTitle} ({spineIndex + 1}/{chapterCount})
          </span>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {finishedBook && (
        <div className="reader-banner reader-banner-done">
          <CheckCircle2 size={16} />
          <span>{t.rsvp.bookCompleted}</span>
        </div>
      )}

      <section
        className={`card rsvp-stage ${rsvpSettings.showReticle ? "with-reticle" : ""}`}
        onClick={togglePlay}
        role="button"
        tabIndex={0}
        aria-label={isPlaying ? t.rsvp.pause : t.rsvp.play}
        onKeyDown={(e) => {
          if (e.key === "Enter") togglePlay();
        }}
      >
        {loading ? (
          <div className="rsvp-loading muted">{t.reader.loadingChapter}</div>
        ) : (
          <div className="rsvp-viewport">
            {rsvpSettings.showReticle && (
              <div className="rsvp-rail rsvp-rail-top" aria-hidden="true">
                <span className="rsvp-rail-left" />
                <span className="rsvp-rail-notch" />
                <span className="rsvp-rail-right" />
              </div>
            )}

            <div
              className="rsvp-word-grid"
              style={{
                fontSize: `${Math.round(
                  rsvpSettings.fontSizePx *
                    computeAdaptiveFontScale(currentToken?.text ?? "")
                )}px`,
              }}
            >
              <span className="rsvp-before">{orpParts.before}</span>
              <span
                className="rsvp-pivot"
                style={{ color: rsvpSettings.orpColor }}
              >
                {orpParts.pivot || "·"}
              </span>
              <span className="rsvp-after">{orpParts.after}</span>
            </div>

            {rsvpSettings.showReticle && (
              <div className="rsvp-rail rsvp-rail-bottom" aria-hidden="true">
                <span className="rsvp-rail-left" />
                <span className="rsvp-rail-notch" />
                <span className="rsvp-rail-right" />
              </div>
            )}
          </div>
        )}

        <div className="rsvp-stage-hint muted tiny">
          {isPlaying ? t.rsvp.tapToPause : t.rsvp.tapToPlay}
        </div>
      </section>

      <section className="card rsvp-controls-card">
        <div className="rsvp-progress-row">
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${chapterProgress}%` }}
            />
          </div>
          <span className="muted tiny rsvp-progress-meta">
            {wordIndex + 1} / {Math.max(1, tokens.length)} ({chapterProgress}%) ·{" "}
            ~{estMinutes} {t.rsvp.minLeft}
          </span>
        </div>

        <div className="rsvp-transport">
          <div className="rsvp-transport-group rsvp-transport-left">
            <button
              type="button"
              className="btn btn-ghost btn-sm rsvp-desktop-jump"
              onClick={() =>
                jumpToWord(findPreviousParagraphIndex(tokens, wordIndex))
              }
              title={t.rsvp.prevParagraph}
              aria-label={t.rsvp.prevParagraph}
            >
              <SkipBack size={16} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm rsvp-desktop-jump"
              onClick={() =>
                jumpToWord(findPreviousSentenceIndex(tokens, wordIndex))
              }
              title={t.rsvp.prevSentence}
              aria-label={t.rsvp.prevSentence}
            >
              <ChevronsLeft size={17} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => jumpToWord(wordIndex - 1)}
              title={t.rsvp.prevWord}
              aria-label={t.rsvp.prevWord}
            >
              <ChevronLeft size={17} />
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary rsvp-play-btn"
            onClick={togglePlay}
            disabled={loading || tokens.length === 0}
          >
            {isPlaying ? <Pause size={18} /> : <Play size={18} />}
            {isPlaying ? t.rsvp.pause : t.rsvp.play}
          </button>

          <div className="rsvp-transport-group rsvp-transport-right">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => jumpToWord(wordIndex + 1)}
              title={t.rsvp.nextWord}
              aria-label={t.rsvp.nextWord}
            >
              <ChevronRight size={17} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm rsvp-desktop-jump"
              onClick={() =>
                jumpToWord(findNextSentenceIndex(tokens, wordIndex))
              }
              title={t.rsvp.nextSentence}
              aria-label={t.rsvp.nextSentence}
            >
              <ChevronsRight size={17} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm rsvp-desktop-jump"
              onClick={() =>
                jumpToWord(findNextParagraphIndex(tokens, wordIndex))
              }
              title={t.rsvp.nextParagraph}
              aria-label={t.rsvp.nextParagraph}
            >
              <SkipForward size={16} />
            </button>
          </div>
        </div>

        <div className="rsvp-transport-secondary">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              jumpToWord(findPreviousParagraphIndex(tokens, wordIndex))
            }
            title={t.rsvp.prevParagraph}
            aria-label={t.rsvp.prevParagraph}
          >
            <SkipBack size={16} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              jumpToWord(findPreviousSentenceIndex(tokens, wordIndex))
            }
            title={t.rsvp.prevSentence}
            aria-label={t.rsvp.prevSentence}
          >
            <ChevronsLeft size={17} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              jumpToWord(findNextSentenceIndex(tokens, wordIndex))
            }
            title={t.rsvp.nextSentence}
            aria-label={t.rsvp.nextSentence}
          >
            <ChevronsRight size={17} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              jumpToWord(findNextParagraphIndex(tokens, wordIndex))
            }
            title={t.rsvp.nextParagraph}
            aria-label={t.rsvp.nextParagraph}
          >
            <SkipForward size={16} />
          </button>
        </div>

        <div className="rsvp-speed-bar">
          <span className="small">
            {t.settings.rsvpWpmLabel}: <strong>{rsvpSettings.wpm}</strong>
          </span>
          <div className="rsvp-speed-controls">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => adjustWpm(-25)}
              aria-label="-25 WPM"
            >
              <Minus size={14} /> 25
            </button>
            <input
              type="range"
              min={100}
              max={1000}
              step={10}
              value={rsvpSettings.wpm}
              onChange={(e) =>
                onUpdateRsvpSettings({
                  ...rsvpSettings,
                  wpm: Number(e.target.value),
                })
              }
              aria-label={t.settings.rsvpWpmLabel}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => adjustWpm(25)}
              aria-label="+25 WPM"
            >
              <Plus size={14} /> 25
            </button>
          </div>
        </div>

        <div className="rsvp-shortcuts muted tiny">{t.rsvp.shortcutsHint}</div>
      </section>

      {activeImageToken && activeImageToken.imageSrc && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t.rsvp.imageModalTitle}
          onClick={dismissImageOverlay}
        >
          <div
            className="rsvp-image-modal"
            onClick={(e) => {
              e.stopPropagation();
              dismissImageOverlay();
            }}
          >
            <div className="rsvp-image-modal-header">
              <strong>{t.rsvp.imageModalTitle}</strong>
              <span className="muted tiny">{t.rsvp.imageModalHint}</span>
            </div>
            <div className="rsvp-image-frame">
              <img
                src={activeImageToken.imageSrc}
                alt={activeImageToken.imageAlt ?? ""}
              />
            </div>
            {activeImageToken.imageAlt && (
              <p className="rsvp-image-caption muted small">
                {activeImageToken.imageAlt}
              </p>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={(e) => {
                e.stopPropagation();
                dismissImageOverlay();
              }}
            >
              {t.rsvp.imageModalClose}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
