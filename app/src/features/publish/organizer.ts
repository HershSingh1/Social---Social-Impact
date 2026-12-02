// The public organizer page reads get_organizer: a host's display name and their published events. The server answers
// organizer_not_found for anyone without a published event, so this never reveals a profile that is not a host.
import { supabase } from '../../lib/supabase';

export type OrganizerEvent = {
  id: string; name: string; category: string; image_url: string | null;
  price_kind: 'free' | 'exact' | 'estimated' | 'unknown'; price_min: number | null; price_max: number | null;
  starts_at: string | null;
};
export type Organizer = { id: string; display_name: string | null; events: OrganizerEvent[] };

export const organizerKey = (hostId: string) => ['organizer', hostId] as const;

/** Null when the host has no published events. */
export async function loadOrganizer(hostId: string): Promise<Organizer | null> {
  const { data, error } = await supabase.rpc('get_organizer', { host: hostId });
  if (error) {
    if (error.message.includes('organizer_not_found')) return null;
    throw error;
  }
  return data as Organizer;
}

/** Upcoming soonest first, past most recent first. An event without a start time counts as upcoming. */
export function splitEvents(events: OrganizerEvent[], now = new Date()) {
  const upcoming = events.filter(e => !e.starts_at || new Date(e.starts_at).getTime() >= now.getTime());
  const past = events.filter(e => e.starts_at && new Date(e.starts_at).getTime() < now.getTime()).reverse();
  return { upcoming, past };
}
