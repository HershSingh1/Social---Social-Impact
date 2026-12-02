import type {
  AlbumItem, BucketGroupItem, BucketIdea, BucketPersonalItem, InterestAnswer, InterestAnswers, ProfileScreen, ProfileStats,
} from './profileBucketAlbumTypes';

// Pure helpers for the Profile, Bucket list and Album studio screens. Wording follows the mobile app and the
// Figma frames named on each screen.

// ---- Profile (Figma 6.3 My Profile, 4223:6224) ------------------------------------------------------

export const ANSWERS: InterestAnswer[] = ['yes', 'maybe', 'no'];
export const ANSWER_LABEL: Record<InterestAnswer, string> = { yes: 'Yes', maybe: 'Maybe', no: 'No' };
export const isAnswer = (v: unknown): v is InterestAnswer => v === 'yes' || v === 'maybe' || v === 'no';

/** "food_trucks" -> "Food trucks": the chip label for an interest category. */
export function interestLabel(category: string): string {
  const words = category.replace(/_/g, ' ').trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : category;
}

/** The interests rows as one object. A row with an answer outside yes/maybe/no is left out. */
export function answersFromInterests(interests: ProfileScreen['interests']): InterestAnswers {
  const out: InterestAnswers = {};
  for (const row of interests) if (isAnswer(row.answer)) out[row.category] = row.answer;
  return out;
}

export type InterestGroup = { answer: InterestAnswer; label: string; categories: string[] };

/** Categories grouped by answer, in the vocabulary's order (rows the vocabulary doesn't know come last, by name). */
export function groupInterests(answers: InterestAnswers, vocabulary: string[]): InterestGroup[] {
  const known = new Set(vocabulary);
  const order = [...vocabulary, ...Object.keys(answers).filter(c => !known.has(c)).sort()];
  return ANSWERS.map(answer => ({ answer, label: ANSWER_LABEL[answer], categories: order.filter(c => answers[c] === answer) }));
}

export type AnswerChange = { category: string; from: InterestAnswer | null; to: InterestAnswer | null };

/** Draft is category -> answer, or '' / absent for "not answered". Returns what saving would change. */
export function diffAnswers(saved: InterestAnswers, draft: Record<string, InterestAnswer | ''>): AnswerChange[] {
  const keys = [...new Set([...Object.keys(saved), ...Object.keys(draft)])].sort();
  const out: AnswerChange[] = [];
  for (const category of keys) {
    const from = saved[category] ?? null;
    const raw = draft[category];
    const to = raw && isAnswer(raw) ? raw : null;
    if (from !== to) out.push({ category, from, to });
  }
  return out;
}

/** The object admin_set_user_interests takes: only answered categories. It replaces every row the user has. */
export function answersPayload(draft: Record<string, InterestAnswer | ''>): InterestAnswers {
  const out: InterestAnswers = {};
  for (const [category, answer] of Object.entries(draft)) if (answer && isAnswer(answer)) out[category] = answer;
  return out;
}

/** Why a draft can't be saved, in words; empty when it can. Mirrors the server's unknown_category / invalid_answer checks. */
export function validateAnswers(answers: Record<string, unknown>, vocabulary: string[]): string[] {
  const errors: string[] = [];
  const known = new Set(vocabulary);
  for (const [category, answer] of Object.entries(answers)) {
    if (answer === '' || answer == null) continue;
    if (!known.has(category)) errors.push(`${interestLabel(category)} isn't one of the interests the app offers.`);
    else if (!isAnswer(answer)) errors.push(`${interestLabel(category)} must be Yes, Maybe or No.`);
  }
  return errors;
}

/** The server's interest errors in words, or null when the message isn't one of them. */
export function describeInterestError(message: string): string | null {
  if (message.includes('unknown_category')) return "One of the interests isn't in the app's list. Reload the screen and try again.";
  if (message.includes('invalid_answers')) return 'The answers were not in the expected format. Reload the screen and try again.';
  if (message.includes('invalid_answer')) return 'Each interest needs to be Yes, Maybe or No.';
  if (message.includes('user_not_found')) return 'That user no longer exists.';
  return null;
}

/** 1,234 for large counts; anything that isn't a finite non-negative number shows as 0. */
export function formatStat(value: unknown): string {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num).toLocaleString('en-US') : '0';
}

export type StatTile = { label: string; value: string };
/** The three tiles on the profile card, in the Figma order. */
export function statTiles(stats: ProfileStats): StatTile[] {
  return [
    { label: 'Plans done', value: formatStat(stats.plans_done) },
    { label: 'Places visited', value: formatStat(stats.places_visited) },
    { label: 'Groups', value: formatStat(stats.groups) },
  ];
}

const LEVEL_NAMES = ['Newcomer', 'Regular', 'Explorer', 'Trailblazer', 'Legend'];

export function levelHeader(profile: Pick<ProfileScreen, 'level' | 'level_floors' | 'stats'>) {
  const index = profile.level - 1;
  const done = profile.stats.plans_done;
  const next = profile.level_floors[index + 1];
  const current = profile.level_floors[index] ?? 0;
  const left = next === undefined ? 0 : Math.max(next - done, 0);
  return {
    title: `${LEVEL_NAMES[index]} · Level ${profile.level}`,
    note: next === undefined ? 'You’ve reached the top level' : `${left} more ${left === 1 ? 'plan' : 'plans'} to reach ${LEVEL_NAMES[index + 1]}`,
    progress: next === undefined ? 1 : Math.min(1, Math.max(0, (done - current) / (next - current))),
  };
}

/** "@Hershey · Austin, TX", leaving out whatever is missing. */
export function handleLine(username: string | null, city: string | null): string {
  const handle = username ? `@${username.replace(/^@/, '')}` : '';
  return [handle, city ?? ''].filter(Boolean).join(' · ');
}

// ---- Bucket list (Figma 6.4 Bucket List, 4223:6286) -------------------------------------------------

export function bucketIdeaDetail(idea: BucketIdea): string {
  if (idea.cost_cents === 0) return 'Free';
  if (idea.cost_cents !== null) return `$${(idea.cost_cents / 100).toFixed(idea.cost_cents % 100 === 0 ? 0 : 2)}`;
  if (idea.progress_total !== null) return `${idea.progress_done ?? 0} of ${idea.progress_total} done`;
  if (idea.ends_on) return `${idea.expired ? 'Ended' : 'Ends'} ${albumDate(idea.ends_on + 'T12:00:00Z')}`;
  return '';
}

/** "4 want to do this", "1 wants to do this" (app/src/features/bucket/bucket.ts). */
export const wantLine = (count: number) => (count === 1 ? '1 wants to do this' : `${count} want to do this`);

/** Group list: most wanted first, then by name. Personal list: by name, then group. Never mutates its input. */
export function sortBucketItems<T extends BucketGroupItem | BucketPersonalItem>(items: T[]): T[] {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  return [...items].sort((a, b) => {
    const wants = ('want_count' in b ? b.want_count : 0) - ('want_count' in a ? a.want_count : 0);
    if (wants !== 0) return wants;
    const name = byName(a, b);
    if (name !== 0) return name;
    return ('group_name' in a ? a.group_name : '').localeCompare('group_name' in b ? b.group_name : '', 'en', { sensitivity: 'base' });
  });
}

/** A phone has a fixed height, so a long list is cut to `max` rows and the rest counted. */
export function capRows<T>(rows: T[], max: number): { shown: T[]; hidden: number } {
  const shown = rows.slice(0, Math.max(0, max));
  return { shown, hidden: rows.length - shown.length };
}

export type Membership = { group_id: string; group_name: string; removed_at?: string | null; blocked?: boolean; archived_at?: string | null };

/** Groups a user can have a list in: still a member and not blocked. Archived groups stay, marked in the label. */
export function activeMemberships(memberships: Membership[]): { id: string; name: string; label: string }[] {
  return memberships
    .filter(m => m.group_id && !m.removed_at && !m.blocked)
    .map(m => ({ id: m.group_id, name: m.group_name || 'Untitled group', label: `${m.group_name || 'Untitled group'}${m.archived_at ? ' (archived)' : ''}` }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

/** What the switcher pill and the scope picker call the chosen list: "Mine" or the group's name. */
export function scopeLabel(groupId: string, groups: { id: string; name: string }[]): string {
  if (!groupId) return 'Mine';
  return groups.find(g => g.id === groupId)?.name ?? 'This group';
}

/** admin_set_bucket_item's errors in words, or null when the message isn't one of them. */
export function describeBucketError(message: string): string | null {
  if (message.includes('not_a_member')) return "That person isn't in this group any more, so their list can't be changed.";
  if (message.includes('experience_not_found')) return "That listing isn't published, so it can't go on a list.";
  if (message.includes('group_required')) return 'Pick a group. Lists belong to a group for now.';
  if (message.includes('invalid_wanted')) return 'The change was not recognised. Reload the screen and try again.';
  if (message.includes('group_not_found')) return 'That group no longer exists.';
  return null;
}

// ---- Album (Figma 6.2 Album revised, 4208:5370) -----------------------------------------------------

export type AlbumTally = { items: number; photos: number; notes: number; shared: number; reportedItems: number; totalReports: number };

/** Counts taken from the loaded items, so the panel can say how many of a filtered list it is showing. */
export function albumCounts(items: AlbumItem[]): AlbumTally {
  const reported = items.filter(i => i.report_count > 0);
  return {
    items: items.length,
    photos: items.filter(i => i.kind === 'photo').length,
    notes: items.filter(i => i.kind === 'note').length,
    shared: items.filter(i => i.audience === 'group').length,
    reportedItems: reported.length,
    totalReports: reported.reduce((sum, i) => sum + i.report_count, 0),
  };
}

/** "2.5 hrs", "2 hrs", "45 min"; a dash when the plan has no usable start and end. */
export function togetherLabel(startIso: string | null, endIso: string | null): string {
  const start = startIso ? new Date(startIso).getTime() : NaN;
  const end = endIso ? new Date(endIso).getTime() : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return '–';
  const minutes = Math.round((end - start) / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} ${hours === 1 ? 'hr' : 'hrs'}`;
}

/** "Nov 1", in the zone the plan runs in. */
export function albumDate(iso: string | null, timeZone = 'America/Chicago'): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  let tz = timeZone;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { tz = 'America/Chicago'; }
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric' }).format(d);
}

/** "Nov 1 · Friday Crew", the line under the album's title. */
export function albumSubtitle(startIso: string | null, groupName: string | null): string {
  return [albumDate(startIso), groupName ?? ''].filter(Boolean).join(' · ');
}

/** One of `count` neutral tints for a tile, the same every time for the same item. */
export function tintIndex(id: string, count = 4): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % count;
}

export const audienceLabel = (a: AlbumItem['audience']) => (a === 'group' ? 'Shared with the group' : 'Plan only');
export const reportLabel = (count: number) => (count === 1 ? 'Reported once' : `Reported ${count} times`);
