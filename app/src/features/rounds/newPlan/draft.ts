// PLAN-1 (TEC-163): the New plan form as a local draft. It stays on this phone, scoped to the signed-in account and
// group, until start_round (or send_plan for a set time) accepts it. One client_key is made with the draft and
// reused by every send and retry, so a lost reply never makes a second round (rule 3).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { formatDate, formatTime } from '@/lib/format';
import { fromChicagoLocal, PLAN_TIME_ZONE, toChicagoLocal } from '../../../lib/time';
import { ROUND_LIMITS, type Id, type LocalDate, type RepeatRule, type StartRoundArgs } from '../contract';

/** decide: Help us decide (quiz). idea: I already have an idea. saved: Pick from saved ideas. */
export type NewPlanMode = 'decide' | 'idea' | 'saved';
export type IdeaTiming = 'fixed' | 'find_time';
export type DeadlinePreset = 'in_3_hours' | 'tonight' | 'tomorrow_noon' | 'custom';
export type RangePreset = 'this_weekend' | 'next_weekend' | 'next_7_days';

export type NewPlanDraft = {
  clientKey: Id;
  groupId: Id;
  mode: NewPlanMode;
  title: string;
  description: string;
  timing: IdeaTiming;
  /** Help us decide only: false skips everyone's calendar for this round (decision PL5). Drafts saved before it read as true. */
  useCalendars?: boolean;
  /** Activity the plan was opened from (Detail, bucket list), or the saved ideas picked. */
  experienceIds: Id[];
  range: RangePreset;
  deadline: DeadlinePreset;
  customDeadline?: string;
  repeat: RepeatRule | null;
  /** The exact request last sent with clientKey. A retry of the same form resends it byte for byte. */
  sent?: { fingerprint: string; args: StartRoundArgs };
};

export const DEFAULT_PLAN_TITLE = 'Saturday hangout';
export const ROUND_DRAFT_PREFIX = 'sidequest.roundDraft:';
const storageKey = (userId: string, groupId: string) => `${ROUND_DRAFT_PREFIX}${userId}:${groupId}`;

export function newPlanDraft(groupId: Id, experienceIds: Id[] = []): NewPlanDraft {
  return { clientKey: randomUUID(), groupId, mode: 'decide', title: '', description: '', timing: 'find_time',
    experienceIds, range: 'this_weekend', deadline: 'tonight', repeat: null };
}

export async function loadPlanDraft(userId: string, groupId: string): Promise<NewPlanDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId, groupId));
    const d = raw ? JSON.parse(raw) as Partial<NewPlanDraft> : null;
    return d && typeof d.clientKey === 'string' && d.groupId === groupId ? d as NewPlanDraft : null;
  } catch { return null; }
}
export const savePlanDraft = (userId: string, draft: NewPlanDraft) =>
  AsyncStorage.setItem(storageKey(userId, draft.groupId), JSON.stringify(draft));
export const discardPlanDraft = (userId: string, groupId: string) => AsyncStorage.removeItem(storageKey(userId, groupId));

const addDays = (day: LocalDate, n: number): LocalDate => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const weekday = (day: LocalDate) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** Austin calendar dates for a range choice. Roll the current weekend when it can no longer fit a plan. */
export function rangeDates(range: RangePreset, now: Date): { start: LocalDate; end: LocalDate } {
  const today = toChicagoLocal(now).slice(0, 10);
  if (range === 'next_7_days') return { start: today, end: addDays(today, 6) };
  const dow = weekday(today);
  const saturday = dow === 0 ? addDays(today, -1) : addDays(today, 6 - dow);
  const sunday = addDays(saturday, 1);
  const lastStartHour = ROUND_LIMITS.defaultDayEndHour - ROUND_LIMITS.defaultDurationMin / 60;
  const lastStart = fromChicagoLocal(`${sunday}T${String(lastStartHour).padStart(2, '0')}:00`)!;
  if (range === 'next_weekend' || now >= lastStart) return { start: addDays(saturday, 7), end: addDays(saturday, 8) };
  return { start: saturday < today ? today : saturday, end: sunday };
}

/** The voting deadline as an instant. "Tonight" after 9 PM rolls to tomorrow night. */
export function deadlineInstant(deadline: DeadlinePreset, now: Date, customDeadline?: string): Date {
  if (deadline === 'custom') return new Date(customDeadline ?? NaN);
  if (deadline === 'in_3_hours') return new Date(Math.ceil((now.getTime() + 3 * 3_600_000) / 60_000) * 60_000);
  const today = toChicagoLocal(now).slice(0, 10);
  if (deadline === 'tomorrow_noon') return fromChicagoLocal(`${addDays(today, 1)}T12:00`)!;
  const tonight = fromChicagoLocal(`${today}T21:00`)!;
  return tonight > now ? tonight : fromChicagoLocal(`${addDays(today, 1)}T21:00`)!;
}

