// Figma: 4145:19786 P0-03 · Group · you're no longer in this group (members: 4046:4006 PRO-17) (file MkYNxuYFuktTR0yGExJnK7; see docs/figma-frames.md).
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar, Card, Empty, ErrorState, Label, Loading, Screen, Tag } from '../../ui';
import { avatarUrl } from '../../lib/avatar';
import { color, space, type } from '../../ui/theme';
import type { Member } from './api';
import { useGroupRoster } from './useGroupRoster';

export const NO_LONGER_IN_GROUP = 'You left or were removed, so its members, ideas and votes are hidden. Plans you were invited to stay in the Plans tab.';

export function MemberRow({ member, you = false, children }: { member: Member; you?: boolean; children?: ReactNode }) {
  return <View style={styles.row}>
    <Avatar name={member.name} uri={avatarUrl(member.avatarPath)} />
    <Label style={[type.bodyStrong, styles.name]}>{you ? `${member.name} (you)` : member.name}</Label>
    {/* Tag is top-aligned on its own; the frame (4322:7724) centres it on the name. */}
    {member.isOwner && <View style={styles.tag}><Tag label="Organizer" variant="dark" /></View>}
    {children}
  </View>;
}

export function GroupRosterScreen({ groupId }: { groupId: string }) {
  const roster = useGroupRoster(groupId);
  const { data } = roster;

  // Loading only before anything has been read. After that a failed refresh keeps the list on screen.
  if (roster.isPending) return <Screen><Loading label="Loading members…" /></Screen>;
  if (!data) return <Screen><ErrorState message="Couldn’t load this group’s members." onRetry={() => { void roster.refetch(); }} /></Screen>;

  const count = data.members.length;
  return <Screen>
    <Label accessibilityRole="header" style={type.title}>{data.groupName || 'Group'}</Label>
    {roster.isError && <ErrorState message="Couldn’t refresh the member list. Showing the last list we loaded." onRetry={() => { void roster.refetch(); }} />}
    {count === 0
      ? <Empty title="You’re no longer in this group" description={NO_LONGER_IN_GROUP} />
      : <Card>
        <View style={styles.header}>
          <Label accessibilityRole="header" style={type.heading}>Members</Label>
          <Label style={styles.count}>{count === 1 ? '1 member' : `${count} members`}</Label>
        </View>
        {data.members.map(member => <MemberRow key={member.userId} member={member} />)}
      </Card>}
  </Screen>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  count: { ...type.subhead, color: color.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  name: { flex: 1 },
  tag: { alignSelf: 'center' },
});
