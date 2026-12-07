// Figma: 4223:6286 6.4 Bucket List (NavBar with back and a "+" action, list switcher, Add item row, To do and Done cards,
// seasonal chips), 4171:1955 Bucket list switcher (a pill naming the list, opening "Show bucket list for" with one radio row
// per list). Mine (private) or one of the viewer's groups. A pinned tab bar is drawn under this screen (4223:6345),
// so the screen leaves out its own bottom safe-area padding.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar, Button, ErrorState, Label, Loading, NavBar, NavIconButton, Sheet } from '../../ui';
import { color, minTap, radius, space, type } from '../../ui/theme';
import { Icon } from '@/ui/Icon';
import { NavScreen } from '../auth/NavScreen';
import { useMyGroups } from '../groups/useMyGroups';
import { BucketIdeas } from './BucketIdeas';

type Props = { userId: string; initialGroupId?: string };

export function BucketListScreen({ userId, initialGroupId }: Props) {
  const groups = useMyGroups(userId);
  const [groupId, setGroupId] = useState<string | undefined>(initialGroupId);
  const list = groups.data ?? [];
  // A group the viewer is no longer in falls back to Mine; the server refuses it either way.
  const group = list.find(g => g.id === groupId);
  const [adding, setAdding] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const waiting = groupId !== undefined && groups.isPending;

  const nav = <NavBar title="Bucket list"
    left={<NavIconButton label="Back" onPress={() => router.back()} icon={<Icon name="chevron-left" size={24} color={color.text} />} />}
    right={<NavIconButton label="Add an idea" onPress={() => setAdding(true)} icon={<Icon name="plus" size={24} color={color.text} />} />} />;
  const lists = [{ key: 'mine', label: 'Mine' }, ...list.map(g => ({ key: g.id, label: g.name }))];
  const current = group?.name ?? 'Mine';
  return <NavScreen nav={nav} gap={space.md} edges={['top', 'left', 'right']}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Showing ${current}. Change list`} onPress={() => setChoosing(true)} style={styles.pill}>
      <Avatar name={current} size="xs" />
      <Label style={styles.pillText} numberOfLines={1}>{current}</Label>
      <Icon name="chevron-down" size={16} color={color.onPrimary} accessibilityElementsHidden />
    </Pressable>
    <Sheet title="Show bucket list for" visible={choosing} onClose={() => setChoosing(false)}>
      <View accessibilityRole="radiogroup">
        {lists.map(l => {
          const chosen = (group?.id ?? 'mine') === l.key;
          return <Pressable key={l.key} accessibilityRole="radio" accessibilityLabel={l.label} accessibilityState={{ checked: chosen }}
            onPress={() => setGroupId(l.key === 'mine' ? undefined : l.key)} style={styles.option}>
            <Label style={[type.body, styles.optionText]}>{l.label}</Label>
            <View style={[styles.radio, chosen && styles.radioOn]}>{chosen && <View style={styles.dot} />}</View>
          </Pressable>;
        })}
      </View>
      <Button label="Done" onPress={() => setChoosing(false)} />
    </Sheet>
    {groups.isError && !groups.data && <ErrorState message="Couldn’t load your groups." onRetry={async () => { await groups.refetch(); }} />}
    {waiting ? <Loading variant="skeleton" label="Loading the bucket list…" />
      : group ? <BucketIdeas key={group.id} userId={userId} scope={{ kind: 'group', groupId: group.id }} listName={group.name}
        adding={adding} onAddingChange={setAdding} />
        : <BucketIdeas key="mine" userId={userId} scope={{ kind: 'mine' }} listName="Mine"
          adding={adding} onAddingChange={setAdding} />}
  </NavScreen>;
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'flex-start', minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.xs,
    paddingLeft: space.xxs, paddingRight: space.sm, borderRadius: radius.pill, backgroundColor: color.primary, maxWidth: '100%' },
  pillText: { ...type.subhead, color: color.onPrimary, flexShrink: 1 },
  option: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm },
  optionText: { flex: 1 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: color.lineStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: color.primary, backgroundColor: color.primary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.onPrimary },
});
