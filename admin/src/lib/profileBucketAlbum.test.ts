import { describe, expect, it } from 'vitest';
import {
  activeMemberships, albumCounts, albumDate, albumSubtitle, answersFromInterests, answersPayload, capRows, describeBucketError,
  describeInterestError, diffAnswers, formatStat, groupInterests, handleLine, interestLabel, levelHeader, scopeLabel,
  sortBucketItems, statTiles, tintIndex, togetherLabel, validateAnswers, wantLine,
} from './profileBucketAlbum';
import type { AlbumItem, BucketGroupItem, BucketPersonalItem } from './profileBucketAlbumTypes';

const VOCAB = ['brunch', 'food_trucks', 'concerts', 'comedy', 'hiking'];

describe('interests', () => {
  it('labels categories', () => {
    expect(interestLabel('food_trucks')).toBe('Food trucks');
    expect(interestLabel('live_jazz')).toBe('Live jazz');
    expect(interestLabel('')).toBe('');
  });
  it('reads rows into an object and drops bad answers', () => {
    const rows = [{ category: 'brunch', answer: 'yes' as const }, { category: 'comedy', answer: 'bogus' as unknown as 'no' }];
    expect(answersFromInterests(rows)).toEqual({ brunch: 'yes' });
  });
  it('groups by answer in vocabulary order, with unknown categories last', () => {
    const groups = groupInterests({ hiking: 'yes', brunch: 'yes', comedy: 'no', zzz: 'yes', concerts: 'maybe' }, VOCAB);
    expect(groups.map(g => g.answer)).toEqual(['yes', 'maybe', 'no']);
    expect(groups[0]!.categories).toEqual(['brunch', 'hiking', 'zzz']);
    expect(groups[1]!.categories).toEqual(['concerts']);
    expect(groups[2]!.categories).toEqual(['comedy']);
  });
  it('diffs a draft against what is saved', () => {
    const saved = { brunch: 'yes', comedy: 'no' } as const;
    expect(diffAnswers(saved, { brunch: 'yes', comedy: 'no' })).toEqual([]);
    expect(diffAnswers(saved, { brunch: 'maybe', comedy: '', hiking: 'yes' })).toEqual([
      { category: 'brunch', from: 'yes', to: 'maybe' },
      { category: 'comedy', from: 'no', to: null },
      { category: 'hiking', from: null, to: 'yes' },
    ]);
  });
  it('treats an absent draft key as unchanged only when nothing was saved there', () => {
    expect(diffAnswers({ brunch: 'yes' }, {})).toEqual([{ category: 'brunch', from: 'yes', to: null }]);
    expect(diffAnswers({}, { brunch: '' })).toEqual([]);
  });
  it('sends only answered categories', () => {
    expect(answersPayload({ brunch: 'yes', comedy: '', hiking: 'no' })).toEqual({ brunch: 'yes', hiking: 'no' });
    expect(answersPayload({})).toEqual({});
  });
  it('validates against the vocabulary', () => {
    expect(validateAnswers({ brunch: 'yes', comedy: '' }, VOCAB)).toEqual([]);
    expect(validateAnswers({ karaoke: 'yes' }, VOCAB)).toEqual(["Karaoke isn't one of the interests the app offers."]);
    expect(validateAnswers({ brunch: 'sometimes' }, VOCAB)).toEqual(['Brunch must be Yes, Maybe or No.']);
  });
  it('explains the server codes', () => {
    expect(describeInterestError('unknown_category')).toMatch(/isn't in the app's list/);
    expect(describeInterestError('invalid_answer')).toMatch(/Yes, Maybe or No/);
    expect(describeInterestError('invalid_answers')).toMatch(/format/);
    expect(describeInterestError('something else')).toBeNull();
  });
});

describe('profile header', () => {
  it('formats stats', () => {
    expect(formatStat(23)).toBe('23');
    expect(formatStat(12345)).toBe('12,345');
    expect(formatStat(-3)).toBe('0');
    expect(formatStat('x')).toBe('0');
    expect(formatStat(null)).toBe('0');
  });
  it('builds the three tiles in the Figma order', () => {
    expect(statTiles({ plans_done: 23, places_visited: 17, groups: 4, plans_organized: 9 })).toEqual([
      { label: 'Plans done', value: '23' }, { label: 'Places visited', value: '17' }, { label: 'Groups', value: '4' },
    ]);
  });
  it('shows the level and progress using the database thresholds', () => {
    const stats = { plans_done: 23, places_visited: 17, groups: 4, plans_organized: 0 };
    const level_floors = [0, 5, 15, 30, 50];
    expect(levelHeader({ stats, level: 3, level_floors })).toEqual({
      title: 'Explorer · Level 3', note: '7 more plans to reach Trailblazer', progress: 8 / 15,
    });
    expect(levelHeader({ stats: { ...stats, plans_done: 50 }, level: 5, level_floors }).progress).toBe(1);
  });
  it('joins handle and city', () => {
    expect(handleLine('Hershey', 'Austin, TX')).toBe('@Hershey · Austin, TX');
    expect(handleLine('@h', null)).toBe('@h');
    expect(handleLine(null, 'Austin')).toBe('Austin');
    expect(handleLine(null, null)).toBe('');
  });
});

