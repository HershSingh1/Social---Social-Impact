// Figma: 4170:352 Group menu · owner, 4170:167 Group menu · member (Action menu sheet titled with the group's name),
// confirmations 4216:5349 (file 2kbelG2zUMSgjLrSy0YLUF). One component for the ⋯ on the lobby and on the group hub.
// The owner's controls (new code, revoke, remove, transfer) and Leave moved here from inline buttons; the server still
// checks every permission, the menu only leaves out what a member can't use. All writes are the existing manage RPCs.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { avatarUrl } from '../../lib/avatar';
import { Avatar, Button, Label, Sheet } from '../../ui';
import { color, minTap, opacity, space, type } from '../../ui/theme';
import { fetchRoster, formatCode, rosterKey } from './api';
import { ActionMenu, type MenuAction } from './ActionMenu';
import { ManageSheet, type Action, type Person } from './GroupManage';
import { allowBack, fetchRemoved, leaveGroup, regenerateCode, removedKey, removeMember, revokeCode, transferOwner } from './manage';
import { fetchGroupExtras, groupExtrasKey, myGroupsKey } from './overview';

type Props = {
  groupId: string;
  userId: string;
  visible: boolean;
  onClose: () => void;
  /** After leaving the group. */
  onLeft: () => void;
  /** A short confirmation for a toast. */
  onNotice: (message: string) => void;
};

type Picker = 'remove' | 'transfer';
const PICKER_TITLE: Record<Picker, string> = { remove: 'Remove member', transfer: 'Transfer ownership' };

export function GroupMenu({ groupId, userId, visible, onClose, onLeft, onNotice }: Props) {
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  // The lobby and the hub already hold and refresh these (and the roster's realtime channel); the menu shares their
  // cache and only reads when it is open, so it never opens a second subscription for the same group.
  const roster = useQuery({ queryKey: rosterKey(groupId), queryFn: () => fetchRoster(groupId), enabled: visible });
  const extras = useQuery({ queryKey: groupExtrasKey(groupId), queryFn: () => fetchGroupExtras(groupId), enabled: visible });
  // Names seen on the roster, so a person the owner just removed still shows their name under Removed.
  const knownNames = useRef(new Map<string, string>());
  useEffect(() => { for (const m of roster.data?.members ?? []) knownNames.current.set(m.userId, m.name); }, [roster.data]);
  const members = roster.data?.members ?? [];
  const isOwner = members.some(m => m.userId === userId && m.isOwner);
  const removed = useQuery({ queryKey: removedKey(groupId), queryFn: () => fetchRemoved(groupId, knownNames.current), enabled: isOwner && (visible || picker !== null) });

  const groupName = roster.data?.groupName || 'Group';
  const code = extras.data?.code ?? null;
  const others = members.filter(m => m.userId !== userId);
  const removedPeople: Person[] = (removed.data ?? []).map(person => ({ userId: person.userId, name: person.name }));

  async function confirm(chosen: Action) {
    const refresh = () => Promise.all([rosterKey(groupId), groupExtrasKey(groupId), removedKey(groupId), myGroupsKey]
      .map(queryKey => queryClient.invalidateQueries({ queryKey })));
    switch (chosen.kind) {
      case 'revoke': await revokeCode(groupId); onNotice('Code revoked. Current members stay.'); break;
      case 'regenerate': onNotice(`New code: ${formatCode((await regenerateCode(groupId)).code)}`); break;
      case 'remove': await removeMember(groupId, chosen.member.userId); onNotice(`${chosen.member.name} was removed.`); break;
      case 'transfer': await transferOwner(groupId, chosen.member.userId); onNotice(`${chosen.member.name} is now the owner.`); break;
      case 'allow-back': await allowBack(groupId, chosen.member.userId); onNotice(`${chosen.member.name} can join again with the current code.`); break;
      case 'leave': await leaveGroup(groupId); setAction(null); void queryClient.invalidateQueries({ queryKey: myGroupsKey }); onLeft(); return;
    }
    setAction(null);
    await refresh();
  }

  const leave = { key: 'leave', icon: 'x', label: 'Leave group',
    onPress: () => setAction({ kind: 'leave', groupName, isOwner, others: others.length }) } satisfies MenuAction;
  const actions: MenuAction[] = isOwner ? [
    { key: 'new-code', icon: 'repeat', label: 'New code', onPress: () => setAction({ kind: 'regenerate', code: code?.code ?? null }) },
    ...(code ? [{ key: 'revoke', icon: 'lock' as const, label: 'Revoke code', onPress: () => setAction({ kind: 'revoke', code: code.code }) }] : []),
    // Removed people are listed, with Allow back, in the Remove member sheet, so that row also shows when only they remain.
    ...(others.length > 0 || removedPeople.length > 0
      ? [{ key: 'remove', icon: 'user' as const, label: 'Remove member', onPress: () => setPicker('remove') }] : []),
    ...(others.length > 0 ? [{ key: 'transfer', icon: 'user' as const, label: 'Transfer ownership', onPress: () => setPicker('transfer') }] : []),
    leave,
  ] : [leave];

  const pickable: Person[] = others.map(m => ({ userId: m.userId, name: m.name }));
  const avatars = new Map(members.map(m => [m.userId, avatarUrl(m.avatarPath)]));
  // The confirmation opens once the picker has closed (see Sheet's onClosed).
  const next = useRef<Action | null>(null);
  const pick = (person: Person) => {
    next.current = { kind: picker === 'transfer' ? 'transfer' : 'remove', member: person };
    setPicker(null);
  };
  const allow = (person: Person) => { next.current = { kind: 'allow-back', member: person }; setPicker(null); };
  const openNext = () => { if (next.current) setAction(next.current); next.current = null; };

  return <>
    <ActionMenu title={groupName} visible={visible} onClose={onClose} actions={actions} />
    <Sheet title={picker ? PICKER_TITLE[picker] : ''} visible={picker !== null} onClose={() => setPicker(null)}
      onClosed={openNext} closePlacement="bottom">
      <View>
        {pickable.map(person => <Pressable key={person.userId} accessibilityRole="button" accessibilityLabel={`${PICKER_TITLE[picker ?? 'remove']}: ${person.name}`}
          onPress={() => pick(person)} style={({ pressed }) => [styles.person, pressed && styles.pressed]}>
          <Avatar name={person.name} uri={avatars.get(person.userId)} />
          <Label style={type.bodyStrong}>{person.name}</Label>
        </Pressable>)}
      </View>
      {picker === 'remove' && removedPeople.length > 0 && <View>
        <Label accessibilityRole="header" style={styles.overline}>Removed</Label>
        <Label style={styles.caption}>They can’t rejoin until you allow them back.</Label>
        {removedPeople.map(person => <View key={person.userId} style={styles.person}>
          <Label style={[type.bodyStrong, styles.name]}>{person.name}</Label>
          <Button label="Allow back" accessibilityLabel={`Allow ${person.name} back`} variant="secondary" size="small"
            onPress={async () => allow(person)} />
        </View>)}
      </View>}
    </Sheet>
    <ManageSheet action={action} onClose={() => setAction(null)} onConfirm={confirm} />
  </>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  overline: { ...type.overline, color: color.textTertiary },
  name: { flex: 1 },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: space.xs },
  pressed: { opacity: opacity.pressed },
});
