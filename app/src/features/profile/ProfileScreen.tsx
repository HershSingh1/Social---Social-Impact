// Figma: 6.3 My Profile 4223:6224 (interest chips use the selected style, as on 1.4) (file 2kbelG2zUMSgjLrSy0YLUF), with the edit-interests sheet 4209:5305 and the levels
// sheet 4199:4317. The Bucket list card shows the first two ideas on My list (6.4 Bucket List 4223:6286 has the rest).
import { useQuery } from '@tanstack/react-query';
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { avatarUrl } from '../../lib/avatar';
import { Avatar, Button, Card, Empty, ErrorState, Label, Loading, RefreshNotice, Screen } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { loadOwnProfile, ownProfileKey, type OwnProfile } from '../auth/api';
import { MIN_INTERESTS } from '../auth/onboarding';
import { type BucketIdea, fetchIdeasPage, ideasKey, planHref } from '../bucket/ideas';
import { fetchInterests, interestsKey } from '../quiz/quiz';
import { fetchProfileSummary, profileSummaryKey, type ProfileSummary } from './api';
import { EditInterestsSheet } from './EditInterestsSheet';
import { InterestChip } from './InterestChip';
import { chosenInterests, interestLabel } from './interests';
import { levelProgress, type LevelProgress } from './levels';
import { LevelsSheet } from './LevelsSheet';
import { Icon } from '@/ui/Icon';

const subtitle = (profile: OwnProfile) => [profile.username && `@${profile.username}`, profile.city].filter(Boolean).join(' · ');

export function ProfileScreen({ userId }: { userId: string }) {
  const [sheet, setSheet] = useState<'levels' | 'interests' | null>(null);
  const profile = useQuery({ queryKey: ownProfileKey, queryFn: loadOwnProfile });
  const summary = useQuery({ queryKey: profileSummaryKey(userId), queryFn: fetchProfileSummary });
  const interests = useQuery({ queryKey: interestsKey(userId), queryFn: fetchInterests });
  const ideas = useQuery({ queryKey: [...ideasKey(userId, { kind: 'mine' }), 'profile'], queryFn: () => fetchIdeasPage({ kind: 'mine' }, null) });
  const { refetch: refetchProfile } = profile;
  const { refetch: refetchSummary } = summary;
  const { refetch: refetchInterests } = interests;

  // Plans attended and interests change on other screens; look again whenever the tab comes back.
  useFocusEffect(useCallback(() => {
    void refetchProfile(); void refetchSummary(); void refetchInterests();
  }, [refetchProfile, refetchSummary, refetchInterests]));

  // A failed refresh keeps what is on screen and says so once; a section with nothing yet shows its own retry.
  const stale = [profile, summary, interests].filter(query => query.isError && query.data !== undefined);
  const retryAll = async () => { await Promise.all(stale.map(query => query.refetch())); };

  const chosen = interests.data ? chosenInterests(interests.data) : [];

  return <Screen tinted>
    {stale.length > 0 && <RefreshNotice onRetry={retryAll} />}
    {profile.data ? <Header profile={profile.data} />
      : profile.isError ? <ErrorState message="Couldn’t load your profile." onRetry={async () => { await refetchProfile(); }} />
        : <Loading label="Loading your profile…" />}

    {summary.data ? <>
      <StatsCard summary={summary.data} />
      <LevelCard progress={levelProgress(summary.data.level, summary.data.plansDone)} onPress={() => setSheet('levels')} />
    </> : summary.isError ? <ErrorState message="Couldn’t load your stats." onRetry={async () => { await refetchSummary(); }} />
      : <Loading label="Loading your stats…" />}

    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Label accessibilityRole="header" style={type.title2}>Interests</Label>
        {interests.data && <Pressable accessibilityRole="button" accessibilityLabel="Edit interests" onPress={() => setSheet('interests')} style={styles.edit}>
          <Label style={[type.subhead, { color: color.textSecondary }]}>Edit</Label>
        </Pressable>}
      </View>
      {interests.data ? chosen.length > 0
        ? <View style={styles.chips}>{chosen.map(id => <InterestChip key={id} label={interestLabel(id)} />)}</View>
        : <Empty icon="heart" title="No interests yet" description={`Pick at least ${MIN_INTERESTS} and Discover lists your matches first.`}
          action={{ label: 'Add interests', onPress: () => setSheet('interests') }} />
        : interests.isError ? <ErrorState message="Couldn’t load your interests." onRetry={async () => { await refetchInterests(); }} />
          : <Loading label="Loading your interests…" />}
    </View>

    {ideas.data && <BucketCard ideas={ideas.data.items.filter(idea => !idea.expired).slice(0, 2)} />}

    <LevelsSheet visible={sheet === 'levels'} level={summary.data?.level ?? 1} onClose={() => setSheet(null)} />
    {sheet === 'interests' && interests.data && <EditInterestsSheet userId={userId} old={interests.data} chosen={chosen} onClose={() => setSheet(null)} />}
  </Screen>;
}

