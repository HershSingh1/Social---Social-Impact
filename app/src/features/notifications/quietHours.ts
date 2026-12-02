// The person's quiet-hours window: no push inside it, held pushes go out after it. Stored as wall-clock "HH:MM"
// plus the phone's IANA zone (set_quiet_hours); nothing here reaches the Activity feed, which keeps every item.
import { supabase } from '../../lib/supabase';

export const quietHoursKey = ['quiet-hours'] as const;

export type QuietHours = { enabled: boolean; start: string; end: string; timeZone: string };

export const DEFAULT_QUIET_HOURS = { enabled: false, start: '22:00', end: '08:00' } as const;

export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago';

type Row = { enabled: boolean; start_time: string; end_time: string; time_zone: string };

export async function fetchQuietHours(): Promise<QuietHours | null> {
  const { data, error } = await supabase.from('quiet_hours').select('enabled, start_time, end_time, time_zone');
  if (error) throw error;
  const row = ((data ?? []) as Row[])[0];
  return row ? { enabled: row.enabled, start: row.start_time.slice(0, 5), end: row.end_time.slice(0, 5), timeZone: row.time_zone } : null;
}

export async function saveQuietHours(next: { enabled: boolean; start: string; end: string }): Promise<void> {
  const { error } = await supabase.rpc('set_quiet_hours', {
    enabled: next.enabled, start_time: next.start, end_time: next.end, time_zone: deviceZone(),
  });
  if (error) throw error;
}

/** "10 PM" or "8:30 AM" for an "HH:MM" value. */
export function hourLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

export function windowLabel(q: Pick<QuietHours, 'enabled' | 'start' | 'end'> | null): string {
  return q?.enabled ? `${hourLabel(q.start)} to ${hourLabel(q.end)}` : 'Off';
}

// The native wheels work in Dates; a fixed local date keeps "HH:MM" independent of the phone's zone and of
// daylight saving.
export const toWheel = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return new Date(2000, 0, 1, h, m); };
export const fromWheel = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