export const DEADLINE_LABEL: Record<DeadlinePreset, string> = {
  in_3_hours: 'In 3 hours', tonight: 'Tonight at 9:00 PM', tomorrow_noon: 'Tomorrow at noon', custom: 'Custom…',
};
export function deadlineLabel(preset: DeadlinePreset, now: Date, custom?: string): string {
  if (preset === 'custom' && custom) {
    const zone = { timeZone: PLAN_TIME_ZONE };
    return `${formatDate(custom, zone)} at ${formatTime(custom, { ...zone, style: 'full' })}`;
  }
  if (preset === 'tonight' && toChicagoLocal(deadlineInstant(preset, now)).slice(0, 10) !== toChicagoLocal(now).slice(0, 10))
    return 'Tomorrow at 9:00 PM';
  return DEADLINE_LABEL[preset];
}

export function validCustomDeadline(deadline: Date, now: Date): boolean {
  const lead = deadline.getTime() - now.getTime();
  return lead >= 120_000 && lead <= 30 * 86_400_000;
}

export const REPEAT_LABEL: Record<RepeatRule | 'none', string> = {
  none: 'Does not repeat', weekly: 'Every week', every_2_weeks: 'Every other week', monthly: 'Every month',
};
export const RANGE_LABEL: Record<RangePreset, string> = {
  this_weekend: 'This weekend', next_weekend: 'Next weekend', next_7_days: 'Next 7 days',
};

/** What Send does with this draft. */
export type NewPlanAction =
  | { kind: 'start_round'; mode: 'quiz' | 'find_time'; experienceIds: Id[] }
  /** A set-time idea, or one saved idea proposed: the existing plan draft (send_plan), since start_round refuses fixed. */
  | { kind: 'send_plan'; href: string }
  | { kind: 'invalid'; field: 'title' | 'timing' | 'ideas'; message: string };

export function planAction(draft: NewPlanDraft, suggested: Id[] = []): NewPlanAction {
  // The repeat choice rides along and is applied once send_plan succeeds (U3).
  const repeat = draft.repeat ? `&repeat=${draft.repeat}` : '';
  const plan = (experienceId: Id): NewPlanAction => ({ kind: 'send_plan', href: `/plan/new?group=${draft.groupId}&experience=${experienceId}${repeat}` });
  if (draft.mode === 'saved') {
    if (draft.experienceIds.length === 0) return { kind: 'invalid', field: 'ideas', message: 'Pick at least one idea.' };
    if (draft.experienceIds.length === 1) return plan(draft.experienceIds[0]);
    return { kind: 'start_round', mode: 'quiz', experienceIds: draft.experienceIds.slice(0, ROUND_LIMITS.maxActivities) };
  }
  if (draft.mode === 'idea') {
    if (draft.timing === 'fixed' && draft.experienceIds[0]) return plan(draft.experienceIds[0]);
    if (!draft.title.trim()) return { kind: 'invalid', field: 'title', message: 'Say what the idea is.' };
    if (draft.timing === 'fixed') {
      // An own idea with no listing: the plan draft sets the date, time and place, then send_idea_plan sends it.
      const note = draft.description.trim() ? `&note=${encodeURIComponent(draft.description.trim())}` : '';
      return { kind: 'send_plan', href: `/plan/new?group=${draft.groupId}&idea=${encodeURIComponent(draft.title.trim())}${note}${repeat}` };
    }
    return { kind: 'start_round', mode: 'find_time', experienceIds: draft.experienceIds.slice(0, 1) };
  }
  const ids = [...new Set([...draft.experienceIds, ...suggested])].slice(0, ROUND_LIMITS.maxActivities);
  if (ids.length === 0) return { kind: 'invalid', field: 'ideas', message: 'Add ideas to the group’s bucket list first, or pick I already have an idea.' };
  return { kind: 'start_round', mode: 'quiz', experienceIds: ids };
}

/** The start_round request. Answers are collected until halfway to the voting deadline (collect_by < vote_by). */
export function startRoundArgs(draft: NewPlanDraft, action: Extract<NewPlanAction, { kind: 'start_round' }>, now: Date): StartRoundArgs {
  const { start, end } = rangeDates(draft.range, now);
  const voteBy = deadlineInstant(draft.deadline, now, draft.customDeadline);
  const collectBy = new Date(Math.floor((now.getTime() + voteBy.getTime()) / 2 / 1000) * 1000);
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  return {
    client_key: draft.clientKey, group_id: draft.groupId, mode: action.mode,
    title: draft.title.trim() || DEFAULT_PLAN_TITLE, description: draft.description.trim() || null,
    experience_ids: action.experienceIds, start_date: start, end_date: end, duration_min: ROUND_LIMITS.defaultDurationMin,
    time_zone: PLAN_TIME_ZONE, collect_by: iso(collectBy), vote_by: iso(voteBy), repeat_rule: draft.repeat,
    ...(draft.mode === 'decide' && draft.useCalendars === false && { use_calendars: false }),
  };
}
