import { IconAdjustmentsHorizontal, IconInfoCircle, IconX } from '@tabler/icons-react';
import type { CSSProperties } from 'react';
import { Modal } from '../_primitives/Modal';

type DesktopSettingsModalProps = {
  isOpen: boolean;
  value: number;
  supported: boolean;
  saving: boolean;
  error: string;
  copy: {
    title: string; close: string; transparency: string; hint: string;
    opaque: string; transparent: string; unsupported: string; saving: string; retry: string;
  };
  onChange: (value: number) => void;
  onClose: () => void;
  onRetry: () => void;
};

export function DesktopSettingsModal({ isOpen, value, supported, saving, error, copy, onChange, onClose, onRetry }: DesktopSettingsModalProps) {
  return (
    <Modal title={copy.title} open={isOpen} onClose={onClose} contentClassName="desktop-settings">
      <div className="desktop-settings__header">
        <div className="desktop-settings__title">
          <span className="desktop-settings__icon" aria-hidden="true"><IconAdjustmentsHorizontal size={18} stroke={1.7} /></span>
          <h2>{copy.title}</h2>
        </div>
        <button type="button" className="desktop-icon-button desktop-settings__close" aria-label={copy.close} title={copy.close} onClick={onClose}><IconX size={16} stroke={1.7} aria-hidden="true" /></button>
      </div>
      <div className="desktop-settings__control">
        <div className="desktop-settings__label">
          <label htmlFor="desktop-transparency">{copy.transparency}</label>
          <output htmlFor="desktop-transparency">{value}%</output>
        </div>
        <input id="desktop-transparency" className="desktop-settings__slider" type="range" min={0} max={80} step={1} value={value} disabled={!supported} aria-valuetext={`${value}%`} onChange={(event) => onChange(Number(event.target.value))} aria-describedby="desktop-transparency-hint" style={{ '--transparency-progress': `${value / 80 * 100}%` } as CSSProperties} />
        <div className="desktop-settings__range"><span>0% · {copy.opaque}</span><span>80% · {copy.transparent}</span></div>
      </div>
      <div className="desktop-settings__footer">
        <IconInfoCircle size={14} stroke={1.7} aria-hidden="true" />
        <p id="desktop-transparency-hint" className="desktop-settings__hint">{supported ? copy.hint : copy.unsupported}</p>
      </div>
      {error ? <div className="desktop-settings__error" role="alert"><span>{error}</span><button type="button" className="desktop-text-button" onClick={onRetry}>{copy.retry}</button></div> : null}
      {saving ? <span className="desktop-settings__hint" role="status">{copy.saving}</span> : null}
    </Modal>
  );
}
