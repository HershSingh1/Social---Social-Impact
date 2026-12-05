import { useEffect, useId, useState, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { ApiError, type Row } from '../api';
import { extras, text } from '../lib/json';

// Server error codes, in words. Matched against the message because Postgres puts the raise text there.
const SERVER_ERRORS: Record<string, string> = {
  last_admin: "That's the last admin. Make someone else an admin first.",
  owner_cannot_be_removed: "The owner can't be removed. Transfer ownership first.",
  member_not_found: "That person isn't a member of this group.",
  already_owner: 'That person already owns the group.',
  group_archived: 'This group is archived. Restore it first.',
  group_full: 'This group is full.',
  group_has_no_owner: 'This group has no owner, so this change would leave it without one.',
  invalid_display_name: 'Enter a display name (not blank, not too long).',
  invalid_group_name: 'Enter a group name (not blank, not too long).',
  invalid_reason: 'Enter a reason.',
  answers_locked: 'This plan has started, so answers are closed.',
  stale_revision: 'The plan changed. Review the latest details and try again.',
  maybe_not_supported: 'Maybe is available on plans made by a group vote.',
  organizer_cannot_decline: 'The organizer stays Going.',
  not_invited: 'This person has no active invitation to this plan.',
  not_a_member: 'This person is no longer an active member of the group.',
  idea_not_found: 'This idea is no longer on the selected list.',
  idea_done: 'This idea is already done.',
  invalid_progress: 'Enter a total from 1 to 1,000 and a completed count between zero and the total.',
  plan_ended: "That plan has already ended, so it can't be changed.",
  plan_is_draft: "That plan is still a draft, so it can't be changed here.",
  experience_removed: 'This listing was removed and can no longer be changed.',
  experience_unavailable: "That listing isn't available.",
  invalid_collection: 'Some collection fields need attention.',
  client_key_reused: 'That request was already used with different contents.',
  client_key_conflict: 'That request was already used with different contents.',
  user_not_found: 'User not found.', group_not_found: 'Group not found.', plan_not_found: 'Plan not found.', not_found: 'Not found.',
  version_conflict: 'Someone else changed this listing. Reload to see their changes.',
};

export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.isNotAdmin) return 'Your account is no longer an admin.';
    const code = Object.keys(SERVER_ERRORS).find(k => e.message.includes(k));
    return code ? SERVER_ERRORS[code]! : e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong.';
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner error" role="alert">
      <span>{message}</span>
      {onRetry && <button type="button" className="btn small" onClick={onRetry}>Try again</button>}
    </div>
  );
}

/**
 * Loading / Empty / Error / Ready for one query. A failed refetch keeps the rows on screen with a banner
 * above them; only a first load with no data shows the full error.
 */
export function DataState<T>({ query, isEmpty, empty, label, children }: {
  query: UseQueryResult<T>; isEmpty?: (d: T) => boolean; empty: string; label: string; children: (d: T) => ReactNode;
}) {
  if (query.data === undefined) {
    if (query.isError) return <ErrorBanner message={`Couldn't load ${label}. ${errorText(query.error)}`} onRetry={() => void query.refetch()} />;
    return <p className="state" role="status">Loading {label}…</p>;
  }
  return (
    <>
      {query.isError && <ErrorBanner message={`Couldn't refresh ${label}. Showing what was loaded earlier.`} onRetry={() => void query.refetch()} />}
      {isEmpty?.(query.data) ? <p className="state">{empty}</p> : children(query.data)}
    </>
  );
}

export function Field({ label, error, hint, children }: { label: string; error?: string | undefined; hint?: string; children: (p: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => ReactNode }) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': error || hint ? msgId : undefined })}
      {(error || hint) && <p id={msgId} className={error ? 'field-error' : 'hint'}>{error ?? hint}</p>}
    </div>
  );
}

export function TextField({ label, value, onChange, error, hint, type = 'text', ...rest }: {
  label: string; value: string; onChange: (v: string) => void; error?: string | undefined; hint?: string; type?: string; inputMode?: 'decimal' | 'numeric' | 'url'; placeholder?: string; disabled?: boolean;
}) {
  return <Field label={label} error={error} {...(hint ? { hint } : {})}>{p => <input {...p} {...rest} type={type} value={value} onChange={e => onChange(e.target.value)} />}</Field>;
}

export function Select<T extends string>({ label, value, onChange, options, error, disabled }: {
  label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string; disabled?: boolean }[]; error?: string | undefined; disabled?: boolean;
}) {
  return (
    <Field label={label} error={error}>
      {p => (
        <select {...p} disabled={disabled} value={value} onChange={e => onChange(e.target.value as T)}>
          {options.map(o => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
}

/** Status is always a word; the color only reinforces it. */
export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Pager({ page, onPage, count, size }: { page: number; onPage: (p: number) => void; count: number; size: number }) {
  return (
    <nav className="pager" aria-label="Pages">
      <button type="button" className="btn small" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page + 1}</span>
      <button type="button" className="btn small" disabled={count < size} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  );
}

/** Two-step button: the first press asks, the second does it. Destructive actions never fire on one click. */
export function ConfirmButton({ label, prompt, confirmLabel, onConfirm, busy, danger = true }: {
  label: string; prompt: string; confirmLabel?: string; onConfirm: () => void; busy?: boolean; danger?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className={`btn small ${danger ? 'danger' : ''}`} onClick={() => setAsking(true)} disabled={busy}>{label}</button>;
  return (
    <span className="confirm" role="group" aria-label={prompt}>
      <span>{prompt}</span>
      <button type="button" className={`btn small ${danger ? 'danger-solid' : 'primary'}`} disabled={busy} onClick={() => { onConfirm(); setAsking(false); }}>{confirmLabel ?? label}</button>
      <button type="button" className="btn small" onClick={() => setAsking(false)}>Cancel</button>
    </span>
  );
}

/** Dumps fields a screen doesn't know about, so a renamed key from the backend is still visible. */
export function MoreFields({ row, shown }: { row: Row; shown: string[] }) {
  const rest = extras(row, shown);
  if (rest.length === 0) return null;
  return (
    <details className="more">
      <summary>More fields ({rest.length})</summary>
      <KeyValues entries={rest} />
    </details>
  );
}

export function KeyValues({ entries }: { entries: [string, unknown][] }) {
  return (
    <dl className="kv">
      {entries.map(([k, v]) => (
        <div key={k}><dt>{k.replace(/_/g, ' ')}</dt><dd>{typeof v === 'object' && v !== null ? <code>{JSON.stringify(v)}</code> : text(v)}</dd></div>
      ))}
    </dl>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map(t => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} className={value === t.id ? 'on' : ''} onClick={() => onChange(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="pagehead"><h1>{title}</h1><div className="actions">{children}</div></header>;
}

export const Table = ({ caption, children }: { caption: string; children: ReactNode }) => (
  <div className="tablewrap"><table><caption className="sr">{caption}</caption>{children}</table></div>
);
