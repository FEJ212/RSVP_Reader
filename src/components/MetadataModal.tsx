import { useEffect, useRef, useState } from "react";
import { ImagePlus, RotateCcw, Trash2, X } from "lucide-react";
import type { BookStatus, LibraryBookView } from "../domain/types";
import { useI18n } from "../i18n";
import { isTauriRuntime } from "../services/backend";

interface MetadataModalProps {
  book: LibraryBookView;
  busy: boolean;
  onClose: () => void;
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

export function MetadataModal({
  book,
  busy,
  onClose,
  onSaveMetadata,
  onUploadCoverTauri,
  onUploadCoverFile,
  onClearCover,
  onChangeStatus,
  onDeleteBook,
}: MetadataModalProps) {
  const { t } = useI18n();
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clear focus from underlying Library edit button so Android WebView does not
  // paint a stray blue focus rectangle on top of the modal.
  useEffect(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveMetadata(book.sha256, title, author, false);
    onClose();
  };

  const handleResetMetadata = async () => {
    await onSaveMetadata(book.sha256, book.epubTitle, book.epubAuthor, true);
    setTitle(book.epubTitle);
    setAuthor(book.epubAuthor);
  };

  const handleCoverClick = async () => {
    if (isTauriRuntime()) {
      await onUploadCoverTauri(book.sha256);
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      await onUploadCoverFile(book.sha256, file);
    }
  };

  const handleConfirmDelete = async () => {
    await onDeleteBook(book.sha256);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="metadata-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="metadata-modal-title">{t.metadataModal.title}</h2>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={t.metadataModal.cancel}
            disabled={busy}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <div className="cover-editor">
            <div className="cover-preview">
              {book.coverDataUrl ? (
                <img src={book.coverDataUrl} alt={book.title} />
              ) : (
                <div className="cover-fallback compact">
                  <span>{book.title.slice(0, 2).toUpperCase()}</span>
                </div>
              )}
            </div>
            <div className="cover-actions">
              <div className="field-label">{t.metadataModal.coverLabel}</div>
              <p className="muted small">{t.metadataModal.coverHint}</p>
              <div className="button-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleCoverClick()}
                  disabled={busy}
                >
                  <ImagePlus size={15} />
                  {t.metadataModal.uploadCover}
                </button>
                {book.hasCustomCover && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => void onClearCover(book.sha256)}
                    disabled={busy}
                  >
                    <Trash2 size={15} />
                    {t.metadataModal.removeCover}
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="sr-only"
                onChange={(e) => void handleFileChange(e)}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="meta-title">{t.metadataModal.bookTitleLabel}</label>
            <input
              id="meta-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={busy}
              required
            />
            <span className="muted tiny">
              {t.metadataModal.originalFromEpub}: {book.epubTitle}
            </span>
          </div>

          <div className="form-field">
            <label htmlFor="meta-author">{t.metadataModal.authorLabel}</label>
            <input
              id="meta-author"
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              disabled={busy}
              required
            />
            <span className="muted tiny">
              {t.metadataModal.originalFromEpub}: {book.epubAuthor}
            </span>
          </div>

          <div className="form-field">
            <span className="field-label">{t.metadataModal.statusLabel}</span>
            <div className="button-row">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || book.status === "completed"}
                onClick={() => void onChangeStatus(book.sha256, "completed")}
              >
                {t.metadataModal.markCompleted}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy || book.status === "new"}
                onClick={() => void onChangeStatus(book.sha256, "new")}
              >
                {t.metadataModal.resetProgress}
              </button>
            </div>
          </div>

          <div className="danger-zone">
            {confirmingDelete ? (
              <div className="danger-confirm">
                <p className="small danger-text">
                  {t.metadataModal.deleteConfirmPrompt}
                </p>
                <div className="button-row">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busy}
                    onClick={() => void handleConfirmDelete()}
                  >
                    <Trash2 size={14} />
                    {t.metadataModal.deleteConfirmButton}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => setConfirmingDelete(false)}
                  >
                    {t.metadataModal.cancel}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                disabled={busy}
                onClick={() => setConfirmingDelete(true)}
              >
                <Trash2 size={14} />
                {t.metadataModal.deleteBook}
              </button>
            )}
          </div>

          <div className="modal-footer">
            {(book.hasCustomTitle || book.hasCustomAuthor) && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void handleResetMetadata()}
                disabled={busy}
              >
                <RotateCcw size={15} />
                {t.metadataModal.resetMetadata}
              </button>
            )}
            <div className="modal-footer-right">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onClose}
                disabled={busy}
              >
                {t.metadataModal.cancel}
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {t.metadataModal.save}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
