import { describe, expect, it } from 'vitest';
import { ApiError } from '../api';
import {
  ADD_KINDS, EMPTY_ADD, activeMember, activityRow, activitySections, activityWriteError, addItemArgs, addSignature, ago, clientKeyFor, closesIn,
  greeting, groupChip, groupStateLine, homeIsEmpty, itemTarget, needsDetail, needsTitle, planVisibleTo, shortWhen, todayLine, validateAddItem,
} from './homeActivity';
import type { ActivityItem, HomeNeedsInput } from './homeActivityTypes';

const U = '11111111-1111-4111-8111-111111111111';
const P = '22222222-2222-4222-8222-222222222222';
const G = '33333333-3333-4333-8333-333333333333';
const K = '44444444-4444-4444-8444-444444444444';

const NOW = Date.parse('2025-11-13T18:00:00Z');
const base = (over: Partial<ActivityItem>): ActivityItem => ({
  id: 'i1', kind: 'plan_sent', category: 'invites', created_at: '2025-11-13T17:58:00Z', read_at: null, actor_id: null,
  admin_target: { plan_id: null, pick_id: null, round_id: null, group_id: null }, available: true, ...over,
});

describe('Home wording', () => {
  it('greets by name, or kindly without one', () => {
    expect(greeting(' Hersh ')).toBe('Hi, Hersh');
    expect(greeting(null)).toBe('Hi there');
  });
  it('writes the date line in Austin time', () => {
    expect(todayLine('2025-11-13T15:30:00Z')).toBe('Thursday, Nov 13');
    expect(todayLine('2025-11-13T05:30:00Z')).toBe('Wednesday, Nov 12');
  });
  it('shows minutes on the Up next time only when not on the hour', () => {
    expect(shortWhen('2025-11-15T02:00:00Z')).toBe('Fri, Nov 14 · 8 PM');
    expect(shortWhen('2025-11-15T02:30:00Z')).toBe('Fri, Nov 14 · 8:30 PM');
    expect(shortWhen(null)).toBe('Time not set');
  });
  it('says when a vote closes', () => {
    expect(closesIn('2025-11-13T23:00:00Z', NOW)).toBe('closes in 5 h');
    expect(closesIn('2025-11-13T18:20:00Z', NOW)).toBe('closes in 20 min');
    expect(closesIn('2025-11-13T17:00:00Z', NOW)).toBe('closing now');
    expect(closesIn('2025-11-20T18:00:00Z', NOW)).toMatch(/^closes Thu, Nov 20/);
  });
  it('words the needs-your-input rows like the app', () => {
    const vote: HomeNeedsInput = { kind: 'vote', key: 'pick-1', id: 'p', title: 'Saturday plans', group_id: G, group_name: 'Roommates', deadline: '2025-11-13T23:00:00Z', start_at: null, viewer_status: null, action: 'Vote', href: '/pick/p' };
    const answer: HomeNeedsInput = { kind: 'answer', key: 'plan-1', id: 'p', title: 'Comedy Night', group_id: G, group_name: 'Friday Crew', deadline: null, start_at: '2025-11-15T02:00:00Z', viewer_status: 'awaiting', action: 'Answer', href: '/plan/p' };
    expect(needsTitle(vote)).toBe('Vote on Saturday plans');
    expect(needsDetail(vote, NOW)).toBe('Roommates · closes in 5 h');
    expect(needsTitle(answer)).toBe('RSVP to Comedy Night');
    expect(needsDetail(answer, NOW)).toBe('Friday Crew · Fri, Nov 14 · 8:00 PM');
  });
  it('words a group by its state, open vote first', () => {
    expect(groupStateLine({ state: 'vote_open', open_pick: { id: 'x', title: 't', deadline: '2025-11-13T23:00:00Z' }, next_plan: null }, NOW)).toBe('Vote open · closes in 5 h');
    expect(groupStateLine({ state: 'plan_confirmed', open_pick: null, next_plan: { id: 'x', name: 'n', start_at: '2025-11-15T02:00:00Z' } }, NOW)).toBe('Plan confirmed · Fri 8 PM');
    expect(groupStateLine({ state: 'plan_confirmed', open_pick: null, next_plan: { id: 'x', name: 'n', start_at: '2025-11-15T02:15:00Z' } }, NOW)).toBe('Plan confirmed · Fri 8:15 PM');
    expect(groupStateLine({ state: 'nothing_planned', open_pick: null, next_plan: null }, NOW)).toBe('Nothing planned yet');
  });
  it('gives every group state a word and a tone', () => {
    expect(groupChip('vote_open')).toEqual({ label: 'Vote open', tone: 'warn' });
    expect(groupChip('plan_confirmed').label).toBe('Plan confirmed');
    expect(groupChip('nothing_planned').tone).toBe('neutral');
  });
  it('is empty only with no plan, no group and nothing waiting', () => {
    expect(homeIsEmpty({ up_next: null, groups: [], needs_input: [] })).toBe(true);
    expect(homeIsEmpty({ up_next: null, groups: [{}], needs_input: [] })).toBe(false);
    expect(homeIsEmpty({ up_next: {}, groups: [], needs_input: [] })).toBe(false);
  });
});

