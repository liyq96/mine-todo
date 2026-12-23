import { useEffect, useMemo, useState } from 'react';
import {
  IconAdjustmentsHorizontal,
  IconAlertCircle,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCircleCheck,
  IconEye,
  IconEyeOff,
  IconLock,
  IconPlugConnected,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import type {
  AIConfig,
  AIPresetId,
  AIProbeInput,
  AIProfile,
  AITestConnectionResult,
  SaveAIProfileInput,
  UpdateAIPreferencesInput,
} from '../../types';

export type AISettingsCopy = {
  modelsSectionTitle: string;
  addProfile: string;
  newProfileLabel: string;
  newProfileTitle: string;
  newProfileDescription: string;
  profileDescription: string;
  defaultBadge: string;
  currentDefaultBadge: string;
  setAsDefault: string;
  preferencesNav: string;
  enableTitle: string;
  enableDescription: string;
  presetsLabel: string;
  presets: Record<AIPresetId, string>;
  nameLabel: string;
  namePlaceholder: string;
  modelLabel: string;
  modelPlaceholder: string;
  fetchModels: string;
  fetchingModels: string;
  modelsPickerPlaceholder: string;
  modelsEmpty: string;
  baseUrlLabel: string;
  baseUrlPlaceholder: string;
  endpointPreviewPrefix: string;
  apiKeyLabel: string;
  apiKeyPlaceholder: string;
  apiKeyOptionalPlaceholder: string;
  apiKeySavedBadge: string;
  apiKeySecurityHint: string;
  replaceKey: string;
  cancelReplaceKey: string;
  clearKey: string;
  apiKeyWillClear: string;
  undoClearKey: string;
  showKey: string;
  hideKey: string;
  advancedTitle: string;
  temperatureLabel: string;
  temperatureHint: string;
  timeoutLabel: string;
  maxTokensLabel: string;
  deleteProfile: string;
  confirmDeleteProfile: string;
  cancel: string;
  testConnection: string;
  testingConnection: string;
  testSuccess: (latencyMs: number, model: string) => string;
  saveProfile: string;
  saving: string;
  profileSaved: string;
  preferencesTitle: string;
  preferencesDescription: string;
  includeSubitemsTitle: string;
  includeSubitemsDescription: string;
  includeWorkLogsTitle: string;
  includeWorkLogsDescription: string;
  customPromptLabel: string;
  customPromptPlaceholder: string;
  savePreferences: string;
  preferencesSaved: string;
  validationNameRequired: string;
  validationBaseUrlRequired: string;
  validationModelRequired: string;
};

type PresetTemplate = {
  id: AIPresetId;
  baseUrl: string;
  model: string;
  optionalKey?: boolean;
};

const PRESET_TEMPLATES: PresetTemplate[] = [
  { id: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { id: 'zhipu', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { id: 'kimi', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { id: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:14b', optionalKey: true },
  { id: 'custom', baseUrl: '', model: '' },
];

type ProfileFormDraft = {
  id: string;
  name: string;
  preset: AIPresetId;
  baseUrl: string;
  model: string;
  apiKey: string;
  clearApiKey: boolean;
  temperature: number;
  timeoutSeconds: number;
  maxTokens: number;
};

type Selection =
  | { kind: 'profile'; id: string }
  | { kind: 'new' }
  | { kind: 'preferences' };

export type AISettingsControllerProps = {
  config: AIConfig;
  saving: boolean;
  fetchingModels: boolean;
  testingConnection: boolean;
  onToggleEnabled: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
  onSaveProfile: (input: SaveAIProfileInput) => Promise<{ config?: AIConfig; error?: string }>;
  onDeleteProfile: (profileId: string) => Promise<{ config?: AIConfig; error?: string }>;
  onSetActiveProfile: (profileId: string) => Promise<{ config?: AIConfig; error?: string }>;
  onSavePreferences: (input: UpdateAIPreferencesInput) => Promise<{ ok: boolean; error?: string }>;
  onFetchModels: (input: AIProbeInput) => Promise<{ models?: string[]; error?: string }>;
  onTestConnection: (input: AIProbeInput) => Promise<{ result?: AITestConnectionResult; error?: string }>;
};

type AISettingsSectionProps = {
  copy: AISettingsCopy;
  ai: AISettingsControllerProps;
};

function createEmptyDraft(): ProfileFormDraft {
  return {
    id: '',
    name: '',
    preset: 'custom',
    baseUrl: '',
    model: '',
    apiKey: '',
    clearApiKey: false,
    temperature: 0.3,
    timeoutSeconds: 60,
    maxTokens: 2048,
  };
}

function draftFromProfile(profile: AIProfile): ProfileFormDraft {
  return {
    id: profile.id,
    name: profile.name,
    preset: profile.preset,
    baseUrl: profile.baseUrl,
    model: profile.model,
    apiKey: '',
    clearApiKey: false,
    temperature: profile.temperature,
    timeoutSeconds: profile.timeoutSeconds,
    maxTokens: profile.maxTokens,
  };
}

function formatChatEndpointPreview(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const cleaned = trimmed
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/models$/i, '')
    .replace(/\/+$/, '');
  return `${cleaned}/chat/completions`;
}

export function AISettingsSection({ copy, ai }: AISettingsSectionProps) {
  const { config } = ai;

  const [selection, setSelection] = useState<Selection>(() => {
    if (config.activeProfileId && config.profiles.some((p) => p.id === config.activeProfileId)) {
      return { kind: 'profile', id: config.activeProfileId };
    }
    if (config.profiles.length > 0) {
      return { kind: 'profile', id: config.profiles[0].id };
    }
    return { kind: 'new' };
  });

  const [draft, setDraft] = useState<ProfileFormDraft>(() => {
    const initial = config.profiles.find((p) => p.id === config.activeProfileId) ?? config.profiles[0];
    return initial ? draftFromProfile(initial) : createEmptyDraft();
  });

  const [replacingKey, setReplacingKey] = useState(false);
  const [showNewKey, setShowNewKey] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const [fetchedModels, setFetchedModels] = useState<string[] | null>(null);
  const [modelFilter, setModelFilter] = useState('');
  const [formError, setFormError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const [testFeedback, setTestFeedback] = useState<
    | { kind: 'success'; latencyMs: number; model: string }
    | { kind: 'error'; message: string }
    | null
  >(null);

  const [includeSubitems, setIncludeSubitems] = useState(config.includeSubitems);
  const [includeWorkLogs, setIncludeWorkLogs] = useState(config.includeWorkLogs);
  const [customPrompt, setCustomPrompt] = useState(config.customPrompt);
  const [prefSavedNotice, setPrefSavedNotice] = useState(false);

  useEffect(() => {
    setIncludeSubitems(config.includeSubitems);
    setIncludeWorkLogs(config.includeWorkLogs);
    setCustomPrompt(config.customPrompt);
  }, [config.includeSubitems, config.includeWorkLogs, config.customPrompt]);

  const selectedProfile = useMemo(() => {
    if (selection.kind !== 'profile') return null;
    return config.profiles.find((p) => p.id === selection.id) ?? null;
  }, [config.profiles, selection]);

  useEffect(() => {
    if (selection.kind === 'profile' && !selectedProfile) {
      const fallback = config.profiles[0];
      if (fallback) {
        setSelection({ kind: 'profile', id: fallback.id });
        setDraft(draftFromProfile(fallback));
      } else {
        setSelection({ kind: 'new' });
        setDraft(createEmptyDraft());
      }
    }
  }, [config.profiles, selectedProfile, selection.kind]);

  function resetTransientState() {
    setReplacingKey(false);
    setShowNewKey(false);
    setConfirmingDelete(false);
    setFetchedModels(null);
    setModelFilter('');
    setFormError('');
    setSaveNotice('');
    setTestFeedback(null);
    setPrefSavedNotice(false);
  }

  function selectProfile(profile: AIProfile) {
    resetTransientState();
    setSelection({ kind: 'profile', id: profile.id });
    setDraft(draftFromProfile(profile));
  }

  function startNewProfile() {
    resetTransientState();
    setSelection({ kind: 'new' });
    setDraft(createEmptyDraft());
  }

  function selectPreferences() {
    resetTransientState();
    setSelection({ kind: 'preferences' });
  }

  function applyPreset(presetId: AIPresetId) {
    const tpl = PRESET_TEMPLATES.find((item) => item.id === presetId);
    if (!tpl) return;
    setFormError('');
    setSaveNotice('');
    setTestFeedback(null);
    setFetchedModels(null);

    const allPresetNames = new Set(Object.values(copy.presets));
    const allPresetModels = new Set(PRESET_TEMPLATES.map((item) => item.model).filter(Boolean));
    setDraft((current) => {
      const nextName = (!current.name.trim() || allPresetNames.has(current.name.trim())) && presetId !== 'custom'
        ? copy.presets[presetId]
        : current.name;
      const nextModel = tpl.model && (!current.model.trim() || allPresetModels.has(current.model.trim()))
        ? tpl.model
        : current.model;
      return {
        ...current,
        preset: presetId,
        name: nextName,
        baseUrl: tpl.baseUrl || current.baseUrl,
        model: nextModel,
      };
    });
  }

  async function handleToggleEnabled() {
    setFormError('');
    const res = await ai.onToggleEnabled(!config.enabled);
    if (!res.ok && res.error) {
      setFormError(res.error);
    }
  }

  async function handleFetchModels() {
    setFormError('');
    setSaveNotice('');
    if (!draft.baseUrl.trim()) {
      setFormError(copy.validationBaseUrlRequired);
      return;
    }
    const res = await ai.onFetchModels({
      profileId: draft.id,
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      apiKey: draft.apiKey.trim(),
      clearApiKey: draft.clearApiKey,
      timeoutSeconds: draft.timeoutSeconds,
    });
    if (res.error) {
      setFormError(res.error);
      return;
    }
    setFetchedModels(res.models ?? []);
    setModelFilter('');
  }

  async function handleTestConnection() {
    setFormError('');
    setSaveNotice('');
    setTestFeedback(null);
    if (!draft.baseUrl.trim()) {
      setFormError(copy.validationBaseUrlRequired);
      return;
    }
    if (!draft.model.trim()) {
      setFormError(copy.validationModelRequired);
      return;
    }
    const res = await ai.onTestConnection({
      profileId: draft.id,
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      apiKey: draft.apiKey.trim(),
      clearApiKey: draft.clearApiKey,
      timeoutSeconds: draft.timeoutSeconds,
    });
    if (res.error) {
      setTestFeedback({ kind: 'error', message: res.error });
      return;
    }
    if (res.result) {
      setTestFeedback({
        kind: 'success',
        latencyMs: res.result.latencyMs,
        model: res.result.model,
      });
    }
  }

  async function handleSaveProfile() {
    setFormError('');
    setSaveNotice('');
    if (!draft.name.trim()) {
      setFormError(copy.validationNameRequired);
      return;
    }
    if (!draft.baseUrl.trim()) {
      setFormError(copy.validationBaseUrlRequired);
      return;
    }
    if (!draft.model.trim()) {
      setFormError(copy.validationModelRequired);
      return;
    }

    const previousIds = new Set(config.profiles.map((p) => p.id));
    const res = await ai.onSaveProfile({
      id: draft.id,
      name: draft.name.trim(),
      preset: draft.preset,
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      apiKey: draft.apiKey.trim(),
      clearApiKey: draft.clearApiKey,
      temperature: draft.temperature,
      timeoutSeconds: draft.timeoutSeconds,
      maxTokens: draft.maxTokens,
      setAsActive: !draft.id && config.profiles.length === 0,
    });
    if (res.error) {
      setFormError(res.error);
      return;
    }
    if (res.config) {
      const saved = draft.id
        ? res.config.profiles.find((p) => p.id === draft.id)
        : res.config.profiles.find((p) => !previousIds.has(p.id)) ?? res.config.profiles[res.config.profiles.length - 1];
      if (saved) {
        setSelection({ kind: 'profile', id: saved.id });
        setDraft(draftFromProfile(saved));
      }
      // Immediately purge any unsaved plaintext key from component memory.
      setReplacingKey(false);
      setShowNewKey(false);
      setConfirmingDelete(false);
      setSaveNotice(copy.profileSaved);
    }
  }

  async function handleDeleteProfile() {
    if (!selectedProfile) return;
    setFormError('');
    const res = await ai.onDeleteProfile(selectedProfile.id);
    if (res.error) {
      setFormError(res.error);
      return;
    }
    resetTransientState();
    const nextFirst = res.config?.profiles[0];
    if (nextFirst) {
      setSelection({ kind: 'profile', id: nextFirst.id });
      setDraft(draftFromProfile(nextFirst));
    } else {
      setSelection({ kind: 'new' });
      setDraft(createEmptyDraft());
    }
  }

  async function handleSetAsDefault() {
    if (!selectedProfile) return;
    setFormError('');
    const res = await ai.onSetActiveProfile(selectedProfile.id);
    if (res.error) {
      setFormError(res.error);
    }
  }

  async function handleSavePreferences() {
    setFormError('');
    setPrefSavedNotice(false);
    const res = await ai.onSavePreferences({
      includeSubitems,
      includeWorkLogs,
      customPrompt,
    });
    if (!res.ok && res.error) {
      setFormError(res.error);
      return;
    }
    setPrefSavedNotice(true);
  }

  const filteredModels = useMemo(() => {
    if (!fetchedModels) return [];
    const query = modelFilter.trim().toLowerCase();
    if (!query) return fetchedModels;
    return fetchedModels.filter((item) => item.toLowerCase().includes(query));
  }, [fetchedModels, modelFilter]);

  const endpointPreview = formatChatEndpointPreview(draft.baseUrl);
  const isDefaultSelected = Boolean(selectedProfile && config.activeProfileId === selectedProfile.id);
  const hasSavedKeyLocked = Boolean(selectedProfile?.hasApiKey && !draft.clearApiKey && !replacingKey);
  const temperaturePercent = Math.max(0, Math.min(100, (draft.temperature / 2) * 100));
  const isOllama = draft.preset === 'ollama';

  return (
    <div className="settings-layout ai-settings-layout">
      <nav className="settings-subnav ai-subnav" aria-label={copy.modelsSectionTitle}>
        <div className="ai-subnav__section-head">
          <span>{copy.modelsSectionTitle}</span>
          <button
            type="button"
            className="ai-subnav__add"
            onClick={startNewProfile}
            disabled={ai.saving}
            aria-label={copy.addProfile}
            title={copy.addProfile}
          >
            <IconPlus size={14} stroke={2.2} />
          </button>
        </div>

        <div className="ai-subnav__list">
          {config.profiles.map((profile) => {
            const active = selection.kind === 'profile' && selection.id === profile.id;
            const isDefault = config.activeProfileId === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                className={`settings-subnav__item ai-profile-nav${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => selectProfile(profile)}
              >
                <span className="ai-profile-nav__row">
                  <span className="ai-profile-nav__name">{profile.name}</span>
                  {isDefault ? <span className="ai-badge ai-badge--default">{copy.defaultBadge}</span> : null}
                </span>
                <span className="ai-profile-nav__model">{profile.model}</span>
              </button>
            );
          })}

          {selection.kind === 'new' ? (
            <button
              type="button"
              className="settings-subnav__item ai-profile-nav is-active"
              aria-current="page"
              onClick={startNewProfile}
            >
              <span className="ai-profile-nav__row">
                <span className="ai-profile-nav__name">{draft.name.trim() || copy.newProfileLabel}</span>
              </span>
              <span className="ai-profile-nav__model">{draft.model.trim() || copy.presets[draft.preset]}</span>
            </button>
          ) : null}
        </div>

        <div className="ai-subnav__divider" />

        <button
          type="button"
          className={`settings-subnav__item ai-subnav__pref${selection.kind === 'preferences' ? ' is-active' : ''}`}
          aria-current={selection.kind === 'preferences' ? 'page' : undefined}
          onClick={selectPreferences}
        >
          <IconAdjustmentsHorizontal size={15} stroke={1.9} />
          <span>{copy.preferencesNav}</span>
        </button>

        <div className="ai-subnav__footer">
          <div className="ai-enable-card">
            <div className="ai-enable-card__copy">
              <strong>{copy.enableTitle}</strong>
              <span>{copy.enableDescription}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.enabled}
              aria-label={copy.enableTitle}
              className="settings-switch ai-switch"
              disabled={ai.saving}
              onClick={() => void handleToggleEnabled()}
            >
              <span className="settings-switch__thumb" aria-hidden="true" />
            </button>
          </div>
        </div>
      </nav>

      <div className="settings-panel">
        {formError ? (
          <div className="error-banner ai-error-banner" role="alert">
            {formError}
          </div>
        ) : null}

        {selection.kind === 'preferences' ? (
          <section className="settings-pane ai-pane">
            <div className="settings-pane__header">
              <h3>{copy.preferencesTitle}</h3>
              <p>{copy.preferencesDescription}</p>
            </div>

            <div className="settings-group__list">
              <div className="settings-group__row">
                <div className="settings-toggle-copy">
                  <strong>{copy.includeSubitemsTitle}</strong>
                  <span>{copy.includeSubitemsDescription}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeSubitems}
                  aria-label={copy.includeSubitemsTitle}
                  className="settings-switch ai-switch"
                  disabled={ai.saving}
                  onClick={() => {
                    setIncludeSubitems((value) => !value);
                    setPrefSavedNotice(false);
                  }}
                >
                  <span className="settings-switch__thumb" aria-hidden="true" />
                </button>
              </div>

              <div className="settings-group__row">
                <div className="settings-toggle-copy">
                  <strong>{copy.includeWorkLogsTitle}</strong>
                  <span>{copy.includeWorkLogsDescription}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeWorkLogs}
                  aria-label={copy.includeWorkLogsTitle}
                  className="settings-switch ai-switch"
                  disabled={ai.saving}
                  onClick={() => {
                    setIncludeWorkLogs((value) => !value);
                    setPrefSavedNotice(false);
                  }}
                >
                  <span className="settings-switch__thumb" aria-hidden="true" />
                </button>
              </div>
            </div>

            <label className="settings-field">
              <span>{copy.customPromptLabel}</span>
              <textarea
                className="ai-textarea"
                rows={4}
                value={customPrompt}
                placeholder={copy.customPromptPlaceholder}
                disabled={ai.saving}
                onChange={(event) => {
                  setCustomPrompt(event.target.value);
                  setPrefSavedNotice(false);
                }}
              />
            </label>

            <div className="ai-footer-bar">
              <div className="ai-footer-bar__left">
                {prefSavedNotice ? (
                  <span className="ai-inline-saved">
                    <IconCircleCheck size={15} stroke={2} />
                    {copy.preferencesSaved}
                  </span>
                ) : null}
              </div>
              <div className="ai-footer-bar__right">
                <button
                  type="button"
                  className="ai-btn ai-btn--primary"
                  disabled={ai.saving}
                  onClick={() => void handleSavePreferences()}
                >
                  {ai.saving ? copy.saving : copy.savePreferences}
                </button>
              </div>
            </div>
          </section>
        ) : (
          <section className="settings-pane ai-pane">
            <div className="ai-pane__top">
              <div className="settings-pane__header">
                <h3>{selectedProfile ? selectedProfile.name : copy.newProfileTitle}</h3>
                <p>{selectedProfile ? copy.profileDescription : copy.newProfileDescription}</p>
              </div>
              {selectedProfile ? (
                isDefaultSelected ? (
                  <span className="ai-default-pill">
                    <IconCheck size={13} stroke={2.4} />
                    {copy.currentDefaultBadge}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="ai-btn ai-btn--ghost"
                    disabled={ai.saving}
                    onClick={() => void handleSetAsDefault()}
                  >
                    {copy.setAsDefault}
                  </button>
                )
              ) : null}
            </div>

            <div className="ai-presets">
              <span className="ai-presets__label">{copy.presetsLabel}</span>
              <div className="ai-presets__list">
                {PRESET_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className={`ai-preset-chip${draft.preset === tpl.id ? ' is-active' : ''}`}
                    onClick={() => applyPreset(tpl.id)}
                  >
                    {copy.presets[tpl.id]}
                  </button>
                ))}
              </div>
            </div>

            <div className="ai-form-grid">
              <label className="settings-field">
                <span>{copy.nameLabel}</span>
                <input
                  type="text"
                  value={draft.name}
                  placeholder={copy.namePlaceholder}
                  disabled={ai.saving}
                  onChange={(event) => {
                    setSaveNotice('');
                    setDraft((current) => ({ ...current, name: event.target.value }));
                  }}
                />
              </label>

              <div className="settings-field">
                <span>{copy.modelLabel}</span>
                <div className="ai-input-group">
                  <input
                    type="text"
                    value={draft.model}
                    placeholder={copy.modelPlaceholder}
                    disabled={ai.saving}
                    onChange={(event) => {
                      setSaveNotice('');
                      setTestFeedback(null);
                      setDraft((current) => ({ ...current, model: event.target.value }));
                    }}
                  />
                  <button
                    type="button"
                    className="ai-btn ai-btn--subtle"
                    disabled={ai.fetchingModels || ai.saving || !draft.baseUrl.trim()}
                    onClick={() => void handleFetchModels()}
                  >
                    <IconRefresh size={14} stroke={2} className={ai.fetchingModels ? 'ai-spin' : undefined} />
                    <span>{ai.fetchingModels ? copy.fetchingModels : copy.fetchModels}</span>
                  </button>
                </div>
              </div>
            </div>

            {fetchedModels !== null ? (
              <div className="ai-models-picker">
                <div className="ai-models-picker__search">
                  <IconSearch size={14} stroke={2} />
                  <input
                    type="text"
                    value={modelFilter}
                    placeholder={copy.modelsPickerPlaceholder}
                    onChange={(event) => setModelFilter(event.target.value)}
                  />
                  <button
                    type="button"
                    className="ai-link-btn"
                    onClick={() => setFetchedModels(null)}
                  >
                    {copy.cancel}
                  </button>
                </div>
                {filteredModels.length === 0 ? (
                  <div className="ai-models-picker__empty">{copy.modelsEmpty}</div>
                ) : (
                  <div className="ai-models-picker__list">
                    {filteredModels.map((modelId) => (
                      <button
                        key={modelId}
                        type="button"
                        className={`ai-models-picker__item${draft.model === modelId ? ' is-selected' : ''}`}
                        onClick={() => {
                          setDraft((current) => ({ ...current, model: modelId }));
                          setFetchedModels(null);
                          setSaveNotice('');
                          setTestFeedback(null);
                        }}
                      >
                        <span>{modelId}</span>
                        {draft.model === modelId ? <IconCheck size={14} stroke={2.2} /> : null}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            <div className="settings-field">
              <span>{copy.baseUrlLabel}</span>
              <input
                type="url"
                value={draft.baseUrl}
                placeholder={copy.baseUrlPlaceholder}
                disabled={ai.saving}
                onChange={(event) => {
                  setSaveNotice('');
                  setTestFeedback(null);
                  setDraft((current) => ({ ...current, baseUrl: event.target.value }));
                }}
              />
              {endpointPreview ? (
                <div className="ai-endpoint-preview">
                  <span>{copy.endpointPreviewPrefix}</span>
                  <code>{endpointPreview}</code>
                </div>
              ) : null}
            </div>

            <div className="settings-field">
              <span>{copy.apiKeyLabel}</span>
              {hasSavedKeyLocked ? (
                <div className="ai-key-locked">
                  <div className="ai-key-locked__info">
                    <span className="ai-key-locked__badge">
                      <IconLock size={13} stroke={2.2} />
                      {copy.apiKeySavedBadge}
                    </span>
                    <code className="ai-key-locked__preview">{selectedProfile?.apiKeyPreview || '••••'}</code>
                  </div>
                  <div className="ai-key-locked__actions">
                    <button
                      type="button"
                      className="ai-link-btn"
                      disabled={ai.saving}
                      onClick={() => {
                        setReplacingKey(true);
                        setShowNewKey(false);
                        setSaveNotice('');
                      }}
                    >
                      {copy.replaceKey}
                    </button>
                    <button
                      type="button"
                      className="ai-link-btn ai-link-btn--danger"
                      disabled={ai.saving}
                      onClick={() => {
                        setDraft((current) => ({ ...current, apiKey: '', clearApiKey: true }));
                        setReplacingKey(false);
                        setShowNewKey(false);
                        setSaveNotice('');
                        setTestFeedback(null);
                      }}
                    >
                      {copy.clearKey}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {draft.clearApiKey && selectedProfile?.hasApiKey ? (
                    <div className="ai-key-clear-banner">
                      <span>{copy.apiKeyWillClear}</span>
                      <button
                        type="button"
                        className="ai-link-btn"
                        onClick={() => setDraft((current) => ({ ...current, clearApiKey: false }))}
                      >
                        {copy.undoClearKey}
                      </button>
                    </div>
                  ) : null}
                  <div className="ai-input-group">
                    <div className="ai-password-wrap">
                      <input
                        type={showNewKey ? 'text' : 'password'}
                        value={draft.apiKey}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={isOllama ? copy.apiKeyOptionalPlaceholder : copy.apiKeyPlaceholder}
                        disabled={ai.saving}
                        onChange={(event) => {
                          setSaveNotice('');
                          setTestFeedback(null);
                          setDraft((current) => ({
                            ...current,
                            apiKey: event.target.value,
                            clearApiKey: event.target.value.trim() ? false : current.clearApiKey,
                          }));
                        }}
                      />
                      <button
                        type="button"
                        className="ai-eye-btn"
                        aria-label={showNewKey ? copy.hideKey : copy.showKey}
                        title={showNewKey ? copy.hideKey : copy.showKey}
                        onClick={() => setShowNewKey((value) => !value)}
                      >
                        {showNewKey ? <IconEyeOff size={15} stroke={2} /> : <IconEye size={15} stroke={2} />}
                      </button>
                    </div>
                    {replacingKey ? (
                      <button
                        type="button"
                        className="ai-btn ai-btn--subtle"
                        onClick={() => {
                          setReplacingKey(false);
                          setShowNewKey(false);
                          setDraft((current) => ({ ...current, apiKey: '' }));
                        }}
                      >
                        {copy.cancelReplaceKey}
                      </button>
                    ) : null}
                  </div>
                </>
              )}
              <div className="ai-security-hint">
                <IconLock size={12} stroke={2} />
                <span>{copy.apiKeySecurityHint}</span>
              </div>
            </div>

            <div className="ai-advanced">
              <button
                type="button"
                className="ai-advanced__toggle"
                aria-expanded={advancedOpen}
                onClick={() => setAdvancedOpen((value) => !value)}
              >
                <span className="ai-advanced__title">
                  {advancedOpen ? <IconChevronDown size={15} stroke={2} /> : <IconChevronRight size={15} stroke={2} />}
                  <span>{copy.advancedTitle}</span>
                </span>
                <span className="ai-advanced__summary">
                  T={draft.temperature.toFixed(1)} · {draft.timeoutSeconds}s · {draft.maxTokens}
                </span>
              </button>

              {advancedOpen ? (
                <div className="ai-advanced__body">
                  <div className="ai-slider-field">
                    <div className="ai-slider-field__head">
                      <span>{copy.temperatureLabel}</span>
                      <strong>{draft.temperature.toFixed(1)}</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.1}
                      value={draft.temperature}
                      className="ai-range"
                      style={{
                        background: `linear-gradient(to right, var(--color-blue) 0%, var(--color-blue) ${temperaturePercent}%, var(--progress-track) ${temperaturePercent}%, var(--progress-track) 100%)`,
                      }}
                      onChange={(event) => {
                        setSaveNotice('');
                        setDraft((current) => ({ ...current, temperature: Number(event.target.value) }));
                      }}
                    />
                    <span className="ai-slider-field__hint">{copy.temperatureHint}</span>
                  </div>

                  <div className="ai-form-grid">
                    <label className="settings-field">
                      <span>{copy.timeoutLabel}</span>
                      <input
                        type="number"
                        min={5}
                        max={300}
                        value={draft.timeoutSeconds}
                        onChange={(event) => {
                          setSaveNotice('');
                          setDraft((current) => ({
                            ...current,
                            timeoutSeconds: Math.max(5, Math.min(300, Number(event.target.value) || 60)),
                          }));
                        }}
                      />
                    </label>
                    <label className="settings-field">
                      <span>{copy.maxTokensLabel}</span>
                      <input
                        type="number"
                        min={64}
                        max={128000}
                        step={256}
                        value={draft.maxTokens}
                        onChange={(event) => {
                          setSaveNotice('');
                          setDraft((current) => ({
                            ...current,
                            maxTokens: Math.max(64, Math.min(128000, Number(event.target.value) || 2048)),
                          }));
                        }}
                      />
                    </label>
                  </div>
                </div>
              ) : null}
            </div>

            {testFeedback ? (
              <div
                className={`ai-feedback ${testFeedback.kind === 'success' ? 'ai-feedback--success' : 'ai-feedback--error'}`}
                role={testFeedback.kind === 'error' ? 'alert' : 'status'}
              >
                {testFeedback.kind === 'success' ? (
                  <>
                    <IconCircleCheck size={16} stroke={2} />
                    <span>{copy.testSuccess(testFeedback.latencyMs, testFeedback.model)}</span>
                  </>
                ) : (
                  <>
                    <IconAlertCircle size={16} stroke={2} />
                    <span>{testFeedback.message}</span>
                  </>
                )}
              </div>
            ) : null}

            <div className="ai-footer-bar">
              <div className="ai-footer-bar__left">
                {selectedProfile ? (
                  confirmingDelete ? (
                    <div className="ai-delete-confirm">
                      <button
                        type="button"
                        className="ai-btn ai-btn--danger"
                        disabled={ai.saving}
                        onClick={() => void handleDeleteProfile()}
                      >
                        {copy.confirmDeleteProfile}
                      </button>
                      <button
                        type="button"
                        className="ai-btn ai-btn--ghost"
                        disabled={ai.saving}
                        onClick={() => setConfirmingDelete(false)}
                      >
                        {copy.cancel}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="ai-btn ai-btn--danger-ghost"
                      disabled={ai.saving}
                      onClick={() => setConfirmingDelete(true)}
                    >
                      <IconTrash size={14} stroke={2} />
                      <span>{copy.deleteProfile}</span>
                    </button>
                  )
                ) : null}
                {saveNotice ? (
                  <span className="ai-inline-saved">
                    <IconCircleCheck size={15} stroke={2} />
                    {saveNotice}
                  </span>
                ) : null}
              </div>

              <div className="ai-footer-bar__right">
                <button
                  type="button"
                  className="ai-btn ai-btn--subtle"
                  disabled={ai.testingConnection || ai.saving || !draft.baseUrl.trim() || !draft.model.trim()}
                  onClick={() => void handleTestConnection()}
                >
                  <IconPlugConnected size={14} stroke={2} />
                  <span>{ai.testingConnection ? copy.testingConnection : copy.testConnection}</span>
                </button>
                <button
                  type="button"
                  className="ai-btn ai-btn--primary"
                  disabled={ai.saving}
                  onClick={() => void handleSaveProfile()}
                >
                  {ai.saving ? copy.saving : copy.saveProfile}
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
