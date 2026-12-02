// Figma: 4192:1785 Tab bar + → create menu, 4192:2079 + → New plan → pick group (file 2kbelG2zUMSgjLrSy0YLUF).
import Feather from '@expo/vector-icons/Feather';
import { useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, ErrorState, Label, Loading, Sheet } from '@/ui';
import { color, minTap, radius, size, space, type } from '@/ui/theme';
import { useMyGroups } from '../groups/useMyGroups';

type Props = {
  userId: string;
  /** Opened inside a group: New plan starts there without asking. */
  groupId?: string;
  onClose: () => void;
  onNewGroup: () => void;
  onNewPlan: (groupId: string) => void;
  onPostEvent: () => void;
};

function MenuRow({ icon, label, onPress }: { icon: ComponentProps<typeof Feather>['name']; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.row}>
    <View style={styles.iconTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Feather name={icon} size={size.menuIcon} color={color.text} />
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
  return <Sheet title="Plan with which group?" visible onClose={onClose}>
    {groups.isPending ? <Loading label="Loading your groups…" />
      : !groups.data ? <ErrorState message="Couldn’t load your groups." onRetry={async () => { await groups.refetch(); }} />
      : groups.data.length === 0
        ? <Empty title="No groups yet" description="Make a group first, then plan with it." icon="users"
          action={{ label: 'New group', onPress: onNewGroup }} />
        : <View accessibilityRole="radiogroup">
          {groups.isError && <ErrorState message="Couldn’t refresh your groups. Showing the last list we loaded."
            onRetry={async () => { await groups.refetch(); }} />}
          {groups.data.map(group => {
            const on = group.id === selected;
            return <Pressable key={group.id} accessibilityRole="radio" accessibilityLabel={group.name}
              accessibilityState={{ checked: on }} onPress={() => setChosen(group.id)} style={styles.radioRow}>
              <Label style={[type.callout, styles.flex]}>{group.name}</Label>
              <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
            </Pressable>;
          })}
          <Button label="Continue" disabled={!selected} onPress={() => { if (selected) onPick(selected); }} />
        </View>}
  </Sheet>;
}

export function CreateSheet({ userId, groupId, onClose, onNewGroup, onNewPlan, onPostEvent }: Props) {
  const [picking, setPicking] = useState(false);
  if (picking) return <GroupPicker userId={userId} onClose={onClose} onNewGroup={onNewGroup} onPick={onNewPlan} />;
  return <Sheet title="Create" visible onClose={onClose} closePlacement="bottom">
    <MenuRow icon="calendar" label="New plan" onPress={() => (groupId ? onNewPlan(groupId) : setPicking(true))} />
    <MenuRow icon="users" label="New group" onPress={onNewGroup} />
    {/* Not in 4192:1785; 4.6 Post an Event (4223:6111) has no other way in. */}
    <MenuRow icon="edit-3" label="Post an event" onPress={onPostEvent} />
  </Sheet>;
}

const styles = StyleSheet.create({
  // Overlay/Menu row (4192:2032): 36 pt tile with 9 pt corners, 6 pt above and below.
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: 6 },
  iconTile: { width: size.iconTile, height: size.iconTile, borderRadius: 9, backgroundColor: color.tileFill,
    borderWidth: 1, borderColor: color.tileBorder, alignItems: 'center', justifyContent: 'center' },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  flex: { flex: 1 },
  radio: { width: space.xl, height: space.xl, borderRadius: radius.pill, borderWidth: 1, borderColor: color.lineStrong,
    alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: color.primary, backgroundColor: color.primary },
  radioDot: { width: space.sm, height: space.sm, borderRadius: radius.pill, backgroundColor: color.onPrimary },
});
