// Bucket list on the group page, next to Saved ideas (P2-05, frames A and B). Counts only, never who.
// Rows follow the group hub Ideas card (4192:3259: 4192:3496 card, rows of title, caption and a small secondary button, dividers between).
import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, Overline } from '../../ui';
import { color, minTap, space, type } from '../../ui/theme';
import { useExperiences } from '../discovery/useExperiences';
import { draftHref } from '../plans/drafts';
import { bucketKey, fetchBucketList, wantLine } from './bucket';

export function BucketList({ groupId, userId }: { groupId: string; userId: string }) {
  const list = useQuery({ queryKey: bucketKey(groupId), queryFn: () => fetchBucketList(groupId, userId) });
  const catalog = useExperiences();
  const retry = async () => { await Promise.all([list.refetch(), catalog.refetch()]); };

  if (list.isPending || catalog.isPending) return <Card><Overline accessibilityRole="header" style={styles.overline}>Most wanted in Discover</Overline><Loading label="Loading the bucket list…" /></Card>;
  if (!list.data || !catalog.data) return <Card><Overline accessibilityRole="header" style={styles.overline}>Most wanted in Discover</Overline><ErrorState message="Couldn’t load the bucket list." onRetry={retry} /></Card>;

  const experiences = new Map(catalog.data.map(e => [e.id, e]));
  // A listing that was removed from the catalog can't be opened or planned, so it isn't listed.
  const shown = list.data.filter(item => experiences.has(item.experienceId));
  return <Card style={styles.card}>
    <Overline accessibilityRole="header" style={styles.overline}>Most wanted in Discover</Overline>
    {(list.isError || catalog.isError) && <ErrorState message="Couldn’t refresh the bucket list. Showing what we loaded last." onRetry={retry} />}
    {shown.length === 0
      ? <>
        <Empty title="Nothing on the bucket list yet" description="Open an activity and tap Want to do someday. The most wanted show up here." />
        <Button label="Find something to do" onPress={() => router.push('/discover' as Href)} />
      </>
      : shown.map((item, index) => {
        const experience = experiences.get(item.experienceId)!;
        return <View key={item.experienceId}>
          {index > 0 && <View style={styles.divider} />}
          <View style={styles.row}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${experience.name}. ${wantLine(item.wantCount)}. Open details`}
              onPress={() => router.push(`/experience/${item.experienceId}` as Href)} style={styles.link}>
              <Label style={type.subhead}>{experience.name}</Label>
              <Label style={styles.caption}>{`${experience.category} · ${wantLine(item.wantCount)}`}</Label>
            </Pressable>
            <Button label="Plan" size="small" variant="secondary" accessibilityLabel={`Start a plan for ${experience.name}`}
              onPress={() => router.push(draftHref({ groupId, experienceId: item.experienceId }) as Href)} />
          </View>
          <Button label="Start a pick" size="compact" variant="text" accessibilityLabel={`Start a pick with ${experience.name}`}
            onPress={() => router.push({ pathname: '/pick/new', params: { experienceId: item.experienceId, groupId } } as Href)} />
        </View>;
      })}
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: 0 },
  overline: { color: color.textSecondary, marginBottom: space.xs },
  divider: { height: 1, backgroundColor: color.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: 10 },
  link: { flex: 1, minHeight: minTap, justifyContent: 'center', gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
});
