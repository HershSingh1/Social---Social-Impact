// Pure helpers for the Home screen (Figma 2.1, node 28:3386).
import { closesIn, formatWhen, PLAN_TIME_ZONE, zoneAbbr } from '../../lib/time';
import type { GroupSummary } from '../groups/overview';
import { roundState, roundStepHref } from '../rounds/steps';
import { buildPlansHub, type HubPick, type HubPlan } from '../plans/hub';

export type NeedsInputItem = {
  key: string;
  kind: 'quiz' | 'availability' | 'vote' | 'answer';
  title: string;
  detail: string;
  action: string;
  href: string;
};

export type UpNext = { id: string; title: string; when: string; groupName: string };

const dateLine = new Intl.DateTimeFormat('en-US', { timeZone: PLAN_TIME_ZONE, weekday: 'long', month: 'short', day: 'numeric' });
const shortTime = new Intl.DateTimeFormat('en-US', { timeZone: PLAN_TIME_ZONE, weekday: 'short', hour: 'numeric', minute: '2-digit' });

/** "Thursday, Nov 13", in Austin time. */
export const todayLine = (now: Date) => dateLine.format(now);

/** "Hi, Hersh": sentences use the first name (Text formats 4212:5070), so "Hersh Singh" greets as Hersh. Without a
 * name it stays friendly rather than showing a blank. */
export const greeting = (displayName: string | null | undefined) => {
  const name = displayName?.trim().split(/\s+/)[0];
  return name ? `Hi, ${name}` : 'Hi there';
};

/** The next plan that is on for the viewer: sent, still ahead, and they said Going. Plans they still owe an
 * answer on are in Needs your input instead. */
export function pickUpNext(plans: HubPlan[], now = new Date()): UpNext | null {
  const next = plans
    .filter(plan => plan.state === 'sent' && plan.viewerStatus === 'going' && Date.parse(plan.endAt) > now.getTime())
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0];
  if (!next) return null;
  return {
    id: next.id,
    title: next.experienceName,
    when: `${formatWhen(next.startAt)} ${zoneAbbr(new Date(next.startAt))}`,
    groupName: next.groupName,
  };
}

/** Open votes the viewer hasn't finished, then plans waiting on their RSVP. Same rules as the Plans tab badge. */
export function needsInput(data: { plans: HubPlan[]; picks: HubPick[] }, now = new Date()): NeedsInputItem[] {
  const hub = buildPlansHub(data, now);
  const votes = hub.openPicks.filter(pick => !pick.roundId && !pick.viewerComplete).map((pick): NeedsInputItem => ({
    key: `pick-${pick.id}`, kind: 'vote', title: `Vote on ${pick.title}`,
    detail: `${pick.groupName} · ${closesIn(pick.deadline, now.getTime())}`, action: 'Vote', href: `/pick/${pick.id}`,
  }));
  const answers = hub.needsResponse.map((plan): NeedsInputItem => ({
    key: `plan-${plan.id}`, kind: 'answer', title: `RSVP to ${plan.experienceName}`,
    detail: `${plan.groupName} · ${formatWhen(plan.startAt)}`, action: 'Answer', href: `/plan/${plan.id}`,
  }));
  return [...votes, ...answers];
}

/** "Vote open · closes in 5 h", "Plan confirmed · Fri 8 PM" or "Nothing planned yet". */
export function groupState(group: GroupSummary, now = Date.now(), viewerId?: string): string {
  if (group.round) return roundState(group.round, now, viewerId);
  if (group.openPick) return `Vote open · ${closesIn(group.openPick.deadline, now)}`;
  if (group.nextPlan) {
    const parts = Object.fromEntries(shortTime.formatToParts(new Date(group.nextPlan.startAt)).map(part => [part.type, part.value]));
    const clock = parts.minute === '00' ? parts.hour : `${parts.hour}:${parts.minute}`;
    return `Plan confirmed · ${parts.weekday} ${clock} ${parts.dayPeriod}`;
  }
  return 'Nothing planned yet';
}

export const goingLabel = (count: number) => `${count} going`;

export function roundNeedsInput(groups: GroupSummary[], viewerId: string, now = Date.now()): NeedsInputItem[] {
  return groups.flatMap((group): NeedsInputItem[] => {
    const round = group.round;
    const member = round?.round_members[0];
    if (!round || !member) return [];
    const organizer = round.organizer_id === viewerId;
    const item = { key: `round-${round.id}`, detail: group.name };
    const href = (step: Parameters<typeof roundStepHref>[1]) => roundStepHref(round.id, step);

    if (round.stage === 'collecting') {
      if (Date.parse(round.collect_by) > now) {
        if (round.mode === 'quiz' && !member.quiz_submitted_at)
          return [{ ...item, kind: 'quiz', title: `Take the activity quiz for ${round.title}`, action: 'Take quiz', href: href('quiz') }];
        if (!member.availability_submitted_at)
          return [{ ...item, kind: 'availability', title: 'Add your availability', action: 'Mark times', href: href('availability') }];
      }
      return organizer ? [{ ...item, kind: 'availability', title: `Choose a time for ${round.title}`,
        action: 'Best times', href: href('best-times') }] : [];
    }
    if (round.stage === 'shortlisting') {
      return organizer ? [{ ...item, kind: 'vote', title: `Choose vote options for ${round.title}`,
        action: 'See suggestions', href: href('suggestions') }] : [];
    }
    if (round.stage !== 'voting') return [];
    if (Date.parse(round.vote_by) > now && !round.voted)
      return [{ ...item, kind: 'vote', title: `Vote on ${round.title}`, action: 'Vote',
        href: href('vote'), detail: `${group.name} · ${closesIn(round.vote_by, now)}` }];
    return organizer ? [{ ...item, kind: 'vote', title: `Close the vote for ${round.title}`,
      action: 'Open vote', href: href('vote') }] : [];
  });
}
