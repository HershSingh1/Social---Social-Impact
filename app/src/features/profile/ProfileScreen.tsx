// Figma: 6.3 My Profile 4223:6224 (file 2kbelG2zUMSgjLrSy0YLUF), with the edit-interests sheet 4209:5305 and the levels
// sheet 4199:4317. The Bucket list card in the frame belongs to U2 and is not built here.
import Feather from '@expo/vector-icons/Feather';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { avatarUrl } from '../../lib/avatar';
import { Avatar, Card, Empty, ErrorState, Label, Loading, RefreshNotice, Screen } from '../../ui';
import { color, inset, minTap, radius, size, space, type } from '../../ui/theme';
import { loadOwnProfile, ownProfileKey, type OwnProfile } from '../auth/api';
import { MIN_INTERESTS } from '../auth/onboarding';
import { fetchInterests, interestsKey } from '../quiz/quiz';
import { fetchProfileSummary, profileSummaryKey, type ProfileSummary } from './api';
import { EditInterestsSheet } from './EditInterestsSheet';
import { chosenInterests, interestLabel } from './interests';
import { levelProgress, type LevelProgress } from './levels';
import { LevelsSheet } from './LevelsSheet';

const subtitle = (profile: OwnProfile) => [profile.username && `@${profile.username}`, profile.city].filter(Boolean).join(' · ');

export function ProfileScreen({ userId }: { userId: string }) {
  const [sheet, setSheet] = useState<'levels' | 'interests' | null>(null);
  const profile = useQuery({ queryKey: ownProfileKey, queryFn: loadOwnProfile });
  const summary = useQuery({ queryKey: profileSummaryKey(userId), queryFn: fetchProfileSummary });
  const interests = useQuery({ queryKey: interestsKey(userId), queryFn: fetchInterests });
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
        ? <View style={styles.chips}>{chosen.map(id => <View key={id} style={styles.chip}><Label style={type.subhead}>{interestLabel(id)}</Label></View>)}</View>
        : <Empty icon="heart" title="No interests yet" description={`Pick at least ${MIN_INTERESTS} and Discover lists your matches first.`}
          action={{ label: 'Add interests', onPress: () => setSheet('interests') }} />
        : interests.isError ? <ErrorState message="Couldn’t load your interests." onRetry={async () => { await refetchInterests(); }} />
          : <Loading label="Loading your interests…" />}
    </View>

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
      <Feather name="settings" size={size.tabIcon} color={color.text} />
    </Pressable>
  </View>;
}

function StatsCard({ summary }: { summary: ProfileSummary }) {
  const stats = [[summary.plansDone, 'Plans done'], [summary.placesVisited, 'Places visited'], [summary.groups, 'Groups']] as const;
  return <Card variant="default">
    <View style={styles.stats}>
      {stats.map(([value, label]) => <View key={label} accessible accessibilityLabel={`${value} ${label.toLowerCase()}`} style={styles.stat}>
        <Label style={type.title2}>{String(value)}</Label>
        <Label style={styles.caption}>{label}</Label>
      </View>)}
    </View>
    {summary.plansDone === 0 && <Label style={[styles.caption, styles.centerText]}>Plans you went to show up here.</Label>}
  </Card>;
}

function LevelCard({ progress, onPress }: { progress: LevelProgress; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${progress.title}. ${progress.hint}. Opens the list of levels`} onPress={onPress}>
    <Card variant="default">
      <View style={styles.levelRow}>
        <View style={styles.tile}><Feather name="award" size={20} color={color.text} /></View>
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
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  headerText: { flex: 1, gap: space.xxs },
  gear: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { flex: 1, alignItems: 'center', gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
  centerText: { textAlign: 'center' },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tile: { width: size.buttonSmall + space.xs, height: size.buttonSmall + space.xs, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: color.muted, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill, backgroundColor: color.primary },
  section: { gap: space.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  edit: { minHeight: minTap, minWidth: minTap, alignItems: 'flex-end', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: size.chip, paddingHorizontal: inset.chip, paddingVertical: space.xs, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center',
    backgroundColor: color.orangeSoft, borderWidth: 1.5, borderColor: color.orange },
});
