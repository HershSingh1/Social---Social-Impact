// Figma: 4322:7564 2.1b Your groups (parity, file 2kbelG2zUMSgjLrSy0YLUF). Replaces the old Manage groups list.
// Rows follow the frame: a 44 pt group tile, name and "members · what's next", and a chevron (no avatar stack).
import { useQuery } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading } from '../../ui';
import { Icon } from '@/ui/Icon';
import { color, minTap, radius, space, type } from '../../ui/theme';
import { GroupFrame, NavIcon } from './GroupFrame';
import { fetchMyGroups, myGroupsKey, type GroupSummary } from './overview';

type Props = {
  userId: string;
  onCreate: () => void;
  onJoin: () => void;
  onBack?: () => void;
  onOpenGroup: (groupId: string) => void;
};

const members = (n: number) => (n === 1 ? '1 member' : `${n} members`);
export const groupCount = (n: number) => (n === 1 ? '1 group' : `${n} groups`);

function GroupRow({ group, onPress }: { group: GroupSummary; onPress: () => void }) {
  const detail = `${members(group.memberCount)} · ${group.next}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${group.name}, ${detail}`} onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
    <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name="users" size={20} color={color.orangeInk} />
    </View>
    <View style={styles.text}>
      <Label style={type.bodyStrong} numberOfLines={1}>{group.name}</Label>
      <Label style={styles.caption} numberOfLines={2}>{detail}</Label>
    </View>
    <Icon name="chevron-right" size={18} color={color.textTertiary} />
  </Pressable>;
}

export function FriendsScreen({ userId, onCreate, onJoin, onBack, onOpenGroup }: Props) {
  const groups = useQuery({ queryKey: [...myGroupsKey, userId], queryFn: () => fetchMyGroups(userId), refetchInterval: 30_000 });
  const retry = () => { void groups.refetch(); };

  return <GroupFrame title="Your groups" subtitle={groups.data ? groupCount(groups.data.length) : undefined}
    left={onBack && <NavIcon icon="chevron-left" label="Back" onPress={onBack} />}
    footer={<View style={styles.actions}>
      <View style={styles.flex}><Button label="Join with code" variant="secondary" revised onPress={onJoin} /></View>
      <View style={styles.flex}><Button label="New group" revised onPress={onCreate} /></View>
    </View>}>
    {groups.isPending ? <Loading label="Loading your groups…" />
      : !groups.data ? <ErrorState message="Couldn’t load your groups." onRetry={retry} />
      : <>
        {/* A failed refresh keeps the list we already have. */}
        {groups.isError && <ErrorState message="Couldn’t refresh your groups. Showing the last list we loaded." onRetry={retry} />}
        {groups.data.length === 0
          ? <Empty title="No groups yet" description="Create a group, or join one with a code from a friend." />
          : <Card style={styles.card}>{groups.data.map(group => <GroupRow key={group.id} group={group} onPress={() => onOpenGroup(group.id)} />)}</Card>}
      </>}
  </GroupFrame>;
}

const styles = StyleSheet.create({
  // Card in the frame: 6 / 16 padding, 4 between rows, rows 10 pt top and bottom.
  card: { paddingVertical: 6, paddingHorizontal: 16, gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: 10 },
  pressed: { opacity: 0.5 },
  tile: { width: 44, height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: color.tileBorder, backgroundColor: color.tileFill,
    alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
  actions: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
