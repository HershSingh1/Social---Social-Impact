// Figma: 4169:193 2.3 Group lobby, 4192:3004 Lobby → Copy (file 2kbelG2zUMSgjLrSy0YLUF).
// "Not joined yet" with Remind and Remind all is A4 (invites/NotJoinedCard.tsx, frames 4225:10074, 4192:3149, 4225:10157).
// The owner's code and member controls (A2) live here, under the code card and the roster.
import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, Screen } from '../../ui';
import { color, minTap, size, space, type } from '../../ui/theme';
import { formatWhen } from '../../lib/time';
import { formatCode, rosterKey, shareText, spokenCode } from './api';
import { ManageSheet, type Action } from './GroupManage';
import { MemberRow, NO_LONGER_IN_GROUP } from './GroupRosterScreen';
import { InviteFromContacts } from '../invites/InviteFromContacts';
import { InviteMembers } from '../invites/InviteMembers';
import { NotJoinedCard } from '../invites/NotJoinedCard';
import { inviteMessage } from '../invites/message';
import {
  allowBack, fetchRemoved, leaveGroup, regenerateCode, removedKey, removeMember, revokeCode, transferOwner,
} from './manage';
import { fetchGroupExtras, groupExtrasKey, myGroupsKey } from './overview';
import { useGroupRoster } from './useGroupRoster';

type Props = {
  groupId: string;
  userId: string;
  /** Start planning: the New plan form for this group. */
  onStartPlan: () => void;
  /** After leaving, or from the "no longer in this group" state. */
  onBack: () => void;
};

/** Back arrow, the group's name and its member count; the hub uses it too. */
export function GroupHeader({ name, count, onBack, children }: { name: string; count: number; onBack: () => void; children?: ReactNode }) {
  return <View style={styles.header}>
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.iconButton}>
      <Feather name="chevron-left" size={size.tabIcon} color={color.text} />
    </Pressable>
    <View style={styles.title}>
      <Label accessibilityRole="header" style={type.headline}>{name}</Label>
      <Label style={styles.caption}>{count === 1 ? '1 member' : `${count} members`}</Label>
    </View>
    <View style={styles.aside}>{children}</View>
  </View>;
}

export function GroupLobbyScreen({ groupId, userId, onStartPlan, onBack }: Props) {
  const queryClient = useQueryClient();
  const roster = useGroupRoster(groupId);
  const extras = useQuery({ queryKey: groupExtrasKey(groupId), queryFn: () => fetchGroupExtras(groupId), refetchInterval: 30_000 });
  // Names seen on the roster, so a person the owner just removed still shows their name under Removed.
  const knownNames = useRef(new Map<string, string>());
  useEffect(() => { for (const m of roster.data?.members ?? []) knownNames.current.set(m.userId, m.name); }, [roster.data]);
  const isOwner = !!roster.data?.members.some(m => m.userId === userId && m.isOwner);
  const removed = useQuery({ queryKey: removedKey(groupId), queryFn: () => fetchRemoved(groupId, knownNames.current), enabled: isOwner });
  const [copied, setCopied] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const retry = () => { void roster.refetch(); void extras.refetch(); };

  async function confirm(chosen: Action) {
    const refresh = () => Promise.all([rosterKey(groupId), groupExtrasKey(groupId), removedKey(groupId), myGroupsKey]
      .map(queryKey => queryClient.invalidateQueries({ queryKey })));
    switch (chosen.kind) {
      case 'revoke': await revokeCode(groupId); setNotice('Code revoked. Current members stay.'); break;
      case 'regenerate': setNotice(`New code: ${formatCode((await regenerateCode(groupId)).code)}`); break;
      case 'remove': await removeMember(groupId, chosen.member.userId); setNotice(`${chosen.member.name} was removed.`); break;
      case 'transfer': await transferOwner(groupId, chosen.member.userId); setNotice(`${chosen.member.name} is now the owner.`); break;
      case 'allow-back': await allowBack(groupId, chosen.member.userId); setNotice(`${chosen.member.name} can join again with the current code.`); break;
      case 'leave': await leaveGroup(groupId); setAction(null); void queryClient.invalidateQueries({ queryKey: myGroupsKey }); onBack(); return;
      case 'manage': return;
    }
    setAction(null);
    await refresh();
  }

  if (roster.isPending || extras.isPending) return <Screen><Loading label="Loading this group…" /></Screen>;
  // Nothing loaded: the full retry state. A failed refresh further down keeps what was loaded.
  if (!roster.data || !extras.data) return <Screen><ErrorState message="Couldn’t load this group." onRetry={retry} /></Screen>;

  const { groupName, members } = roster.data;
  const { code } = extras.data;
  // RLS returns nothing once you've left or been removed, so an empty roster means you're no longer in it.
  if (members.length === 0) return <Screen>
    <Empty title="You’re no longer in this group" description={NO_LONGER_IN_GROUP} />
    <Button label="Back to your groups" variant="secondary" onPress={onBack} />
  </Screen>;
  const name = groupName || 'Group';

  return <Screen footer={<Button label="Start planning" onPress={onStartPlan} />}>
    <GroupHeader name={name} count={members.length} onBack={onBack} />
    {(roster.isError || extras.isError) && <ErrorState message="Couldn’t refresh this group. Showing what we loaded last." onRetry={retry} />}

    <Card>
      {code ? <>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Label style={styles.caption}>Group code</Label>
            <Label accessibilityLabel={`Group code ${spokenCode(code.code)}`} style={type.title1}>{formatCode(code.code)}</Label>
          </View>
          <Button label="Copy" accessibilityLabel="Copy group code" variant="secondary" size="small"
            onPress={async () => { await Clipboard.setStringAsync(code.code); setCopied(true); }} />
          <Button label="Share link" accessibilityLabel="Share group code" size="small"
            onPress={async () => { await Share.share({ message: shareText(groupName, code.code) }); }} />
        </View>
        <Label style={styles.caption}>Valid until {formatWhen(code.expiresAt)}</Label>
        {copied && <Label accessibilityRole="alert" accessibilityLiveRegion="polite">Code copied</Label>}
        <InviteFromContacts message={inviteMessage(groupName, code.code)} code={code.code} />
      </> : <Label style={styles.secondary}>{isOwner ? 'No active code. Make a new one when you want more people to join.' : 'No active code. The owner can make a new one.'}</Label>}
      <InviteMembers groupId={groupId} userId={userId} />
      {isOwner && <View style={styles.actions}>
        {code && <Button label="Revoke" accessibilityLabel="Revoke group code" variant="secondary" size="small"
          onPress={() => setAction({ kind: 'revoke', code: code.code })} />}
        <Button label="New code" accessibilityLabel="Make a new group code" variant="secondary" size="small"
          onPress={() => setAction({ kind: 'regenerate', code: code?.code ?? null })} />
      </View>}
    </Card>
    {notice && <Label accessibilityRole="alert" accessibilityLiveRegion="polite">{notice}</Label>}

    <Card>
      <View style={styles.row}>
        <Label accessibilityRole="header" style={[type.title2, styles.flex]}>Joined</Label>
        <Label accessibilityLabel={`${members.length} joined`} style={styles.secondary}>{members.length}</Label>
      </View>
      {members.map(member => <MemberRow key={member.userId} member={member} you={member.userId === userId}>
        {isOwner && member.userId !== userId && <Button label="Manage" accessibilityLabel={`Manage ${member.name}`}
          variant="secondary" size="small" onPress={() => setAction({ kind: 'manage', member })} />}
      </MemberRow>)}
    </Card>

    <NotJoinedCard groupId={groupId} onNotice={setNotice} />

    {isOwner && !!removed.data?.length && <Card>
      <Label accessibilityRole="header" style={type.title2}>Removed</Label>
      <Label style={styles.caption}>They can’t rejoin until you allow them back.</Label>
      {removed.data.map(person => <View key={person.userId} style={styles.row}>
        <Label style={[type.bodyStrong, styles.flex]}>{person.name}</Label>
        <Button label="Allow back" accessibilityLabel={`Allow ${person.name} back`} variant="secondary" size="small"
          onPress={() => setAction({ kind: 'allow-back', member: person })} />
      </View>)}
    </Card>}

    <Button label="Leave group" accessibilityLabel={`Leave ${name}`} variant="secondary"
      onPress={() => setAction({ kind: 'leave', groupName: name, isOwner, others: members.length - 1 })} />

    <ManageSheet action={action} onClose={() => setAction(null)} onChoose={setAction} onConfirm={confirm} />
  </Screen>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  secondary: { color: color.textSecondary },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, alignItems: 'center' },
  aside: { minWidth: minTap, flexDirection: 'row', justifyContent: 'flex-end' },
  iconButton: { minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  flex: { flex: 1 },
});
