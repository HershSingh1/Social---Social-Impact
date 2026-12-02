// Figma: 4197:3581 · Event detail → Interested; 4263:7260 · limited visibility.
import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import { useState } from 'react';
import { Avatar, Button, Card, ErrorState, Label, Loading, Sheet } from '@/ui';
import { color, minTap, size, space, type } from '@/ui/theme';
import { supabase } from '@/lib/supabase';

type Roster = {
  total: number;
  mine: boolean;
  friends: { user_id: string; name: string }[];
};

export function InterestRoster({ experienceId, userId }: { experienceId: string; userId: string }) {
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const key = ['experience-interest', userId, experienceId] as const;
  const roster = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('experience_interest_roster', { experience_id: experienceId });
      if (error) throw error;
      const roster = data as Roster | null;
      if (!roster || !Number.isInteger(roster.total) || typeof roster.mine !== 'boolean' || !Array.isArray(roster.friends)) {
        throw new Error('invalid_interest_roster');
      }
      return roster;
    },
  });
  const data = roster.data;
  const retry = async () => { await roster.refetch(); };

  async function toggle() {
    if (!data) return;
    const { error } = await supabase.rpc('set_interest', { experience_id: experienceId, interested: !data.mine });
    if (error) throw error;
    await client.invalidateQueries({ queryKey: key });
  }

  return <Card>
    <Label accessibilityRole="header" style={type.headline}>Interested</Label>
    {roster.isPending && <Loading label="Loading interest…" />}
    {roster.isError && <ErrorState message="Couldn’t load interest." onRetry={retry} />}
    {data && <>
      <Pressable accessibilityRole="button" style={styles.summary} onPress={() => setOpen(true)}>
        <View style={styles.text}>
          <Label style={type.subhead}>{data.total} {data.total === 1 ? 'person' : 'people'} interested</Label>
          <Label style={styles.description}>{data.friends.length ? `${data.friends.length} from your groups` : 'See who can view names'}</Label>
        </View>
        <Feather name="chevron-right" size={size.mapIcon} color={color.textSecondary} />
      </Pressable>
      <Button label={data.mine ? 'Remove my interest' : 'I’m interested'} variant="secondary"
        errorMessage="Couldn’t update your interest. Try again." onPress={toggle} />
      <Sheet title={`Interested · ${data.total}`} visible={open} onClose={() => setOpen(false)}>
        <Label style={styles.description}>People who share a group with you can see your name here.</Label>
        {data.friends.map(friend => <View key={friend.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Avatar name={friend.name} />
          <Label>{friend.name}</Label>
        </View>)}
      </Sheet>
    </>}
  </Card>;
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', minHeight: minTap, gap: space.md },
  text: { flex: 1, gap: space.xxs },
  description: { ...type.callout, color: color.textSecondary },
});