const group = (id: string, name: string, want_count: number): BucketGroupItem => ({ experience_id: id, name, category: 'Food', want_count, wanted_by_user: false, added_by: [] });
const personal = (id: string, name: string, group_name: string): BucketPersonalItem => ({ experience_id: id, name, category: 'Food', group_id: `g-${group_name}`, group_name });

describe('bucket list', () => {
  it('words the want count like the app', () => {
    expect(wantLine(1)).toBe('1 wants to do this');
    expect(wantLine(4)).toBe('4 want to do this');
    expect(wantLine(0)).toBe('0 want to do this');
  });
  it('sorts a group list most wanted first, then by name, without mutating', () => {
    const input = [group('a', 'Zilker kayaks', 2), group('b', 'Barton Springs', 2), group('c', 'Hot air balloon', 5)];
    const sorted = sortBucketItems(input);
    expect(sorted.map(i => i.experience_id)).toEqual(['c', 'b', 'a']);
    expect(input.map(i => i.experience_id)).toEqual(['a', 'b', 'c']);
  });
  it('sorts a personal list by name, then group', () => {
    const sorted = sortBucketItems([personal('1', 'Hiking', 'Roommates'), personal('2', 'Brunch', 'Study Group'), personal('3', 'Hiking', 'Friday Crew')]);
    expect(sorted.map(i => i.experience_id)).toEqual(['2', '3', '1']);
  });
  it('caps rows and counts the rest', () => {
    expect(capRows([1, 2, 3, 4], 3)).toEqual({ shown: [1, 2, 3], hidden: 1 });
    expect(capRows([1], 3)).toEqual({ shown: [1], hidden: 0 });
    expect(capRows([1, 2], 0)).toEqual({ shown: [], hidden: 2 });
  });
  it('lists only groups the user can still use', () => {
    const list = activeMemberships([
      { group_id: 'b', group_name: 'Roommates', removed_at: null, blocked: false },
      { group_id: 'a', group_name: 'Friday Crew', archived_at: '2026-01-01' },
      { group_id: 'c', group_name: 'Left', removed_at: '2026-01-01' },
      { group_id: 'd', group_name: 'Blocked', blocked: true },
    ]);
    expect(list.map(g => g.label)).toEqual(['Friday Crew (archived)', 'Roommates']);
  });
  it('names the scope', () => {
    const groups = [{ id: 'g1', name: 'Friday Crew' }];
    expect(scopeLabel('', groups)).toBe('Mine');
    expect(scopeLabel('g1', groups)).toBe('Friday Crew');
    expect(scopeLabel('zz', groups)).toBe('This group');
  });
  it('explains the write errors', () => {
    expect(describeBucketError('not_a_member')).toMatch(/isn't in this group/);
    expect(describeBucketError('experience_not_found')).toMatch(/published/);
    expect(describeBucketError('group_required')).toMatch(/Pick a group/);
    expect(describeBucketError('invalid_wanted')).toBeTruthy();
    expect(describeBucketError('group_not_found')).toMatch(/no longer exists/);
    expect(describeBucketError('nope')).toBeNull();
  });
});

const item = (over: Partial<AlbumItem>): AlbumItem => ({
  id: 'i', kind: 'photo', audience: 'plan', uploader_id: 'u', uploader_name: 'Maya Kim', has_note: false, created_at: '2026-11-01T22:00:00Z', report_count: 0, reports: [], ...over,
});

describe('album', () => {
  it('counts items from the list', () => {
    const items = [item({ id: '1' }), item({ id: '2', kind: 'note', has_note: true }), item({ id: '3', audience: 'group', report_count: 2 }), item({ id: '4', report_count: 1 })];
    expect(albumCounts(items)).toEqual({ items: 4, photos: 3, notes: 1, shared: 1, reportedItems: 2, totalReports: 3 });
    expect(albumCounts([])).toEqual({ items: 0, photos: 0, notes: 0, shared: 0, reportedItems: 0, totalReports: 0 });
  });
  it('shows time together like the Figma frame', () => {
    expect(togetherLabel('2026-11-01T22:00:00Z', '2026-11-02T00:30:00Z')).toBe('2.5 hrs');
    expect(togetherLabel('2026-11-01T22:00:00Z', '2026-11-02T00:00:00Z')).toBe('2 hrs');
    expect(togetherLabel('2026-11-01T22:00:00Z', '2026-11-01T23:00:00Z')).toBe('1 hr');
    expect(togetherLabel('2026-11-01T22:00:00Z', '2026-11-01T22:45:00Z')).toBe('45 min');
    expect(togetherLabel(null, null)).toBe('–');
    expect(togetherLabel('2026-11-01T22:00:00Z', '2026-11-01T21:00:00Z')).toBe('–');
  });
  it('formats the date in the plan zone', () => {
    expect(albumDate('2026-11-02T03:30:00Z')).toBe('Nov 1');
    expect(albumDate('2026-11-02T03:30:00Z', 'Not/AZone')).toBe('Nov 1');
    expect(albumDate('garbage')).toBe('');
    expect(albumSubtitle('2026-11-01T22:00:00Z', 'Friday Crew')).toBe('Nov 1 · Friday Crew');
    expect(albumSubtitle(null, 'Friday Crew')).toBe('Friday Crew');
  });
  it('gives a tile the same tint every time', () => {
    expect(tintIndex('abc')).toBe(tintIndex('abc'));
    expect(tintIndex('abc', 4)).toBeLessThan(4);
  });
});
