// Figma: 4169:369 the Interested row on 4.4 Event detail; 4197:3581 Event detail → Interested; 4263:7260 limited
// visibility. Friends (people who share an active group with the viewer) are named; everyone else is a count (D26).
import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import { useState } from 'react';
import { Avatar, AvatarStack, Button, Card, ErrorState, Label, Loading, Overline, Sheet } from '@/ui';
import { color, minTap, opacity, size, space, type } from '@/ui/theme';
import { supabase } from '@/lib/supabase';

type Roster = {
  total: number;
  mine: boolean;
  friends: { user_id: string; name: string }[];
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Maya and 23 others interested" when a friend is in; otherwise only the total. */
export function interestTitle({ total, mine, friends }: Roster): string {
  const first = friends[0]?.name.trim().split(/\s+/)[0];
  if (first) return total > 1 ? `${first} and ${count(total - 1, 'other', 'others')} interested` : `${first} is interested`;
  if (total === 0) return 'Nobody is interested yet';
  if (mine && total === 1) return 'You’re interested';
  return `${count(total, 'person', 'people')} interested`;
}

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

  if (roster.isPending) return <Card><Loading label="Loading interest…" /></Card>;
  if (!data) return <Card><ErrorState message="Couldn’t load interest." onRetry={retry} /></Card>;

  const others = data.total - (data.mine ? 1 : 0) - data.friends.length;
  const title = interestTitle(data);
  const detail = data.friends.length ? `${count(data.friends.length, 'friend', 'friends')} from your groups` : 'See who can view names';
  return <Card>
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`} onPress={() => setOpen(true)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {data.friends.length > 0 && <AvatarStack size="sm"
        people={data.friends.slice(0, 3).map(friend => ({ id: friend.user_id, name: friend.name }))} />}
      <View style={styles.text}>
        <Label style={type.subhead}>{title}</Label>
        <Label style={styles.detail}>{detail}</Label>
      </View>
      <Feather name="chevron-right" size={size.menuIcon} color={color.textSecondary} />
    </Pressable>
    <Sheet title={`Interested · ${data.total}`} visible={open} onClose={() => setOpen(false)}>
      {data.friends.length > 0 ? <>
        <Overline>{`Friends · ${data.friends.length}`}</Overline>
        {data.friends.map(friend => <View key={friend.user_id} style={styles.friend}>
          <Avatar name={friend.name} size="sm" />
          <Label>{friend.name}</Label>
        </View>)}
        {others > 0 && <Label style={styles.note}>{`And ${count(others, 'other', 'others')}`}</Label>}
      </> : <Label style={styles.note}>People who share a group with you can see your name here.</Label>}
      <Button label={data.mine ? 'Remove my interest' : 'I’m interested'} variant="secondary"
        errorMessage="Couldn’t update your interest. Try again." onPress={toggle} />
    </Sheet>
  </Card>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: minTap, gap: space.md },
  pressed: { opacity: opacity.pressed },
  text: { flex: 1, gap: space.xxs },
  detail: { ...type.caption, color: color.textSecondary },
  friend: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  note: { ...type.callout, color: color.textSecondary },
});
