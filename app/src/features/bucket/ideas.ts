// TEC-182 (U2): Mine and group bucket lists with free-text ideas. Figma 4223:6286 (6.4 Bucket List), 4199:4471
// (add), 4171:1955 (switcher); fidelity unverified, built from the node IDs and existing patterns.
// Reads go through list_bucket_ideas, writes through set_bucket_idea (client_key makes a retry safe).
import { supabase } from '../../lib/supabase';
import { chicagoToday } from '../discovery/dates';
import { formatDate } from './collections';

export type IdeaScope = { kind: 'mine' } | { kind: 'group'; groupId: string };
export type BucketIdea = {
  id: string; scope: 'mine' | 'group'; groupId: string | null; experienceId: string | null; title: string;
  costCents: number | null; progressDone: number | null; progressTotal: number | null; endsOn: string | null;
  /** The server's verdict: end date before today in Austin and not done. */
  expired: boolean; doneAt: string | null; version: number; createdAt: string;
};
export type IdeaCursor = { done: number; ts: string; id: string };
export type IdeaPage = { items: BucketIdea[]; nextCursor: IdeaCursor | null };

/** Per account and list, so a second account on the same phone never sees the first one's cache. */
export const ideasKey = (userId: string, scope: IdeaScope) =>
  ['bucket-ideas', userId, scope.kind === 'mine' ? 'mine' : scope.groupId] as const;
export const IDEAS_PAGE_SIZE = 20;

type Row = {
  id: string; scope: 'mine' | 'group'; group_id: string | null; experience_id: string | null; title: string;
  cost_cents: number | null; progress_done: number | null; progress_total: number | null; ends_on: string | null;
  expired: boolean; done_at: string | null; version: number; created_at: string;
};
const fromRow = (r: Row): BucketIdea => ({
  id: r.id, scope: r.scope, groupId: r.group_id, experienceId: r.experience_id, title: r.title, costCents: r.cost_cents,
  progressDone: r.progress_done, progressTotal: r.progress_total, endsOn: r.ends_on, expired: r.expired, doneAt: r.done_at,
  version: r.version, createdAt: r.created_at,
});

export async function fetchIdeasPage(scope: IdeaScope, cursor: IdeaCursor | null): Promise<IdeaPage> {
  const { data, error } = await supabase.rpc('list_bucket_ideas', {
    scope: scope.kind, group_id: scope.kind === 'group' ? scope.groupId : null, cursor, limit: IDEAS_PAGE_SIZE,
  });
  if (error) throw error;
  const page = (data ?? { items: [], next_cursor: null }) as { items: Row[] | null; next_cursor: IdeaCursor | null };
  return { items: (page.items ?? []).map(fromRow), nextCursor: page.next_cursor ?? null };
}

export type IdeaDetail =
  | { kind: 'none' }
  | { kind: 'cost'; cents: number }
  | { kind: 'progress'; done: number; total: number }
  | { kind: 'end_date'; day: string };

export type NewIdea = { clientKey: string; scope: IdeaScope; title: string; detail: IdeaDetail; experienceId?: string };

/** Creates an idea. The same clientKey with the same fields returns the same idea, so a retry never duplicates. */
export async function addIdea(input: NewIdea): Promise<BucketIdea> {
  const { data, error } = await supabase.rpc('set_bucket_idea', {
    client_key: input.clientKey, group_id: input.scope.kind === 'group' ? input.scope.groupId : null,
    title: input.title.trim(),
    ...(input.experienceId ? { experience_id: input.experienceId } : {}),
    ...detailArgs(input.detail),
  });
  if (error) throw error;
  return fromRow(data as Row);
}

function detailArgs(d: IdeaDetail) {
  return {
    cost_cents: d.kind === 'cost' ? d.cents : null,
    progress_done: d.kind === 'progress' ? d.done : null,
    progress_total: d.kind === 'progress' ? d.total : null,
    ends_on: d.kind === 'end_date' ? d.day : null,
  };
}

export async function editIdea(idea: BucketIdea, clientKey: string, title: string, detail: IdeaDetail): Promise<BucketIdea> {
  const { data, error } = await supabase.rpc('edit_bucket_idea', {
    idea_id: idea.id, expected_version: idea.version, client_key: clientKey, title,
    ...detailArgs(detail),
  });
  if (error) throw error;
  return fromRow(data as Row);
}

