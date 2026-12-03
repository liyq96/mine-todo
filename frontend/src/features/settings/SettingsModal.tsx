import { useEffect, useMemo, useState } from 'react';
import { IconFolderOpen, IconX } from '@tabler/icons-react';
import { RadioOptions } from '../_primitives/RadioOptions';
import { Modal } from '../_primitives/Modal';
import type { Locale, SettingsTab } from '../../appTypes';
import type { UpdateStatus } from '../../hooks/useAppUpdater';
import type { AppConfig, UpdateCheckResult, UpdateProgress } from '../../types';
import { AboutUpdateSection } from './AboutUpdateSection';
import type { UpdateCopy } from './AboutUpdateSection';

type SettingsCopy = {
  settingsTitle: string;
  close: string;
  tabs: Record<SettingsTab, string>;
  generalTitle: string;
  generalDescription: string;
  generalDataSection: string;
  generalBasicSection: string;
  dataTitle: string;
  dataDescription: string;
  directoryLabel: string;
  chooseDirectory: string;
  minimizeToTrayTitle: string;
  minimizeToTrayDescription: string;
  cancel: string;
  saveDirectory: string;
  languageTitle: string;
  languageDescription: string;
  languageLabel: string;
  shortcutsTitle: string;
  shortcutsDescription: string;
  shortcutGroups: Array<{
    title: string;
    items: Array<{ label: string; keys: string[] }>;
  }>;
  aboutTitle: string;
  aboutDescription: string;
  projectName: string;
  version: string;
  releaseDate: string;
  update: UpdateCopy;
  loading: string;
  switchDirectoryTitle: string;
  switchDirectoryDescription: string;
  switchDirectoryCopy: string;
  switchDirectoryCopyHint: string;
  switchDirectoryFresh: string;
  switchDirectoryFreshHint: string;
  languageOptions: Record<Locale, { label: string; hint: string }>;
};

type AppInfo = {
  name: string;
  version: string;
  releaseDate: string;
};

type SettingsModalProps = {
  error: string;
  isOpen: boolean;
  copy: SettingsCopy;
  locale: Locale;
  settingsTab: SettingsTab;
  config: AppConfig | null;
  traySupported: boolean;
  storageInput: string;
  saving: boolean;
  isDirectoryConfirmOpen: boolean;
  appInfo: AppInfo;
  updater: {
    status: UpdateStatus;
    result: UpdateCheckResult | null;
    progress: UpdateProgress;
    error: string;
    onCheck: () => void;
    onDownload: () => void;
    onCancelDownload: () => void;
    onInstall: () => void;
    onOpenReleasePage: () => void;
  };
  onClose: () => void;
  onTabChange: (tab: SettingsTab) => void;
  onBrowseStorageDir: () => void;
  onRequestStorageDirChange: () => void;
  onChangeLanguage: (language: Locale) => void;
  onToggleMinimizeToTray: (enabled: boolean) => void;
  onCloseDirectoryConfirm: () => void;
  onConfirmStorageDir: (mode: 'copy' | 'fresh') => void;
};

type SectionOption = {
  id: string;
  label: string;
};

export function SettingsModal({
  error,
  isOpen,
  copy,
  locale,
  settingsTab,
  config,
  traySupported,
  storageInput,
  saving,
  isDirectoryConfirmOpen,
  appInfo,
  updater,
  onClose,
  onTabChange,
  onBrowseStorageDir,
  onRequestStorageDirChange,
  onChangeLanguage,
  onToggleMinimizeToTray,
  onCloseDirectoryConfirm,
  onConfirmStorageDir,
}: SettingsModalProps) {
  const sections = useMemo<SectionOption[]>(() => {
    if (settingsTab === 'data') {
      const items: SectionOption[] = [{ id: 'data', label: copy.generalDataSection }];
      if (traySupported) {
        items.push({ id: 'basic', label: copy.generalBasicSection });
      }
      items.push({ id: 'language', label: copy.languageTitle });
      return items;
    }
    if (settingsTab === 'shortcuts') {
      return copy.shortcutGroups.map((group, index) => ({
        id: `shortcut-${index}`,
        label: group.title,
      }));
    }
    return [];
  }, [
    copy.generalBasicSection,
    copy.generalDataSection,
    copy.languageTitle,
    copy.shortcutGroups,
    settingsTab,
    traySupported,
  ]);

  const [selectedSectionByTab, setSelectedSectionByTab] = useState<Partial<Record<SettingsTab, string>>>({});
  const currentSectionId = selectedSectionByTab[settingsTab];
  const activeSectionId = sections.some((item) => item.id === currentSectionId)
    ? (currentSectionId as string)
    : (sections[0]?.id ?? '');

  useEffect(() => {
    if (!isOpen) {
      setSelectedSectionByTab({});
    }
  }, [isOpen]);

  function selectSection(sectionId: string) {
    setSelectedSectionByTab((current) => ({ ...current, [settingsTab]: sectionId }));
  }

  const activeShortcutGroup = settingsTab === 'shortcuts'
    ? copy.shortcutGroups[Math.max(0, Number(activeSectionId.replace('shortcut-', '')) || 0)]
    : null;

  return (
    <Modal title={copy.settingsTitle} open={isOpen} onClose={onClose} contentClassName="settings-modal">
      <div className="settings-modal__header">
        <h2>{copy.settingsTitle}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label={copy.close}>
          <IconX size={16} stroke={2} />
        </button>
      </div>

      <div className="settings-tabs">
        {(['data', 'shortcuts', 'about'] as SettingsTab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            className={`settings-tab ${settingsTab === tab ? 'is-active' : ''}`}
            onClick={() => onTabChange(tab)}
          >
            {copy.tabs[tab]}
          </button>
        ))}
      </div>

      <div className={`settings-layout${sections.length === 0 ? ' settings-layout--single' : ''}`}>
        {sections.length > 0 ? (
          <nav className="settings-subnav" aria-label={copy.tabs[settingsTab]}>
            {sections.map((section) => {
              const active = section.id === activeSectionId;
              return (
                <button
                  key={section.id}
                  type="button"
                  className={`settings-subnav__item${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => selectSection(section.id)}
                >
                  {section.label}
                </button>
              );
            })}
          </nav>
        ) : null}

        <div className="settings-panel">
          {error && !isDirectoryConfirmOpen ? <div className="error-banner" role="alert">{error}</div> : null}

          {settingsTab === 'data' && activeSectionId === 'data' ? (
            <section className="settings-pane">
              <div className="settings-pane__header">
                <h3>{copy.dataTitle}</h3>
                <p>{copy.dataDescription}</p>
              </div>

              <div className="settings-group__body">
                <label className="settings-field">
                  <span>{copy.directoryLabel}</span>
                  <div className="settings-path-row">
                    <div className="settings-path-value" title={storageInput}>
                      {storageInput || copy.loading}
                    </div>
                    <button
                      type="button"
                      className="settings-path-action"
                      onClick={onBrowseStorageDir}
                      disabled={saving}
                      aria-label={copy.chooseDirectory}
                      title={copy.chooseDirectory}
                    >
                      <IconFolderOpen size={16} stroke={2} />
                    </button>
                  </div>
                </label>
                <div className="settings-meta">{config?.dbPath ?? copy.loading}</div>
                <div className="settings-actions">
                  <button type="button" className="topbar-link" onClick={onClose}>
                    {copy.cancel}
                  </button>
                  <button
                    type="button"
                    className="topbar-link"
                    onClick={onRequestStorageDirChange}
                    disabled={saving || !storageInput.trim() || storageInput.trim() === config?.storageDir}
                  >
                    {copy.saveDirectory}
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {settingsTab === 'data' && activeSectionId === 'basic' && traySupported ? (
            <section className="settings-pane">
              <div className="settings-pane__header">
                <h3>{copy.generalBasicSection}</h3>
                <p>{copy.generalDescription}</p>
              </div>

              <div className="settings-group__list">
                <div className="settings-group__row">
                  <div className="settings-toggle-copy">
                    <strong>{copy.minimizeToTrayTitle}</strong>
                    <span>{copy.minimizeToTrayDescription}</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(config?.minimizeToTray)}
                    aria-label={copy.minimizeToTrayTitle}
                    className="settings-switch"
                    disabled={saving}
                    onClick={() => onToggleMinimizeToTray(!config?.minimizeToTray)}
                  >
                    <span className="settings-switch__thumb" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {settingsTab === 'data' && activeSectionId === 'language' ? (
            <section className="settings-pane">
              <div className="settings-pane__header">
                <h3>{copy.languageTitle}</h3>
                <p>{copy.languageDescription}</p>
              </div>
              <RadioOptions
                label={copy.languageLabel}
                value={locale}
                disabled={saving}
                onChange={onChangeLanguage}
                options={(['zh-CN', 'en-US'] as Locale[]).map((language) => ({ value: language, ...copy.languageOptions[language] }))}
              />
            </section>
          ) : null}

          {settingsTab === 'shortcuts' && activeShortcutGroup ? (
            <section className="settings-pane">
              <div className="settings-pane__header">
                <h3>{activeShortcutGroup.title}</h3>
                <p>{copy.shortcutsDescription}</p>
              </div>
              <div className="shortcut-list">
                {activeShortcutGroup.items.map((item) => (
                  <div key={item.label} className="shortcut-row">
                    <span>{item.label}</span>
                    <span className="shortcut-row__keys" aria-label={item.keys.join(' + ')}>
                      {item.keys.map((key) => <kbd key={key}>{key}</kbd>)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {settingsTab === 'about' ? (
            <section className="settings-pane">
              <div className="settings-pane__header">
                <h3>{copy.aboutTitle}</h3>
                <p>{copy.aboutDescription}</p>
              </div>
              <div className="about-grid">
                <div className="about-item">
                  <span>{copy.projectName}</span>
                  <strong>{appInfo.name}</strong>
                </div>
                <div className="about-item">
                  <span>{copy.version}</span>
                  <strong>{appInfo.version}</strong>
                </div>
                <div className="about-item">
                  <span>{copy.releaseDate}</span>
                  <strong>{appInfo.releaseDate}</strong>
                </div>
              </div>
              <AboutUpdateSection
                status={updater.status}
                result={updater.result}
                progress={updater.progress}
                error={updater.error}
                copy={copy.update}
                onCheck={updater.onCheck}
                onDownload={updater.onDownload}
                onCancelDownload={updater.onCancelDownload}
                onInstall={updater.onInstall}
                onOpenReleasePage={updater.onOpenReleasePage}
              />
            </section>
          ) : null}
        </div>
      </div>

      {isDirectoryConfirmOpen ? (
        <div className="settings-confirm-overlay">
          <div className="settings-confirm-card">
            <div className="settings-pane__header">
              <h3>{copy.switchDirectoryTitle}</h3>
              <p>{copy.switchDirectoryDescription}</p>
            </div>
            {error ? <div className="error-banner" role="alert">{error}</div> : null}
            <div className="language-options">
              <button
                type="button"
                className="language-option"
                onClick={() => onConfirmStorageDir('copy')}
                disabled={saving}
              >
                <span className="language-option__copy">
                  <strong>{copy.switchDirectoryCopy}</strong>
                  <span>{copy.switchDirectoryCopyHint}</span>
                </span>
              </button>
              <button
                type="button"
                className="language-option"
                onClick={() => onConfirmStorageDir('fresh')}
                disabled={saving}
              >
                <span className="language-option__copy">
                  <strong>{copy.switchDirectoryFresh}</strong>
                  <span>{copy.switchDirectoryFreshHint}</span>
                </span>
              </button>
            </div>
            <div className="settings-actions">
              <button
                type="button"
                className="topbar-link"
                onClick={onCloseDirectoryConfirm}
                disabled={saving}
              >
                {copy.cancel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
