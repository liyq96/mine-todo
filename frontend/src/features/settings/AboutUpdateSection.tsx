import { IconDownload, IconExternalLink, IconRefresh } from '@tabler/icons-react';
import type { UpdateStatus } from '../../hooks/useAppUpdater';
import type { UpdateCheckResult, UpdateProgress } from '../../types';

export type UpdateCopy = {
  sectionTitle: string;
  idleHint: string;
  checkButton: string;
  checking: string;
  upToDate: string;
  availableTitle: (version: string) => string;
  downloadButton: string;
  retryDownloadButton: string;
  downloading: (percent: number) => string;
  cancelDownload: string;
  readyHint: string;
  installButton: string;
  openFolderButton: string;
  installing: string;
  openReleasePage: string;
  manualHint: string;
  noAssetHint: string;
};

type AboutUpdateSectionProps = {
  status: UpdateStatus;
  result: UpdateCheckResult | null;
  progress: UpdateProgress;
  error: string;
  copy: UpdateCopy;
  onCheck: () => void;
  onDownload: () => void;
  onCancelDownload: () => void;
  onInstall: () => void;
  onOpenReleasePage: () => void;
};

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function AboutUpdateSection({
  status,
  result,
  progress,
  error,
  copy,
  onCheck,
  onDownload,
  onCancelDownload,
  onInstall,
  onOpenReleasePage,
}: AboutUpdateSectionProps) {
  const isBusy = status === 'checking' || status === 'downloading' || status === 'installing';
  const hasDownloadableAsset = Boolean(result?.hasUpdate && result.downloadUrl);

  return (
    <section className="settings-group">
      <h4>{copy.sectionTitle}</h4>
      <div className="settings-group__body update-panel">
        <div className="update-panel__row">
          <div className="update-panel__status">
            {status === 'idle' ? <span>{copy.idleHint}</span> : null}
            {status === 'checking' ? <span>{copy.checking}</span> : null}
            {status === 'up-to-date' ? <span className="update-panel__ok">{copy.upToDate}</span> : null}
            {(status === 'available' || status === 'downloading' || status === 'ready' || status === 'installing' || (status === 'error' && result?.hasUpdate)) && result ? (
              <div className="update-panel__found">
                <strong>{copy.availableTitle(result.latestVersion)}</strong>
                <span className="update-panel__meta">
                  {[result.releaseDate, formatBytes(result.assetSize)].filter(Boolean).join(' · ')}
                </span>
              </div>
            ) : null}
            {status === 'error' ? <span className="update-panel__error" role="alert">{error}</span> : null}
          </div>

          <button
            type="button"
            className="topbar-link update-action-button"
            disabled={isBusy}
            onClick={onCheck}
          >
            <IconRefresh size={14} stroke={2} aria-hidden="true" />
            <span>{status === 'checking' ? copy.checking : copy.checkButton}</span>
          </button>
        </div>

        {result?.hasUpdate ? (
          <>
            {result.notes ? (
              <div className="update-notes">{result.notes}</div>
            ) : null}

            {status === 'downloading' ? (
              <div className="update-progress">
                <div className="update-progress__meta">
                  <span>{copy.downloading(progress.percent)}</span>
                  <span>
                    {formatBytes(progress.downloaded)}
                    {progress.total > 0 ? ` / ${formatBytes(progress.total)}` : ''}
                  </span>
                </div>
                <div className="update-progress__track" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ width: `${progress.percent}%` }} />
                </div>
              </div>
            ) : null}

            {status === 'ready' ? (
              <p className="update-panel__hint">
                {result.canAutoInstall ? copy.readyHint : copy.manualHint}
              </p>
            ) : null}

            {!hasDownloadableAsset ? (
              <p className="update-panel__hint">{copy.noAssetHint}</p>
            ) : null}

            <div className="update-panel__actions">
              {(status === 'available' || status === 'error') && hasDownloadableAsset ? (
                <button type="button" className="update-primary-button" onClick={onDownload}>
                  <IconDownload size={14} stroke={2} aria-hidden="true" />
                  <span>{status === 'error' ? copy.retryDownloadButton : copy.downloadButton}</span>
                </button>
              ) : null}

              {status === 'downloading' ? (
                <button type="button" className="topbar-link" onClick={onCancelDownload}>
                  {copy.cancelDownload}
                </button>
              ) : null}

              {status === 'ready' ? (
                <button type="button" className="update-primary-button" onClick={onInstall}>
                  <IconDownload size={14} stroke={2} aria-hidden="true" />
                  <span>{result.canAutoInstall ? copy.installButton : copy.openFolderButton}</span>
                </button>
              ) : null}

              {status === 'installing' ? (
                <button type="button" className="update-primary-button" disabled>
                  <span>{copy.installing}</span>
                </button>
              ) : null}

              {result.releaseUrl ? (
                <button type="button" className="topbar-link update-action-button" onClick={onOpenReleasePage}>
                  <IconExternalLink size={14} stroke={2} aria-hidden="true" />
                  <span>{copy.openReleasePage}</span>
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