describe('Activity rows', () => {
  it('counts ages from when the feed loaded', () => {
    expect(ago('2025-11-13T17:59:50Z', NOW)).toBe('just now');
    expect(ago('2025-11-13T17:55:00Z', NOW)).toBe('5m ago');
    expect(ago('2025-11-13T15:00:00Z', NOW)).toBe('3h ago');
    expect(ago('2025-11-11T18:00:00Z', NOW)).toBe('2d ago');
    expect(ago('2025-10-01T18:00:00Z', NOW)).toBe('Oct 1');
  });
  it('reads an unavailable item as the app does', () => {
    const r = activityRow(base({ available: false, read_at: '2025-11-13T17:59:00Z' }), NOW);
    expect(r).toMatchObject({ title: 'No longer available', detail: 'You can’t open this any more.', icon: 'lock', available: false, unread: false, action: null });
  });
  it('words a plan invite and offers Reply while the user is still awaiting', () => {
    const r = activityRow(base({ actor_name: 'Maya', subject: 'Comedy Night', group_name: 'Roommates', at_time: '2025-11-15T21:00:00Z', target_state: 'sent', my_status: 'awaiting' }), NOW);
    expect(r.title).toBe('Maya invited you: Comedy Night');
    expect(r.detail).toBe('Roommates · Sat 3:00 PM');
    expect(r.person).toBe('Maya');
    expect(r.action).toEqual({ label: 'Reply', tone: 'primary' });
    const answered = activityRow(base({ actor_name: 'Maya', subject: 'Comedy Night', group_name: 'Roommates', at_time: '2025-11-15T21:00:00Z', target_state: 'sent', my_status: 'going' }), NOW);
    expect(answered.detail).toBe('Roommates · Sat 3:00 PM · you’re going');
    expect(answered.action).toBeNull();
  });
  it('words votes and offers Vote only while open and not voted', () => {
    const open = activityRow(base({ kind: 'pick_closing', subject: 'Saturday hangout', group_name: 'Roommates', at_time: '2025-11-13T19:00:00Z', target_state: 'open', my_status: 'not_voted' }), NOW);
    expect(open.title).toBe('Voting closes in 1 h');
    expect(open.detail).toBe('Saturday hangout · Roommates · you haven’t voted');
    expect(open.action).toEqual({ label: 'Vote', tone: 'secondary' });
    const closed = activityRow(base({ kind: 'pick_closing', subject: 'x', at_time: '2025-11-13T19:00:00Z', target_state: 'closed', my_status: 'voted' }), NOW);
    expect(closed.title).toBe('Voting has closed');
    expect(closed.action).toBeNull();
    expect(activityRow(base({ kind: 'pick_opened', actor_name: 'Sam', target_state: 'open', my_status: 'voted' }), NOW).title).toBe('Sam opened a vote');
    expect(activityRow(base({ kind: 'pick_result', subject: 'Saturday' }), NOW).title).toBe('The vote result is in');
  });
  it('words the remaining kinds, with the fallbacks the app uses', () => {
    expect(activityRow(base({ kind: 'cancellation', subject: 'Bowling', group_name: 'Crew' }), NOW).title).toBe('Plan cancelled: Bowling');
    expect(activityRow(base({ kind: 'material_change', subject: 'Bowling', target_state: 'sent', my_status: 'needs_reconfirm' }), NOW).action?.label).toBe('Reply');
    expect(activityRow(base({ kind: 'organizer_nudge' }), NOW).title).toBe('Someone is waiting for your reply');
    expect(activityRow(base({ kind: 'plan_again', subject: 'Bowling' }), NOW).title).toBe('Time to plan this again');
    expect(activityRow(base({ kind: 'mystery', group_name: 'Crew' }), NOW).title).toBe('New in Crew');
    expect(activityRow(base({ kind: 'mystery' }), NOW).title).toBe('New activity');
  });
  it('words a group invitation as Figma draws it, with Join', () => {
    const r = activityRow(base({ kind: 'group_invite', actor_name: 'Maya', group_name: 'Roommates' }), NOW);
    expect(r.title).toBe('Maya invited you to Roommates');
    expect(r.action).toEqual({ label: 'Join', tone: 'primary' });
  });
  it('puts unread rows under New and the rest under Earlier, keeping order', () => {
    const rows = [base({ id: 'a', read_at: 'x' }), base({ id: 'b' }), base({ id: 'c', read_at: 'x' }), base({ id: 'd' })].map(i => activityRow(i, NOW));
    const sections = activitySections(rows);
    expect(sections.map(s => [s.title, s.rows.map(r => r.id)])).toEqual([['New', ['b', 'd']], ['Earlier', ['a', 'c']]]);
    expect(activitySections([])).toEqual([]);
    expect(activitySections(rows.filter(r => r.unread)).map(s => s.title)).toEqual(['New']);
  });
  it('describes what an item points at for the admin list', () => {
    expect(itemTarget(base({ subject: 'Comedy Night', group_name: 'Crew' }))).toBe('Comedy Night · Crew');
    expect(itemTarget(base({ available: false, admin_target: { plan_id: P, pick_id: null, round_id: null, group_id: G } }))).toBe('Points at a plan and group the user can’t open');
  });
});

