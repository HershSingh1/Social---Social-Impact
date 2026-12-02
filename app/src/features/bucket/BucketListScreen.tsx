// Figma: 4223:6286 6.4 Bucket List, 4171:1955 Bucket list switcher (fidelity unverified: built from the node IDs and
// existing patterns). Mine (private) or one of the viewer's groups.
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, ErrorState, Label, Loading, Screen } from '../../ui';
import { space, type } from '../../ui/theme';
import { useMyGroups } from '../groups/useMyGroups';
import { BucketIdeas } from './BucketIdeas';

type Props = { userId: string; initialGroupId?: string };

export function BucketListScreen({ userId, initialGroupId }: Props) {
  const groups = useMyGroups(userId);
  const [groupId, setGroupId] = useState<string | undefined>(initialGroupId);
  const list = groups.data ?? [];
  // A group the viewer is no longer in falls back to Mine; the server refuses it either way.
  const group = list.find(g => g.id === groupId);
  const waiting = groupId !== undefined && groups.isPending;

  return <Screen>
    <Label accessibilityRole="header" style={type.title1}>Bucket list</Label>
    <View style={styles.switcher} accessibilityRole="radiogroup" accessibilityLabel="Whose list">
      <Chip label="Mine" selected={!group} onPress={() => setGroupId(undefined)} />
      {list.map(g => <Chip key={g.id} label={g.name} selected={group?.id === g.id} onPress={() => setGroupId(g.id)} />)}
    </View>
    {groups.isError && !groups.data && <ErrorState message="Couldn’t load your groups." onRetry={async () => { await groups.refetch(); }} />}
    {waiting ? <Loading variant="skeleton" label="Loading the bucket list…" />
      : group ? <BucketIdeas key={group.id} userId={userId} scope={{ kind: 'group', groupId: group.id }} listName={group.name} />
        : <BucketIdeas key="mine" userId={userId} scope={{ kind: 'mine' }} listName="Mine" />}
    <Button label="Seasonal ideas" variant="secondary" onPress={() => router.push('/seasonal' as never)} />
    <Button label="Back" variant="text" onPress={() => router.back()} />
  </Screen>;
}

const styles = StyleSheet.create({ switcher: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm } });
