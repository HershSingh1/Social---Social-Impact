// Levels sheet (Figma 4199:4317) and the level card on My Profile (4223:6224).
// The plan counts are the ones drawn on the sheet. No team decision has fixed them yet; the server reads the same
// numbers from private.profile_level_floors() (supabase/migrations/20261203050001_profile_summary.sql). Change both together.
export type Level = { level: number; name: string; minPlans: number };

export const LEVELS: readonly Level[] = [
  { level: 1, name: 'Newcomer', minPlans: 0 },
  { level: 2, name: 'Regular', minPlans: 5 },
  { level: 3, name: 'Explorer', minPlans: 15 },
  { level: 4, name: 'Trailblazer', minPlans: 30 },
  { level: 5, name: 'Legend', minPlans: 50 },
];

export const plansText = (count: number) => count === 1 ? '1 plan' : `${count} plans`;

export type LevelProgress = {
  current: Level;
  next: Level | null;
  /** 0 to 1 across the current level's band; 1 at the top level. */
  fraction: number;
  /** "Explorer · Level 3" */
  title: string;
  /** "7 more plans to reach Trailblazer", or a closing line at the top level. */
  hint: string;
};

/** `level` is what the server returned for `plansDone`. An unknown level falls back to the first. */
export function levelProgress(level: number, plansDone: number): LevelProgress {
  const current = LEVELS.find(l => l.level === level) ?? LEVELS[0];
  const next = LEVELS.find(l => l.level === current.level + 1) ?? null;
  const left = next ? Math.max(next.minPlans - plansDone, 0) : 0;
  const span = next ? next.minPlans - current.minPlans : 1;
  const fraction = next ? Math.min(Math.max((plansDone - current.minPlans) / span, 0), 1) : 1;
  return {
    current, next, fraction, title: `${current.name} · Level ${current.level}`,
    hint: next ? `${left} more ${left === 1 ? 'plan' : 'plans'} to reach ${next.name}` : 'You’ve reached the top level',
  };
}