describe('add item form', () => {
  it('lists each kind with the target it needs', () => {
    const need = Object.fromEntries(ADD_KINDS.map(k => [k.kind, k.target]));
    expect(need).toEqual({
      plan_sent: 'plan', material_change: 'plan', cancellation: 'plan', organizer_nudge: 'plan', plan_again: 'plan',
      pick_opened: 'pick', pick_closing: 'pick', pick_result: 'pick', group_invite: 'group',
    });
  });
  it('asks for a kind, then for the target that kind needs', () => {
    expect(validateAddItem(EMPTY_ADD, U)).toEqual({ kind: 'Choose a kind of item.' });
    expect(validateAddItem({ ...EMPTY_ADD, kind: 'plan_sent' }, U).target).toMatch(/needs a plan/);
    expect(validateAddItem({ ...EMPTY_ADD, kind: 'pick_result', planId: P }, U).target).toMatch(/needs a vote/);
    expect(validateAddItem({ ...EMPTY_ADD, kind: 'group_invite' }, U).target).toMatch(/needs a group/);
    expect(validateAddItem({ ...EMPTY_ADD, kind: 'group_invite', groupId: G }, U)).toEqual({});
  });
  it('needs a user and a valid actor', () => {
    expect(validateAddItem({ ...EMPTY_ADD, kind: 'plan_sent', planId: P }, '').user).toMatch(/View as/);
    expect(validateAddItem({ ...EMPTY_ADD, kind: 'plan_sent', planId: P, actorId: 'nope' }, U).actor).toBeDefined();
    expect(validateAddItem({ ...EMPTY_ADD, kind: 'plan_sent', planId: P, actorId: G }, U)).toEqual({});
  });
  it('sends only the target the kind needs', () => {
    const form = { kind: 'pick_opened', planId: P, pickId: K, groupId: G, actorId: '' };
    expect(addItemArgs('key', U, form)).toEqual({ client_key: 'key', recipient_id: U, kind: 'pick_opened', plan_id: null, pick_id: K, group_id: null, actor_id: null });
    expect(addItemArgs('key', U, { ...form, kind: 'plan_sent', actorId: G })).toMatchObject({ plan_id: P, pick_id: null, group_id: null, actor_id: G });
  });
  it('keeps the key on a retry of the same request and rotates it when the request changes', () => {
    let n = 0;
    const make = () => `k${++n}`;
    const a = addItemArgs('', U, { ...EMPTY_ADD, kind: 'plan_sent', planId: P });
    const first = clientKeyFor(null, addSignature(a), make);
    expect(clientKeyFor(first, addSignature(a), make)).toBe(first);
    expect(n).toBe(1);
    const other = addItemArgs('', U, { ...EMPTY_ADD, kind: 'plan_sent', planId: P, actorId: G });
    expect(clientKeyFor(first, addSignature(other), make).key).toBe('k2');
    expect(clientKeyFor(null, addSignature(a), make).key).toBe('k3');
  });
  it('knows who can see a plan', () => {
    const plan = { organizer_id: P, state: 'sent', rsvps: [{ user_id: U, removed_at: null }, { user_id: G, removed_at: '2026-01-01' }] };
    expect(planVisibleTo(plan, U)).toBe(true);
    expect(planVisibleTo(plan, G)).toBe(false);
    expect(planVisibleTo(plan, P)).toBe(true);
    expect(planVisibleTo({ ...plan, state: 'draft' }, U)).toBe(false);
    expect(planVisibleTo({ ...plan, state: 'draft' }, P)).toBe(true);
    expect(planVisibleTo(plan, '')).toBe(false);
  });
  it('knows who is an active member', () => {
    const group = { members: [{ user_id: U, removed_at: null, blocked: false }, { user_id: G, removed_at: 'x' }, { user_id: P, blocked: true }] };
    expect(activeMember(group, U)).toBe(true);
    expect(activeMember(group, G)).toBe(false);
    expect(activeMember(group, P)).toBe(false);
  });
});

describe('write errors', () => {
  const err = (m: string) => new ApiError(m, 'P0001', null);
  it('hangs refusals under the field they are about', () => {
    expect(activityWriteError(err('invalid_kind')).field).toBe('kind');
    expect(activityWriteError(err('invalid_target')).field).toBe('target');
    expect(activityWriteError(err('target_not_visible')).text).toMatch(/unavailable/);
    expect(activityWriteError(err('plan_not_found')).field).toBe('target');
    expect(activityWriteError(err('pick_not_found')).field).toBe('target');
    expect(activityWriteError(err('group_not_found')).field).toBe('target');
    expect(activityWriteError(err('user_not_found')).field).toBe('actor');
  });
  it('keeps the rest at the form, in words', () => {
    expect(activityWriteError(err('client_key_conflict')).field).toBe('form');
    expect(activityWriteError(new ApiError('nope', '42501', null)).text).toMatch(/no longer an admin/);
    expect(activityWriteError(err('something odd')).text).toBe('something odd');
    expect(activityWriteError(new Error('offline')).text).toBe('offline');
    expect(activityWriteError('x').text).toBe('Something went wrong.');
  });
});
