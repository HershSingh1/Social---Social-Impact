import type { Experience } from '../api';

// AGENTS.md rule 9: placeholder rows carry a source starting with "PLACEHOLDER:".
export const isPlaceholder = (e: Pick<Experience, 'source'>) => e.source.startsWith('PLACEHOLDER:');

/** Why a row still needs a person to look at it. Empty means it looks complete. */
export function needsChecking(e: Pick<Experience, 'source' | 'checked_on' | 'lat' | 'lng' | 'image_url'>): string[] {
  const reasons: string[] = [];
  if (isPlaceholder(e)) reasons.push('Placeholder source');
  if (!e.checked_on) reasons.push('Never checked');
  if (e.lat == null || e.lng == null) reasons.push('No coordinates');
  if (!e.image_url) reasons.push('No image');
  return reasons;
}
