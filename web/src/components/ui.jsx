import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { useApp } from '../lib/context.jsx';

export function Panel({ title, note, action, children, className = '', ...props }) {
  return (
    <section className={`panel ${className}`} {...props}>
      {title && (
        <header className="panel-head">
          <div><h2>{title}</h2>{note && <p>{note}</p>}</div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export const Input = (props) => <input className="input" {...props} />;

export function Select({ options, ...props }) {
  return (
    <select className="input" {...props}>
      {Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  );
}

/** Native <dialog> gives focus trapping, Escape and focus return for free. */
export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="dialog" aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div>
        <header className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="btn btn-quiet btn-icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** A form that shows server errors inline and blocks double submission. */
export function Form({ onSubmit, submitLabel, onCancel, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await onSubmit(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      {children}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : submitLabel}</button>
      </div>
    </form>
  );
}

export function Confirm({ title, message, confirmLabel, onConfirm, onClose }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="muted" style={{ marginBottom: 20 }}>{message}</p>
      <div className="form-actions">
        <button className="btn" onClick={onClose}>Keep it</button>
        <button className="btn btn-primary" onClick={() => { onClose(); onConfirm(); }}>{confirmLabel}</button>
      </div>
    </Dialog>
  );
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>
      ))}
    </div>
  );
}

const THEMES = { light: 'sun', dark: 'moon', system: 'system' };

/** Cycles light, dark and system. Present on every screen. */
export function ThemeButton() {
  const { theme, setTheme } = useApp();
  const order = Object.keys(THEMES);
  const next = order[(order.indexOf(theme) + 1) % order.length];
  return (
    <button type="button" className="btn btn-quiet btn-icon" onClick={() => setTheme(next)}
      aria-label={`Theme: ${theme}. Switch to ${next}.`} title={`Theme: ${theme}`}>
      <Icon name={THEMES[theme]} />
    </button>
  );
}

export function ThemePicker() {
  const { theme, setTheme } = useApp();
  return (
    <Segmented label="Theme" value={theme} onChange={setTheme}
      options={Object.entries(THEMES).map(([key, icon]) => [key, <><Icon name={icon} size={14} />{key[0].toUpperCase() + key.slice(1)}</>])} />
  );
}

export const Meter = ({ value, over, label }) => (
  <div className={`meter ${over ? 'over' : ''}`} role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin="0" aria-valuemax="100">
    <i style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
  </div>
);

export function Empty({ title, children, action }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Loading and error states for anything built on useResource. */
export function Loading({ resource, children }) {
  if (resource.error) {
    return (
      <Panel>
        <Empty title="This didn’t load" action={<button className="btn" onClick={resource.retry}>Try again</button>}>
          {resource.error}
        </Empty>
      </Panel>
    );
  }
  if (!resource.data) {
    return (
      <div className="stack" aria-busy="true" aria-label="Loading">
        <div className="skeleton" style={{ height: 260 }} />
        <div className="skeleton" style={{ height: 180 }} />
      </div>
    );
  }
  return children(resource.data);
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => <div key={t.id} className={`toast toast-${t.kind}`}>{t.message}</div>)}
    </div>
  );
}

export function PageHead({ title, note, children }) {
  useEffect(() => { document.title = `${title} | FinIQ`; }, [title]);
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {note && <p className="muted">{note}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}
