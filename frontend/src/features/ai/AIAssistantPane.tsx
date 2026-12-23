import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertCircle,
  IconCheck,
  IconCopy,
  IconNote,
  IconPlayerStop,
  IconPlus,
  IconSend,
  IconSettings,
  IconSparkles,
} from '@tabler/icons-react';
import type { AIChatTurn } from '../../hooks/useAIChat';
import type { AIConfig } from '../../types';

export type AIAssistantCopy = {
  title: string;
  newChat: string;
  modelSettings: string;
  contextSummary: (todoCount: number, includeSubitems: boolean, includeWorkLogs: boolean) => string;
  welcomeTitle: string;
  welcomeDescription: string;
  noProfileTitle: string;
  noProfileDescription: string;
  configureModel: string;
  quickPromptsLabel: string;
  quickPrompts: Array<{ id: string; label: string; prompt: string }>;
  inputPlaceholder: string;
  send: string;
  stop: string;
  thinking: string;
  stoppedNote: string;
  copy: string;
  copied: string;
  saveToNote: string;
  savedToNote: string;
  modelPrefix: string;
};

type AIAssistantPaneProps = {
  copy: AIAssistantCopy;
  aiConfig: AIConfig;
  todoCount: number;
  messages: AIChatTurn[];
  selectedProfileId: string;
  isStreaming: boolean;
  savingNote: boolean;
  onSelectProfile: (profileId: string) => void;
  onSendMessage: (text: string) => void;
  onStopStreaming: () => void;
  onClearChat: () => void;
  onOpenSettings: () => void;
  onSaveAsNote: (turn: AIChatTurn) => Promise<void>;
};

function renderMarkdownHTML(markdown: string): string {
  return DOMPurify.sanitize(marked.parse(markdown || '', { breaks: true }) as string);
}

