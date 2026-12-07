import { supabase } from '../../lib/supabase';
import { avatarUrl } from '../../lib/avatar';
import { type RoundProgress, roundState } from '../rounds/steps';
import { ACTIVE_STAGES } from '../rounds/contract';
import { closesIn, formatWhen } from '../../lib/time';

export type Person = { id: string; name: string; uri?: string };
export type OpenPick = { id: string; title: string; deadline: string };
export type PlanItem = { id: string; name: string; startAt: string };
/** `openPick` and `nextPlan` are what `next` was made from, for screens that word it their own way (Home). */
export type GroupSummary = {
  id: string; name: string; memberCount: number; faces: Person[]; next: string;
  openPick?: OpenPick; nextPlan?: PlanItem; round?: RoundProgress;
};
/** An upcoming plan as the group hub lists it (2.4): photo, and how many said going or maybe. */
export type UpcomingPlan = PlanItem & { imageUrl: string | null; going: number; maybe: number };
export type GroupExtras = { code: { code: string; expiresAt: string } | null; openPick: OpenPick | null; plans: UpcomingPlan[] };

const check = <T>({ data, error }: { data: T | null; error: unknown }): T => { if (error) throw error; return data as T; };

export async function names(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const cards = check(await supabase.rpc('get_profile_cards', { user_ids: ids })) as { user_id: string; display_name: string }[];
  return new Map((cards ?? []).map(card => [card.user_id, card.display_name]));
}

export async function profileCards(ids: string[]): Promise<Map<string, Person>> {
  if (ids.length === 0) return new Map();
  type Card = { user_id: string; display_name: string; avatar_path: string | null };
  const cards = check(await supabase.rpc('get_profile_cards', { user_ids: ids })) as Card[];
  return new Map((cards ?? []).map(card => {
    const uri = avatarUrl(card.avatar_path);
    return [card.user_id, { id: card.user_id, name: card.display_name, ...(uri ? { uri } : {}) }];
  }));
}

async function openPicks(groupIds: string[]): Promise<(OpenPick & { groupId: string })[]> {
  const rows = check(await supabase.from('picks').select('id, group_id, title, deadline, round:planning_rounds!planning_rounds_pick_id_fkey(id)')
    .in('group_id', groupIds).eq('state', 'open')) as { id: string; group_id: string; title: string; deadline: string; round?: { id: string } | { id: string }[] | null }[];
  return (rows ?? []).filter(row => Array.isArray(row.round) ? row.round.length === 0 : !row.round).map(r => ({ id: r.id, groupId: r.group_id, title: r.title, deadline: r.deadline }));
}

/** Sent plans the viewer can read (RLS returns only plans they're invited to), soonest first, past ones dropped. */
async function upcomingPlans(groupIds: string[], now: number): Promise<(PlanItem & { groupId: string })[]> {
  const plans = check(await supabase.from('plans').select('id, group_id, experience_name, current_revision')
    .in('group_id', groupIds).eq('state', 'sent')) as { id: string; group_id: string; experience_name: string; current_revision: number }[];
  if (!plans?.length) return [];
  const revisions = check(await supabase.from('plan_revisions').select('plan_id, revision, start_at')
    .in('plan_id', plans.map(p => p.id))) as { plan_id: string; revision: number; start_at: string }[];
  const start = new Map(revisions.map(r => [`${r.plan_id}:${r.revision}`, r.start_at]));
  return plans
    .map(p => ({ id: p.id, groupId: p.group_id, name: p.experience_name, startAt: start.get(`${p.id}:${p.current_revision}`) ?? '' }))
    .filter(p => p.startAt && new Date(p.startAt).getTime() > now)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
}

/** "4 going, 1 maybe" under an upcoming plan, or "4 going" when nobody said maybe. */
export function answersLine(going: number, maybe: number): string {
  return maybe > 0 ? `${going} going, ${maybe} maybe` : `${going} going`;
}

/** One line under each group: the open vote first, then the next plan, else nothing yet. */
export function nextItem(pick: OpenPick | undefined, plan: PlanItem | undefined, now = Date.now()): string {
  if (pick) return `Vote open · ${closesIn(pick.deadline, now)}`;
  if (plan) return `${plan.name} · ${formatWhen(plan.startAt)}`;
  return 'Nothing planned yet';
}

export async function fetchMyGroups(userId: string, now = Date.now()): Promise<GroupSummary[]> {
  const mine = check(await supabase.from('group_members').select('group_id').eq('user_id', userId)
    .is('removed_at', null).eq('blocked', false)) as { group_id: string }[];
  const ids = (mine ?? []).map(m => m.group_id);
  if (ids.length === 0) return [];
  const [groups, members, picks, plans, roundsResult] = await Promise.all([
    supabase.from('groups').select('id, name').in('id', ids).is('archived_at', null).order('name'),
    supabase.from('group_members').select('group_id, user_id').in('group_id', ids)
      .is('removed_at', null).eq('blocked', false).order('joined_at'),
    openPicks(ids),
    upcomingPlans(ids, now),
    supabase.from('planning_rounds').select(
      'id,group_id,title,stage,mode,organizer_id,pick_id,collect_by,vote_by,round_members(quiz_submitted_at,availability_submitted_at)')
      .in('group_id', ids).in('stage', [...ACTIVE_STAGES]).eq('round_members.user_id', userId),
  ]);
  const groupRows = check(groups) as { id: string; name: string }[];
  const memberRows = check(members) as { group_id: string; user_id: string }[];
  const rounds = check(roundsResult) as (Omit<RoundProgress, 'voted'> & { group_id: string })[];
  const votes = rounds.filter(round => round.stage === 'voting').map(round => round.id);
  const ballots = votes.length > 0
    ? check(await supabase.from('round_ballots').select('round_id').in('round_id', votes).eq('user_id', userId))
    : [];
  const voted = new Set(ballots.map(ballot => ballot.round_id));
  const byGroup = new Map<string, string[]>();
  for (const row of memberRows) byGroup.set(row.group_id, [...(byGroup.get(row.group_id) ?? []), row.user_id]);
  // Up to four faces per group, as in Figma.
  const shown = [...new Set([...byGroup.values()].flatMap(list => list.slice(0, 4)))];
  const cardOf = await profileCards(shown);
  return groupRows.map(g => {
    const people = byGroup.get(g.id) ?? [];
    const pick = picks.find(p => p.groupId === g.id);
    const current = rounds.find(r => r.group_id === g.id);
    const round = current && { ...current, voted: voted.has(current.id) };
    const plan = plans.find(p => p.groupId === g.id);
    return {
      id: g.id, name: g.name, memberCount: people.length,
      faces: people.slice(0, 4).map(id => cardOf.get(id) ?? { id, name: 'Member' }),
      next: round ? roundState(round, now, userId) : nextItem(pick, plan, now),
      ...(round && { round }),
      openPick: pick && { id: pick.id, title: pick.title, deadline: pick.deadline },
      nextPlan: plan && { id: plan.id, name: plan.name, startAt: plan.startAt },
    };
  });
}

type PlanCardRow = {
  id: string;
  experience: { image_url: string | null } | { image_url: string | null }[] | null;
  rsvps: { status: string; removed_at: string | null }[] | null;
};

/** Photo and going/maybe counts for each plan, read through the same RLS as the plans themselves. */
async function planCards(planIds: string[]): Promise<Map<string, Omit<UpcomingPlan, keyof PlanItem>>> {
  if (planIds.length === 0) return new Map();
  const rows = check(await supabase.from('plans').select('id, experience:experiences(image_url), rsvps(status, removed_at)')
    .in('id', planIds)) as unknown as PlanCardRow[];
  return new Map((rows ?? []).map(row => {
    const experience = Array.isArray(row.experience) ? row.experience[0] : row.experience;
    const answers = (row.rsvps ?? []).filter(rsvp => rsvp.removed_at === null);
    return [row.id, {
      imageUrl: experience?.image_url ?? null,
      going: answers.filter(rsvp => rsvp.status === 'going').length,
      maybe: answers.filter(rsvp => rsvp.status === 'maybe').length,
    }];
  }));
}

/** What the group page shows next to its members. Plans come back only when the viewer is invited (RLS). */
export async function fetchGroupExtras(groupId: string, now = Date.now()): Promise<GroupExtras> {
  const [code, picks, plans] = await Promise.all([
    supabase.from('join_codes').select('code, expires_at').eq('group_id', groupId).is('revoked_at', null)
      .gt('expires_at', new Date(now).toISOString()).order('expires_at', { ascending: false }).limit(1).maybeSingle(),
    openPicks([groupId]),
    upcomingPlans([groupId], now),
  ]);
  const row = check(code) as { code: string; expires_at: string } | null;
  const cards = await planCards(plans.map(plan => plan.id));
  return {
    code: row ? { code: row.code, expiresAt: row.expires_at } : null,
    openPick: picks[0] ?? null,
    plans: plans.map(({ id, name, startAt }) => ({ id, name, startAt, ...(cards.get(id) ?? { imageUrl: null, going: 0, maybe: 0 }) })),
  };
}

export const myGroupsKey = ['my-groups'] as const;
export const groupExtrasKey = (groupId: string) => ['group-extras', groupId] as const;
