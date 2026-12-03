// Figma: 4322:7724 2.3 Group lobby (parity; base 4169:193), 4192:3004 Lobby → Copy (file 2kbelG2zUMSgjLrSy0YLUF).
// "Not joined yet" with Remind and Remind all is A4 (invites/NotJoinedCard.tsx, frames 4225:10074, 4192:3149, 4225:10157).
// The owner's controls (new code, revoke, remove, transfer), the removed list and Leave are in the ⋯ group menu (GroupMenu).
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useState, type ReactNode } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, Screen, Toast, useToast } from '../../ui';
import { color, minTap, size, space, type } from '../../ui/theme';
import { formatWhen } from '../../lib/time';
import { formatCode, shareText, spokenCode } from './api';
import { GroupFrame, NavIcon } from './GroupFrame';
import { GroupMenu } from './GroupMenu';
import { MemberRow, NO_LONGER_IN_GROUP } from './GroupRosterScreen';
import { InviteFromContacts } from '../invites/InviteFromContacts';
import { InviteMembers } from '../invites/InviteMembers';
import { NotJoinedCard } from '../invites/NotJoinedCard';
import { inviteMessage } from '../invites/message';
import { fetchGroupExtras, groupExtrasKey } from './overview';
import { useGroupRoster } from './useGroupRoster';
import { Icon } from '@/ui/Icon';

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
      <Icon name="chevron-left" size={size.tabIcon} color={color.text} />
    </Pressable>
    <View style={styles.title}>
      <Label accessibilityRole="header" style={type.headline}>{name}</Label>
      <Label style={styles.caption}>{count === 1 ? '1 member' : `${count} members`}</Label>
    </View>
    <View style={styles.aside}>{children}</View>
  </View>;
}

export function GroupLobbyScreen({ groupId, userId, onStartPlan, onBack }: Props) {
  const roster = useGroupRoster(groupId);
  const extras = useQuery({ queryKey: groupExtrasKey(groupId), queryFn: () => fetchGroupExtras(groupId), refetchInterval: 30_000 });
  const [menu, setMenu] = useState(false);
  const toast = useToast();
  const retry = () => { void roster.refetch(); void extras.refetch(); };

  if (roster.isPending || extras.isPending) return <Screen><Loading label="Loading this group…" /></Screen>;
  // Nothing loaded: the full retry state. A failed refresh further down keeps what was loaded.
  if (!roster.data || !extras.data) return <Screen><ErrorState message="Couldn’t load this group." onRetry={retry} /></Screen>;

  const { groupName, members } = roster.data;
  const { code } = extras.data;
  const isOwner = members.some(m => m.userId === userId && m.isOwner);
  // RLS returns nothing once you've left or been removed, so an empty roster means you're no longer in it.
  if (members.length === 0) return <Screen>
    <Empty title="You’re no longer in this group" description={NO_LONGER_IN_GROUP} />
    <Button label="Back to your groups" variant="secondary" onPress={onBack} />
  </Screen>;
  const name = groupName || 'Group';

  return <GroupFrame title={name} subtitle={members.length === 1 ? '1 member' : `${members.length} members`}
    left={<NavIcon icon="chevron-left" label="Back" onPress={onBack} />}
    right={<NavIcon icon="ellipsis" label="Group menu" onPress={() => setMenu(true)} />}
    footer={<>
      <Toast message={toast.message} icon={<Icon name="check" size={18} color={color.onPrimary} />} />
      <Button label="Start planning" onPress={onStartPlan} />
    </>}>
    {(roster.isError || extras.isError) && <ErrorState message="Couldn’t refresh this group. Showing what we loaded last." onRetry={retry} />}

    <Card>
      {code ? <>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Label style={styles.caption}>Group code</Label>
            <Label accessibilityLabel={`Group code ${spokenCode(code.code)}`} style={type.title1}>{formatCode(code.code)}</Label>
          </View>
          <Button label="Copy" accessibilityLabel="Copy group code" variant="secondary" size="small"
            onPress={async () => { await Clipboard.setStringAsync(code.code); toast.show('Code copied'); }} />
          <Button label="Share link" accessibilityLabel="Share group code" size="small"
            onPress={async () => { await Share.share({ message: shareText(groupName, code.code) }); }} />
        </View>
        <Label style={styles.caption}>Valid until {formatWhen(code.expiresAt)}</Label>
        <InviteFromContacts message={inviteMessage(groupName, code.code)} code={code.code} />
      </> : <Label style={styles.secondary}>{isOwner ? 'No active code. Make a new one from the ⋯ menu when you want more people to join.' : 'No active code. The owner can make a new one.'}</Label>}
      <InviteMembers groupId={groupId} userId={userId} />
    </Card>

    <Card style={styles.list}>
      <View style={styles.row}>
        <Label accessibilityRole="header" style={[type.title2, styles.flex]}>Joined</Label>
        <Label accessibilityLabel={`${members.length} joined`} style={styles.secondary}>{members.length}</Label>
      </View>
      {members.map(member => <MemberRow key={member.userId} member={member} you={member.userId === userId} />)}
    </Card>

    <NotJoinedCard groupId={groupId} onNotice={toast.show} />

    <GroupMenu groupId={groupId} userId={userId} visible={menu} onClose={() => setMenu(false)} onLeft={onBack} onNotice={toast.show} />
  </GroupFrame>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  secondary: { color: color.textSecondary },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, alignItems: 'center' },
  aside: { minWidth: minTap, flexDirection: 'row', justifyContent: 'flex-end' },
  iconButton: { minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  // Joined card in the frame: 16 / 6 padding, 2 between rows.
  list: { paddingTop: 16, paddingBottom: 6, gap: space.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  flex: { flex: 1 },
});