/** Marks an idea done once. Doing it again (a retry, or another member) changes nothing. */
export async function markIdeaDone(idea: BucketIdea, clientKey: string): Promise<BucketIdea> {
  const { data, error } = await supabase.rpc('set_bucket_idea', {
    client_key: clientKey, idea_id: idea.id, expected_version: idea.version, done: true,
  });
  if (error) throw error;
  return fromRow(data as Row);
}

// ---- form rules, shared by the add sheet and its tests ----

export const TITLE_MAX = 120;
export type IdeaForm = {
  title: string; detail: 'none' | 'cost' | 'progress' | 'end_date';
  cost: string; done: string; total: string; endsOn: string;
};
export const emptyIdeaForm = (): IdeaForm => ({ title: '', detail: 'none', cost: '', done: '', total: '', endsOn: '' });
export function ideaFormFor(idea?: BucketIdea): IdeaForm {
  const form = emptyIdeaForm();
  if (!idea) return form;
  form.title = idea.title;
  if (idea.costCents !== null) return { ...form, detail: 'cost', cost: String(idea.costCents / 100) };
  if (idea.progressTotal !== null) return {
    ...form, detail: 'progress', done: String(idea.progressDone ?? 0), total: String(idea.progressTotal),
  };
  return idea.endsOn ? { ...form, detail: 'end_date', endsOn: idea.endsOn } : form;
}
export type IdeaFormErrors = Partial<Record<'title' | 'detail', string>>;

function isRealDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** Field errors, or the cleaned idea. Nothing is cleared: the caller keeps the form as typed. */
export function checkIdeaForm(form: IdeaForm, today = chicagoToday()): { errors: IdeaFormErrors } | { detail: IdeaDetail; title: string } {
  const errors: IdeaFormErrors = {};
  const title = form.title.trim();
  if (!title) errors.title = 'Say what you want to do.';
  else if (title.length > TITLE_MAX) errors.title = `Keep it to ${TITLE_MAX} characters.`;
  let detail: IdeaDetail = { kind: 'none' };
  if (form.detail === 'cost') {
    const dollars = form.cost.trim().replace(/^\$/, '');
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(dollars)) errors.detail = 'Enter a cost like 25 or 12.50.';
    else detail = { kind: 'cost', cents: Math.round(Number(dollars) * 100) };
  } else if (form.detail === 'progress') {
    const done = form.done.trim() === '' ? 0 : Number(form.done);
    const total = Number(form.total);
    if (!Number.isInteger(done) || !Number.isInteger(total) || form.total.trim() === '' || total < 1 || total > 1000 || done < 0 || done > total) {
      errors.detail = 'Enter how many are done and how many in all, for example 1 of 4.';
    } else detail = { kind: 'progress', done, total };
  } else if (form.detail === 'end_date') {
    const day = form.endsOn.trim();
    if (!isRealDay(day)) errors.detail = 'Enter the last day as YYYY-MM-DD, for example 2026-12-24.';
    else if (day < today) errors.detail = 'That day has passed. Pick today or later.';
    else detail = { kind: 'end_date', day };
  }
  return errors.title || errors.detail ? { errors } : { title, detail };
}

/** "$25", "$12.50", "Free", "2 of 4 done", "Ends Dec 5", "Ended Dec 1": words, never color alone. */
export function detailLine(i: BucketIdea): string | null {
  if (i.costCents !== null) return i.costCents === 0 ? 'Free' : `$${(i.costCents / 100).toFixed(i.costCents % 100 === 0 ? 0 : 2)}`;
  if (i.progressTotal !== null) return `${i.progressDone ?? 0} of ${i.progressTotal} done`;
  if (i.endsOn !== null) return `${i.expired ? 'Ended' : 'Ends'} ${formatDate(i.endsOn)}`;
  return null;
}

/** Where Plan this goes: New plan with the idea filled in. A catalog idea carries its activity, free text its title. */
export function planHref(i: BucketIdea, groupId: string | null): string {
  const params = [groupId ? `group=${encodeURIComponent(groupId)}` : '',
    i.experienceId ? `experience=${encodeURIComponent(i.experienceId)}` : `idea=${encodeURIComponent(i.title)}`].filter(Boolean);
  return `/round/new?${params.join('&')}`;
}

export const IDEA_FAILED = 'Couldn’t save that. Try again.';
export function ideaErrorMessage(error: unknown): string {
  const text = String((error as { message?: unknown } | null)?.message ?? '');
  if (text.includes('not_a_member')) return 'You’re no longer in this group.';
  if (text.includes('idea_not_found')) return 'This idea was removed.';
  if (text.includes('version_conflict')) return 'Someone changed this idea. Reload the list and try again.';
  return IDEA_FAILED;
}
