import * as Linking from 'expo-linking';
import { supabase } from '../../lib/supabase';

export const GROUP_NAME_MAX = 50;

export type CreatedGroup = { groupId: string; code: string; expiresAt: string };
export type Member = { userId: string; name: string; avatarPath: string | null; isOwner: boolean };
export type Roster = { groupName: string; members: Member[] };

/** The server raises these as the message of a P0001 error (see `create_group`, TEC-27). */
export class GroupError extends Error {
  constructor(public readonly code: 'invalid_group_name' | 'group_limit_reached' | 'unknown') {
    super(code);
  }
}

export function validateGroupName(raw: string): string | null {
  const name = raw.trim();
  if (name.length === 0) return 'Give your group a name.';
  if (Array.from(name).length > GROUP_NAME_MAX) return `Use ${GROUP_NAME_MAX} characters or fewer.`;
  return null;
}

/** Retrying with the same `clientKey` returns the same group and code, so a retry never duplicates (G13). */
export async function createGroup(clientKey: string, name: string): Promise<CreatedGroup> {
  const { data, error } = await supabase.rpc('create_group', { client_key: clientKey, name });
  if (error) {
    const known = (['invalid_group_name', 'group_limit_reached'] as const).find(code => error.message.includes(code));
    throw new GroupError(known ?? 'unknown');
  }
  const result = data as { group_id: string; code: string; expires_at: string };
  return { groupId: result.group_id, code: result.code, expiresAt: result.expires_at };
}

export const rosterKey = (groupId: string) => ['group-roster', groupId] as const;

type MemberRow = { user_id: string; role: 'owner' | 'member' };
type CardRow = { user_id: string; display_name: string; avatar_path: string | null };

/** Reads go through RLS; other people's name and photo only come from `get_profile_cards` (TEC-102). */
export async function fetchRoster(groupId: string): Promise<Roster> {
  const [group, rows] = await Promise.all([
    supabase.from('groups').select('name').eq('id', groupId).maybeSingle(),
    supabase.from('group_members').select('user_id, role').eq('group_id', groupId)
      .is('removed_at', null).eq('blocked', false).order('joined_at', { ascending: true }),
  ]);
  if (group.error) throw group.error;
  if (rows.error) throw rows.error;
  const memberRows = (rows.data ?? []) as MemberRow[];
  if (memberRows.length === 0) return { groupName: (group.data as { name: string } | null)?.name ?? '', members: [] };

  const cards = await supabase.rpc('get_profile_cards', { user_ids: memberRows.map(row => row.user_id) });
  if (cards.error) throw cards.error;
  const byId = new Map(((cards.data ?? []) as CardRow[]).map(card => [card.user_id, card]));
  return {
    groupName: (group.data as { name: string } | null)?.name ?? '',
    members: memberRows.map(row => ({
      userId: row.user_id,
      name: byId.get(row.user_id)?.display_name ?? 'Member',
      avatarPath: byId.get(row.user_id)?.avatar_path ?? null,
      isOwner: row.role === 'owner',
    })),
  };
}

/** "K7Q2MX" is shown as "K7Q 2MX" (Figma). Screen readers get it letter by letter. */
export const formatCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;
export const spokenCode = (code: string) => code.split('').join(' ');
/** Share link (4192:2878). The link opens the group's join preview in the app; web links that also work without the
 *  app are on hold, so it uses the app's own scheme for now (F15). The code is in the text for anyone without the app. */
export const shareText = (groupName: string, code: string) =>
  `Join ${groupName} on Figo: ${Linking.createURL(`/join/${code}`)}\nOr open Figo, tap Join with code and enter ${code}.`;

// Opt-in group location (D3, TEC-176). Phone access to location is separate from sharing with a group: this file only
// talks to the server about the second one. Sharing is off until a person turns it on for one named group, and the
// server keeps a coarse spot (about 1 km) for 24 hours, so the exact position never leaves the phone. Never log fixes.
export type LocationPin = { initial: string; latitude: number; longitude: number; mine: boolean };
/** `ready` has pins and a midpoint. The other two have neither and carry no head count: the server shows pins only when
 *  at least `minSharers` people share and the viewer is one of them. */
export type GroupLocationState = 'ready' | 'not_sharing' | 'not_enough_sharers';
export type GroupLocationView = {
  state: GroupLocationState; pins: LocationPin[]; minSharers: number; midpoint: { latitude: number; longitude: number } | null;
};
export type LocationShare = { groupId: string; expiresAt: string };

/** Scoped by user so a cached answer never outlives the account it was fetched for. */
export const groupLocationKey = (userId: string, groupId: string) => ['group-location', userId, groupId] as const;
export const myLocationSharesKey = ['my-location-shares'] as const;

export type LocationShareErrorCode = 'too_many_updates' | 'not_a_member' | 'group_archived' | 'invalid_location' | 'unknown';
export class LocationShareError extends Error {
  constructor(public readonly code: LocationShareErrorCode) { super(code); }
}

export function locationShareMessage(error: unknown): string {
  const code = error instanceof LocationShareError ? error.code : 'unknown';
  switch (code) {
    case 'too_many_updates': return 'You just updated this. Wait half a minute and try again.';
    case 'not_a_member': return 'You are no longer in this group.';
    case 'group_archived': return 'This group has been archived.';
    case 'invalid_location': return 'Couldn’t read your location. Try again.';
    default: return 'Couldn’t change sharing. Nothing was changed. Try again.';
  }
}

/** Turning sharing off sends no position. Turning it on sends the phone's fix once; the server coarsens it. */
export async function setGroupLocation(groupId: string, point: { latitude: number; longitude: number } | null): Promise<void> {
  const { error } = await supabase.rpc('set_group_location', {
    group_id: groupId, sharing: point !== null, lat: point?.latitude ?? null, lng: point?.longitude ?? null,
  });
  if (error) {
    const known = (['too_many_updates', 'not_a_member', 'group_archived', 'invalid_location'] as const).find(code => error.message.includes(code));
    throw new LocationShareError(known ?? 'unknown');
  }
}

/** Which groups the viewer is sharing with right now. Coordinates are not readable by clients, so none are asked for. */
export async function fetchMyLocationShares(): Promise<LocationShare[]> {
  const { data, error } = await supabase.from('group_location_shares').select('group_id, expires_at');
  if (error) throw error;
  return ((data ?? []) as { group_id: string; expires_at: string }[]).map(row => ({ groupId: row.group_id, expiresAt: row.expires_at }));
}

/** Approximate pins and the midpoint for one group. Throws LocationShareError('not_a_member') once the viewer is out of the group. */
export async function fetchGroupLocation(groupId: string): Promise<GroupLocationView> {
  const { data, error } = await supabase.rpc('group_location_pins', { group_id: groupId });
  if (error) throw error.message.includes('not_a_member') ? new LocationShareError('not_a_member') : error;
  const view = data as {
    state: GroupLocationState; pins: { initial: string; lat: number; lng: number; mine: boolean }[]; min_sharers: number;
    midpoint: { lat: number; lng: number } | null;
  };
  return {
    state: view.state,
    pins: view.pins.map(pin => ({ initial: pin.initial, latitude: pin.lat, longitude: pin.lng, mine: pin.mine })),
    minSharers: view.min_sharers,
    midpoint: view.midpoint ? { latitude: view.midpoint.lat, longitude: view.midpoint.lng } : null,
  };
}