function Header({ profile }: { profile: OwnProfile }) {
  return <View style={styles.header}>
    <Avatar name={profile.name} uri={avatarUrl(profile.avatarPath)} size="lg" />
    <View style={styles.headerText}>
      <Label accessibilityRole="header" style={type.title2}>{profile.name}</Label>
      {subtitle(profile) !== '' && <Label style={[type.callout, { color: color.textSecondary }]}>{subtitle(profile)}</Label>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings' as never)} style={styles.gear}>
      <Icon name="settings" size={size.tabIcon} color={color.text} />
    </Pressable>
  </View>;
}

function StatsCard({ summary }: { summary: ProfileSummary }) {
  const stats = [[summary.plansDone, 'Plans done'], [summary.placesVisited, 'Places visited'], [summary.groups, 'Groups']] as const;
  return <Card variant="default" style={styles.statsCard}>
    <View style={styles.stats}>
      {stats.map(([value, label]) => <View key={label} accessible accessibilityLabel={`${value} ${label.toLowerCase()}`} style={styles.stat}>
        <Label style={type.title2}>{String(value)}</Label>
        <Label style={styles.caption}>{label}</Label>
      </View>)}
    </View>
    {summary.plansDone === 0 && <Label style={[styles.caption, styles.centerText]}>Plans you went to show up here.</Label>}
  </Card>;
}

/** Bucket list card (4223:6224): two ideas from My list, Plan on the first one not done, See all opens 6.4. */
function BucketCard({ ideas }: { ideas: BucketIdea[] }) {
  const firstOpen = ideas.find(idea => !idea.doneAt);
  return <Card style={styles.bucketCard}>
    <View style={styles.sectionHeader}>
      <Label accessibilityRole="header" style={type.title2}>Bucket list</Label>
      <Pressable accessibilityRole="button" accessibilityLabel="See all of your bucket list" onPress={() => router.push('/bucket' as Href)} style={styles.edit}>
        <Label style={[type.subhead, { color: color.textSecondary }]}>See all</Label>
      </Pressable>
    </View>
    {ideas.length === 0 ? <Label style={styles.caption}>Save ideas you want to try. They show up here.</Label>
      : ideas.map(idea => <View key={idea.id} style={styles.ideaRow} accessible={false}>
        <View style={[styles.box, idea.doneAt !== null && styles.boxDone]} accessible accessibilityLabel={`${idea.title}. ${idea.doneAt ? 'Done' : 'To do'}`}>
          {idea.doneAt !== null && <Icon name="check" size={14} color={color.onPrimary} />}
        </View>
        <Label style={[type.subhead, styles.ideaTitle]} accessibilityElementsHidden importantForAccessibility="no">{idea.title}</Label>
        {idea === firstOpen && <Button label="Plan" size="small" variant="secondary" accessibilityLabel={`Plan ${idea.title}`}
          onPress={() => router.push(planHref(idea, null) as Href)} />}
      </View>)}
  </Card>;
}

function LevelCard({ progress, onPress }: { progress: LevelProgress; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${progress.title}. ${progress.hint}. Opens the list of levels`} onPress={onPress}>
    <Card variant="default" style={styles.levelCard}>
      <View style={styles.levelRow}>
        <View style={styles.tile}><Icon name="award" size={20} color={color.text} /></View>
        <View style={styles.headerText}>
          <Label style={type.headline}>{progress.title}</Label>
          <Label style={styles.caption}>{progress.hint}</Label>
        </View>
      </View>
      <View accessibilityRole="progressbar" accessibilityLabel="Progress to the next level"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(progress.fraction * 100) }} style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(progress.fraction * 100)}%` }]} />
      </View>
    </Card>
  </Pressable>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  headerText: { flex: 1, gap: space.xxs },
  gear: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  statsCard: { paddingVertical: 14 },
  levelCard: { gap: 10 },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { flex: 1, alignItems: 'center', gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
  centerText: { textAlign: 'center' },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tile: { width: size.buttonSmall + space.xs, height: size.buttonSmall + space.xs, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: color.muted, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill, backgroundColor: color.primary },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  edit: { minHeight: minTap, minWidth: minTap, alignItems: 'flex-end', justifyContent: 'center' },
  // Bucket list card (4223:6265): 14 / 14 / 6 / 14, rows 8 pt top and bottom.
  bucketCard: { paddingTop: 14, paddingHorizontal: 14, paddingBottom: 6, gap: 0 },
  ideaRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: space.sm },
  ideaTitle: { flex: 1 },
  box: { width: 22, height: 22, borderRadius: radius.xs, borderWidth: 1.5, borderColor: color.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxDone: { backgroundColor: color.primary, borderColor: color.primary },
  // Chips (4223:6258): 16 pt between rows, 10 pt between chips.
  chips: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg, columnGap: 10 },
});
