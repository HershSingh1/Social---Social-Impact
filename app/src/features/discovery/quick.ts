import { isEvent } from './catalog';
import type { SaveRow } from './saves';
import type { Experience } from './useExperiences';

// The 4.3 Map quick filters (Figma 4223:5823) that the Filters sheet doesn't have. Free and Outdoors are the sheet's
// own price and activity filters, so they aren't listed here and stay in step with the sheet.
export type QuickFilter = 'top-picks' | 'events' | 'friends' | 'tonight' | 'saved';

export const QUICK_LABEL: Record<QuickFilter, string> = {
  'top-picks': 'Top picks', events: 'Events', friends: 'Friends', tonight: 'Tonight', saved: 'Saved',
};

/** Austin evenings start at 5 PM. */
const EVENING_HOUR = 17;

/** An event with a session that starts today, Austin time, at 5 PM or later. `today` is "YYYY-MM-DD". */
export function isTonight(item: Pick<Experience, 'timing_kind' | 'sessions'>, today: string): boolean {
  if (!isEvent(item) || !Array.isArray(item.sessions)) return false;
  return item.sessions.some(session => {
    const start = (session as { start_local?: unknown } | null)?.start_local;
    return typeof start === 'string' && start.slice(0, 10) === today && Number(start.slice(11, 13)) >= EVENING_HOUR;
  });
}

export type QuickContext = { saves: readonly SaveRow[]; userId?: string; today: string };

/** A test for the quick filters that are on. Saved is anything the viewer saved, for themselves or a group. Friends is
 * anything someone else in one of the viewer's groups saved there. */
export function quickMatcher(on: ReadonlySet<QuickFilter>, { saves, userId, today }: QuickContext): (item: Experience) => boolean {
  const saved = new Set(saves.filter(r => r.user_id === userId).map(r => r.experience_id));
  const friends = new Set(saves.filter(r => r.group_id !== null && r.user_id !== userId).map(r => r.experience_id));
  return item => (!on.has('top-picks') || Boolean(item.matchesInterests))
    && (!on.has('events') || isEvent(item))
    && (!on.has('tonight') || isTonight(item, today))
    && (!on.has('friends') || friends.has(item.id))
    && (!on.has('saved') || saved.has(item.id));
}
