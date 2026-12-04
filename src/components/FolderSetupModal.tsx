import { FolderOpen } from "lucide-react";
import { useI18n } from "../i18n";

interface FolderSetupModalProps {
  busy: boolean;
  error: string | null;
  onChooseFolder: () => Promise<void>;
  onSkip: () => void;
}

export function FolderSetupModal({
  busy,
  error,
  onChooseFolder,
  onSkip,
}: FolderSetupModalProps) {
  const { t } = useI18n();

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-setup-title"
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="folder-setup-title">{t.folderSetup.title}</h2>
        </div>
        <div className="modal-body">
          <p className="muted">{t.folderSetup.description}</p>
          {error && <div className="alert alert-error">{error}</div>}
          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onSkip}
              disabled={busy}
            >
              {t.folderSetup.skip}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void onChooseFolder()}
              disabled={busy}
            >
              <FolderOpen size={16} />
              {t.folderSetup.chooseButton}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
