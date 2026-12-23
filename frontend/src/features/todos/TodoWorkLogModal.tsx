import { useEffect, useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { IconClock, IconX } from '@tabler/icons-react';
import { computeSubitemProgress, computeTodoProgress } from '../../lib/todos';
import type { CreateTodoWorkLogInput, Todo, TodoWorkLog, UpdateTodoWorkLogInput } from '../../types';
import { Modal } from '../_primitives/Modal';

export type WorkLogModalCopy = {
  createTitle: string;
  editTitle: string;
  close: string;
  targetLabel: string;
  mainTargetPrefix: string;
  subitemTargetPrefix: string;
  targetCurrentProgress: (percent: number) => string;
  mainWithSubitemsHint: string;
  subitemTargetHint: (name: string) => string;
  soloTargetHint: string;
  contentLabel: string;
  contentPlaceholder: string;
  remarkLabel: string;
  remarkPlaceholder: string;
  progressLabel: string;
  compositeProgressText: (percent: number) => string;
  autoCompleteHint: string;
  cancel: string;
  save: string;
};

type TodoWorkLogModalProps = {
  isOpen: boolean;
  todo: Todo;
  initialSubitemId: string;
  editingLog: TodoWorkLog | null;
  saving: boolean;
  variant?: 'dialog' | 'sheet';
  copy: WorkLogModalCopy;
  onClose: () => void;
  onCreate: (input: CreateTodoWorkLogInput) => Promise<boolean>;
  onUpdate: (input: UpdateTodoWorkLogInput) => Promise<boolean>;
};

const PRESETS = [0, 25, 50, 75, 100];

export function TodoWorkLogModal({
  isOpen,
  todo,
  initialSubitemId,
  editingLog,
  saving,
  variant = 'dialog',
  copy,
  onClose,
  onCreate,
  onUpdate,
}: TodoWorkLogModalProps) {
  const fieldId = useId();
  const [targetSubitemId, setTargetSubitemId] = useState(initialSubitemId);
  const [content, setContent] = useState('');
  const [remark, setRemark] = useState('');
  const [progress, setProgress] = useState(0);

  const todoProgress = computeTodoProgress(todo);

  function getCurrentTargetProgress(subitemId: string) {
    if (subitemId) {
      const sub = todo.subitems.find((item) => item.id === subitemId);
      return sub ? computeSubitemProgress(sub) : 0;
    }
    return todoProgress.percent;
  }

  useEffect(() => {
    if (!isOpen) return;
    if (editingLog) {
      setTargetSubitemId(editingLog.subitemId);
      setContent(editingLog.content);
      setRemark(editingLog.remark);
      setProgress(editingLog.progressAfter ?? getCurrentTargetProgress(editingLog.subitemId));
      return;
    }
    const validSubitemId = todo.subitems.some((item) => item.id === initialSubitemId) ? initialSubitemId : '';
    setTargetSubitemId(validSubitemId);
    setContent('');
    setRemark('');
    setProgress(getCurrentTargetProgress(validSubitemId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingLog, initialSubitemId, todo.id]);

  const isEditMode = editingLog !== null;
  const selectedSubitem = targetSubitemId ? todo.subitems.find((item) => item.id === targetSubitemId) ?? null : null;
  const isMainWithSubitems = !targetSubitemId && todo.subitems.length > 0;
  const currentProgress = getCurrentTargetProgress(targetSubitemId);
  const progressTone = progress >= 100 ? 'is-complete' : progress > 0 ? 'is-active' : '';

  function handleTargetChange(nextSubitemId: string) {
    setTargetSubitemId(nextSubitemId);
    setProgress(getCurrentTargetProgress(nextSubitemId));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const trimmedContent = content.trim();

    if (isEditMode && editingLog) {
      const ok = await onUpdate({
        todoId: todo.id,
        id: editingLog.id,
        content: trimmedContent,
        remark: remark.trim(),
      });
      if (ok) onClose();
      return;
    }

    const ok = await onCreate({
      todoId: todo.id,
      subitemId: targetSubitemId,
      content: trimmedContent,
      remark: remark.trim(),
      updateProgress: !isMainWithSubitems,
      progress,
    });
    if (ok) onClose();
  }

  const heading = isEditMode ? copy.editTitle : copy.createTitle;
  const isSheet = variant === 'sheet';

  return (
    <Modal
      title={heading}
      open={isOpen}
      onClose={onClose}
      overlayClassName={isSheet ? 'modal-backdrop desktop-sheet-backdrop desktop-sheet-backdrop--top' : 'modal-backdrop'}
      contentClassName={isSheet ? 'work-log-modal work-log-modal--sheet' : 'work-log-modal'}
    >
      <div className="work-log-modal__header">
        <div className="work-log-modal__title">
          <span className="work-log-modal__icon" aria-hidden="true">
            <IconClock size={16} stroke={1.9} />
          </span>
          <h2>{heading}</h2>
        </div>
        <button
          type="button"
          className="icon-button work-log-modal__close"
          aria-label={copy.close}
          title={copy.close}
          disabled={saving}
          onClick={onClose}
        >
          <IconX size={16} stroke={2} aria-hidden="true" />
        </button>
      </div>

      <form className="work-log-modal__form" onSubmit={(event) => void handleSubmit(event)}>
        <div className="work-log-modal__body">
          {!isEditMode ? (
            <div className="work-log-modal__field">
              <label htmlFor={`${fieldId}-target`}>{copy.targetLabel}</label>
              <select
                id={`${fieldId}-target`}
                className="work-log-modal__select"
                value={targetSubitemId}
                disabled={saving}
                onChange={(event) => handleTargetChange(event.target.value)}
              >
                <option value="">{`${copy.mainTargetPrefix}${todo.title}`}</option>
                {todo.subitems.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {`${copy.subitemTargetPrefix}${sub.content} (${copy.targetCurrentProgress(computeSubitemProgress(sub))})`}
                  </option>
                ))}
              </select>
              <p className="work-log-modal__hint">
                {isMainWithSubitems
                  ? copy.mainWithSubitemsHint
                  : selectedSubitem
                    ? copy.subitemTargetHint(selectedSubitem.content)
                    : copy.soloTargetHint}
              </p>
            </div>
          ) : null}

          <div className="work-log-modal__field">
            <label htmlFor={`${fieldId}-content`}>{copy.contentLabel}</label>
            <textarea
              id={`${fieldId}-content`}
              autoFocus
              rows={3}
              disabled={saving}
              value={content}
              placeholder={copy.contentPlaceholder}
              onChange={(event) => setContent(event.target.value)}
            />
          </div>

          <div className="work-log-modal__field">
            <label htmlFor={`${fieldId}-remark`}>{copy.remarkLabel}</label>
            <input
              id={`${fieldId}-remark`}
              type="text"
              disabled={saving}
              value={remark}
              placeholder={copy.remarkPlaceholder}
              onChange={(event) => setRemark(event.target.value)}
            />
          </div>

          {!isEditMode ? (
            <div className={`work-log-modal__progress-card${isMainWithSubitems ? ' is-disabled' : ''}`}>
              <div className="work-log-modal__progress-top">
                <label htmlFor={`${fieldId}-progress`}>{copy.progressLabel}</label>
                <span className={`work-log-modal__progress-value ${isMainWithSubitems ? '' : progressTone}`}>
                  {isMainWithSubitems
                    ? copy.compositeProgressText(todoProgress.percent)
                    : `${currentProgress}% → ${progress}%`}
                </span>
              </div>
              <input
                id={`${fieldId}-progress`}
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={saving || isMainWithSubitems}
                value={isMainWithSubitems ? todoProgress.percent : progress}
                onChange={(event) => setProgress(Number(event.target.value))}
                className={`work-log-modal__range${!isMainWithSubitems && progress >= 100 ? ' is-complete' : ''}`}
                style={{ '--worklog-progress': `${isMainWithSubitems ? todoProgress.percent : progress}%` } as CSSProperties}
              />
              <div className="work-log-modal__presets">
                <div className="work-log-modal__preset-list">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`work-log-modal__preset${!isMainWithSubitems && progress === preset ? ' is-active' : ''}`}
                      disabled={saving || isMainWithSubitems}
                      onClick={() => setProgress(preset)}
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
                {!isMainWithSubitems && progress >= 100 ? (
                  <span className="work-log-modal__complete-hint">{copy.autoCompleteHint}</span>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className="work-log-modal__footer">
          <button type="button" className="dialog-button dialog-button--secondary" disabled={saving} onClick={onClose}>
            {copy.cancel}
          </button>
          <button
            type="submit"
            className="work-log-modal__submit"
            disabled={saving}
          >
            {copy.save}
          </button>
        </div>
      </form>
    </Modal>
  );
}