export function AIAssistantPane({
  copy,
  aiConfig,
  todoCount,
  messages,
  selectedProfileId,
  isStreaming,
  savingNote,
  onSelectProfile,
  onSendMessage,
  onStopStreaming,
  onClearChat,
  onOpenSettings,
  onSaveAsNote,
}: AIAssistantPaneProps) {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const hasProfiles = aiConfig.profiles.length > 0;
  const contextText = useMemo(
    () => copy.contextSummary(todoCount, aiConfig.includeSubitems, aiConfig.includeWorkLogs),
    [aiConfig.includeSubitems, aiConfig.includeWorkLogs, copy, todoCount],
  );

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages]);

  function submitCurrentInput() {
    const trimmed = input.trim();
    if (!trimmed || isStreaming || !hasProfiles) return;
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendMessage(trimmed);
  }

  async function handleCopy(turn: AIChatTurn) {
    if (!turn.content) return;
    try {
      await navigator.clipboard.writeText(turn.content);
      setCopiedId(turn.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === turn.id ? null : current));
      }, 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  }

  return (
    <section className="ai-workspace" aria-label={copy.title}>
      <header className="ai-workspace__toolbar">
        <div className="ai-workspace__toolbar-left">
          <span className="ai-workspace__title">
            <IconSparkles size={16} stroke={2} aria-hidden="true" />
            <span>{copy.title}</span>
          </span>

          {hasProfiles ? (
            <select
              className="ai-workspace__model-select"
              aria-label={copy.modelPrefix}
              value={selectedProfileId}
              disabled={isStreaming}
              onChange={(event) => onSelectProfile(event.target.value)}
            >
              {aiConfig.profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name} · {profile.model}
                </option>
              ))}
            </select>
          ) : null}

          <span className="ai-workspace__context-pill" title={contextText}>
            <span className="ai-workspace__context-dot" aria-hidden="true" />
            <span>{contextText}</span>
          </span>
        </div>

        <div className="ai-workspace__toolbar-actions">
          <button
            type="button"
            className="ai-toolbar-btn"
            disabled={messages.length === 0 && !isStreaming}
            onClick={onClearChat}
          >
            <IconPlus size={14} stroke={2.1} aria-hidden="true" />
            <span>{copy.newChat}</span>
          </button>
          <button
            type="button"
            className="ai-toolbar-btn"
            onClick={onOpenSettings}
          >
            <IconSettings size={14} stroke={1.9} aria-hidden="true" />
            <span>{copy.modelSettings}</span>
          </button>
        </div>
      </header>

      <div ref={scrollRef} className="ai-workspace__scroll">
        <div className="ai-workspace__thread">
          {!hasProfiles ? (
            <div className="ai-empty-setup">
              <div className="ai-empty-setup__icon">
                <IconSparkles size={22} stroke={1.8} />
              </div>
              <h3>{copy.noProfileTitle}</h3>
              <p>{copy.noProfileDescription}</p>
              <button type="button" className="ai-btn ai-btn--primary" onClick={onOpenSettings}>
                {copy.configureModel}
              </button>
            </div>
          ) : messages.length === 0 ? (
            <div className="ai-welcome">
              <div className="ai-welcome__icon">
                <IconSparkles size={20} stroke={1.9} />
              </div>
              <h3>{copy.welcomeTitle}</h3>
              <p>{copy.welcomeDescription}</p>
              <div className="ai-welcome__grid">
                {copy.quickPrompts.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="ai-welcome__card"
                    onClick={() => onSendMessage(item.prompt)}
                  >
                    <strong>{item.label}</strong>
                    <span>{item.prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((turn) => (
              <div
                key={turn.id}
                className={`ai-msg ${turn.role === 'user' ? 'ai-msg--user' : 'ai-msg--assistant'}`}
              >
                {turn.role === 'user' ? (
                  <div className="ai-msg__user-bubble">{turn.content}</div>
                ) : (
                  <article className="ai-msg__card">
                    {turn.streaming && !turn.content ? (
                      <div className="ai-msg__thinking" role="status">
                        <span className="ai-thinking-dots" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                        <span>{copy.thinking}</span>
                      </div>
                    ) : null}

                    {turn.content ? (
                      <div
                        className="markdown-body ai-msg__markdown"
                        dangerouslySetInnerHTML={{ __html: renderMarkdownHTML(turn.content) }}
                      />
                    ) : null}

                    {turn.error ? (
                      <div className="ai-msg__error" role="alert">
                        <IconAlertCircle size={15} stroke={2} />
                        <span>{turn.error}</span>
                      </div>
                    ) : null}

                    {turn.canceled ? (
                      <div className="ai-msg__canceled">{copy.stoppedNote}</div>
                    ) : null}

                    {!turn.streaming && turn.content ? (
                      <footer className="ai-msg__footer">
                        <span className="ai-msg__model">
                          {turn.model ? `${copy.modelPrefix}${turn.model}` : ''}
                        </span>
                        <div className="ai-msg__actions">
                          <button
                            type="button"
                            className="ai-msg__action"
                            onClick={() => void handleCopy(turn)}
                          >
                            {copiedId === turn.id ? (
                              <>
                                <IconCheck size={13} stroke={2.2} />
                                <span>{copy.copied}</span>
                              </>
                            ) : (
                              <>
                                <IconCopy size={13} stroke={2} />
                                <span>{copy.copy}</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            className={`ai-msg__action ai-msg__action--note${turn.savedNoteId ? ' is-saved' : ''}`}
                            disabled={savingNote || Boolean(turn.savedNoteId)}
                            onClick={() => void onSaveAsNote(turn)}
                          >
                            {turn.savedNoteId ? (
                              <>
                                <IconCheck size={13} stroke={2.2} />
                                <span>{copy.savedToNote}</span>
                              </>
                            ) : (
                              <>
                                <IconNote size={13} stroke={2} />
                                <span>{copy.saveToNote}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </footer>
                    ) : null}
                  </article>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="ai-workspace__composer-bar">
        <div className="ai-workspace__composer-inner">
          {hasProfiles ? (
            <div className="ai-quick-prompts">
              <span className="ai-quick-prompts__label">{copy.quickPromptsLabel}</span>
              {copy.quickPrompts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="ai-quick-chip"
                  disabled={isStreaming}
                  onClick={() => onSendMessage(item.prompt)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}

          <div className="ai-composer">
            <textarea
              ref={textareaRef}
              rows={1}
              className="ai-composer__input"
              value={input}
              disabled={!hasProfiles}
              placeholder={copy.inputPlaceholder}
              onChange={(event) => {
                setInput(event.target.value);
                const el = event.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
              }}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter'
                  && !event.shiftKey
                  && !event.nativeEvent.isComposing
                  && event.keyCode !== 229
                ) {
                  event.preventDefault();
                  submitCurrentInput();
                }
              }}
            />
            {isStreaming ? (
              <button
                type="button"
                className="ai-composer__btn ai-composer__btn--stop"
                onClick={onStopStreaming}
              >
                <IconPlayerStop size={14} stroke={2.2} />
                <span>{copy.stop}</span>
              </button>
            ) : (
              <button
                type="button"
                className="ai-composer__btn ai-composer__btn--send"
                disabled={!hasProfiles || !input.trim()}
                onClick={submitCurrentInput}
              >
                <span>{copy.send}</span>
                <IconSend size={14} stroke={2.1} />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
