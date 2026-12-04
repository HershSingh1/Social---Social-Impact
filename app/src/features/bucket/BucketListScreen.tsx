// Figma: 4223:6286 6.4 Bucket List (NavBar with back and a "+" action, Segmented switcher for Mine and up to two groups, Add item row,
// To do and Done cards, seasonal chips), 4171:1955 Bucket list switcher (fidelity unverified: built from the node IDs and
// existing patterns). Mine (private) or one of the viewer's groups. A pinned tab bar is drawn under this screen (4223:6345),
// so the screen leaves out its own bottom safe-area padding.
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip, ErrorState, Loading, NavBar, NavIconButton, Segmented } from '../../ui';
import { color, space } from '../../ui/theme';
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
  const waiting = groupId !== undefined && groups.isPending;

  const nav = <NavBar title="Bucket list"
    left={<NavIconButton label="Back" onPress={() => router.back()} icon={<Icon name="chevron-left" size={24} color={color.text} />} />}
    right={<NavIconButton label="Add an idea" onPress={() => setAdding(true)} icon={<Icon name="plus" size={24} color={color.text} />} />} />;
  const options = [{ key: 'mine', label: 'Mine' }, ...list.map(g => ({ key: g.id, label: g.name }))];
  return <NavScreen nav={nav} gap={space.md} edges={['top', 'left', 'right']}>
    {list.length <= 2
      ? <Segmented options={options} value={group?.id ?? 'mine'} onChange={key => setGroupId(key === 'mine' ? undefined : key)} />
      // Three or more groups would crush the control, so they stay as chips that wrap.
      : <View style={styles.switcher} accessibilityRole="radiogroup" accessibilityLabel="Whose list">
        <Chip label="Mine" selected={!group} onPress={() => setGroupId(undefined)} />
        {list.map(g => <Chip key={g.id} label={g.name} selected={group?.id === g.id} onPress={() => setGroupId(g.id)} />)}
      </View>}
    {groups.isError && !groups.data && <ErrorState message="Couldn’t load your groups." onRetry={async () => { await groups.refetch(); }} />}
    {waiting ? <Loading variant="skeleton" label="Loading the bucket list…" />
      : group ? <BucketIdeas key={group.id} userId={userId} scope={{ kind: 'group', groupId: group.id }} listName={group.name}
        adding={adding} onAddingChange={setAdding} />
        : <BucketIdeas key="mine" userId={userId} scope={{ kind: 'mine' }} listName="Mine"
          adding={adding} onAddingChange={setAdding} />}
  </NavScreen>;
}

const styles = StyleSheet.create({ switcher: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm } });
