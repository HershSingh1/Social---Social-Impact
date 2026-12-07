// Figma: 4322:7458 Tab bar + → create menu · parity (New plan, New group, Join with code), 4192:2079 + → New plan → pick group
// (sheet 4192:2240) (file 2kbelG2zUMSgjLrSy0YLUF).
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, ErrorState, Label, Loading, Sheet } from '@/ui';
import { color, minTap, radius, size, space, type } from '@/ui/theme';
import { useMyGroups } from '../groups/useMyGroups';
import { Icon, type IconName } from '@/ui/Icon';

type Props = {
  userId: string;
  /** Opened inside a group: New plan starts there without asking. */
  groupId?: string;
  onClose: () => void;
  onNewGroup: () => void;
  onJoin: () => void;
  onNewPlan: (groupId: string) => void;
};

function MenuRow({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.row}>
    <View style={styles.iconTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name={icon} size={size.menuIcon} color={color.text} />
    </View>
    <Label style={type.bodyStrong}>{label}</Label>
  </Pressable>;
}

function GroupPicker({ userId, onClose, onNewGroup, onPick }: {
  userId: string; onClose: () => void; onNewGroup: () => void; onPick: (groupId: string) => void;
}) {
  const groups = useMyGroups(userId);
  const [chosen, setChosen] = useState<string>();
  const selected = chosen ?? groups.data?.[0]?.id;
  return <Sheet title="Plan with which group?" visible onClose={onClose} showClose={false}>
    {groups.isPending ? <Loading label="Loading your groups…" />
      : !groups.data ? <ErrorState message="Couldn’t load your groups." onRetry={async () => { await groups.refetch(); }} />
      : groups.data.length === 0
        ? <Empty title="No groups yet" description="Make a group first, then plan with it." icon="users"
          action={{ label: 'New group', onPress: onNewGroup }} />
        : <>
          <View accessibilityRole="radiogroup">
          {groups.isError && <ErrorState message="Couldn’t refresh your groups. Showing the last list we loaded."
            onRetry={async () => { await groups.refetch(); }} />}
          {groups.data.map(group => {
            const on = group.id === selected;
            return <Pressable key={group.id} accessibilityRole="radio" accessibilityLabel={group.name}
              accessibilityState={{ checked: on }} onPress={() => setChosen(group.id)} style={styles.radioRow}>
              <Label style={[type.subhead, styles.flex]}>{group.name}</Label>
              <View style={[styles.radio, on && styles.radioOn]} />
            </Pressable>;
          })}
          </View>
          <Button label="Continue" disabled={!selected} onPress={() => { if (selected) onPick(selected); }} />
        </>}
  </Sheet>;
}

export function CreateSheet({ userId, groupId, onClose, onNewGroup, onJoin, onNewPlan }: Props) {
  const [picking, setPicking] = useState(false);
  if (picking) return <GroupPicker userId={userId} onClose={onClose} onNewGroup={onNewGroup} onPick={onNewPlan} />;
  return <Sheet title="Create" visible onClose={onClose} closePlacement="bottom">
    <MenuRow icon="calendar" label="New plan" onPress={() => (groupId ? onNewPlan(groupId) : setPicking(true))} />
    <MenuRow icon="users" label="New group" onPress={onNewGroup} />
    <MenuRow icon="lock" label="Join with code" onPress={onJoin} />
  </Sheet>;
}

const styles = StyleSheet.create({
  // Overlay/Menu row (4192:2032): 36 pt tile with 9 pt corners, 6 pt above and below.
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: 6 },
  iconTile: { width: size.iconTile, height: size.iconTile, borderRadius: 9, backgroundColor: color.tileFill,
    borderWidth: 1, borderColor: color.tileBorder, alignItems: 'center', justifyContent: 'center' },
  // Picker rows (4192:2240): 13 pt Subhead label, 10 pt above and below; 22 pt radio with a 1.5 pt ring, or a 7 pt primary ring when chosen.
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: 10 },
  flex: { flex: 1 },
  radio: { width: 22, height: 22, borderRadius: radius.pill, borderWidth: 1.5, borderColor: color.lineStrong,
    backgroundColor: color.bg },
  radioOn: { borderWidth: 7, borderColor: color.primary },
});
