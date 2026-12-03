// Figma: 4223:5309 2.4 Group Hub (file 2kbelG2zUMSgjLrSy0YLUF). Plans: the active round's steps and its next step,
// the open vote and upcoming plans. Ideas: saved ideas and the bucket list. Memories: past outings.
// 4192:3722 adds the repeating rows and their stop-repeating sheet under Upcoming (RepeatingPlans).
// The members line opens the lobby (code, roster, owner controls). The + opens the Create sheet for this group: 2.4 has
// no + in the header because it draws the tab bar, but the hub is a stack screen without the bar, and A3 asks that a
// + pressed inside a group uses that group. Not built from 2.4: RATE YOUR LAST PLAN (stars), since private feedback has
// three answers and the handoff rules out turning it into stars; the tab bar on this screen.
import Feather from '@expo/vector-icons/Feather';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, Screen, Tag } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { closesIn, formatWhen } from '../../lib/time';
import { BucketIdeas } from '../bucket/BucketIdeas';
import { BucketList } from '../bucket/BucketList';
import { PastOutings } from '../outings/PastOutings';
import { GroupHeader } from './GroupLobbyScreen';
import { NO_LONGER_IN_GROUP } from './GroupRosterScreen';
import { activeRoundKey, fetchActiveRound, roundCard, type RoundCard, type StepState } from './hub';
import { answersLine, fetchGroupExtras, groupExtrasKey, type UpcomingPlan } from './overview';
import { RepeatingPlans } from './RepeatingPlans';
import { SavedIdeas } from './SavedIdeas';
import { useGroupRoster } from './useGroupRoster';

type Props = {
  groupId: string;
  userId: string;
  /** Every destination is a route: round steps, /round/new, /pick, /plan, /album, /experience, the lobby and the Create sheet. */
  onOpen: (href: string) => void;
  onBack: () => void;
};

const TABS = ['Plans', 'Ideas', 'Memories'] as const;
type Tab = (typeof TABS)[number];
const STEP_WORDS: Record<StepState, string> = { done: 'done', current: 'now', todo: 'not yet' };

function LinkRow({ title, detail, onPress }: { title: string; detail: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`} onPress={onPress} style={styles.link}>
    <View style={styles.flex}>
      <Label style={type.bodyStrong}>{title}</Label>
      <Label style={styles.caption}>{detail}</Label>
    </View>
    <Feather name="chevron-right" size={size.tabIcon} color={color.textSecondary} />
  </Pressable>;
}

function PlanRow({ plan, divider, onPress }: { plan: UpcomingPlan; divider: boolean; onPress: () => void }) {
  const [imageFailed, setImageFailed] = useState(false);
  const detail = `${formatWhen(plan.startAt)} · ${answersLine(plan.going, plan.maybe)}`;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${plan.name}, ${detail}`} onPress={onPress}
    style={[styles.link, styles.planRow, divider && styles.divider]}>
    {plan.imageUrl && !imageFailed
      ? <Image source={{ uri: plan.imageUrl }} resizeMode="cover" style={styles.thumb} onError={() => setImageFailed(true)}
        accessibilityElementsHidden importantForAccessibility="no" />
      : <View style={[styles.thumb, styles.thumbFallback]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Feather name="image" size={size.mapIcon} color={color.orangeInk} />
      </View>}
    <View style={styles.flex}>
      <Label style={type.bodyStrong}>{plan.name}</Label>
      <Label style={styles.caption}>{detail}</Label>
    </View>
    <Feather name="chevron-right" size={size.tabIcon} color={color.textSecondary} />
  </Pressable>;
}

function RoundStepsCard({ card, onOpen }: { card: RoundCard; onOpen: (href: string) => void }) {
  return <Card>
    <View style={styles.row}>
      <Label accessibilityRole="header" style={[type.title2, styles.flex]}>{card.title}</Label>
      <Tag label="In progress" variant="outline" />
    </View>
    {card.steps.map((step, index) => <View key={step.label} style={styles.step} accessible
      accessibilityLabel={`Step ${index + 1}, ${step.label}, ${STEP_WORDS[step.state]}`}>
      <View style={[styles.stepMark, step.state === 'done' && styles.stepDone, step.state === 'current' && styles.stepCurrent]}>
        {step.state === 'done'
          ? <Feather name="check" size={size.mapIcon} color={color.onPrimary} />
          : <Label style={type.captionStrong}>{index + 1}</Label>}
      </View>
      <Label style={step.state === 'todo' ? styles.secondary : type.bodyStrong}>{step.label}</Label>
    </View>)}
    <Button label={card.action.label} onPress={() => onOpen(card.action.href)} />
  </Card>;
}

export function GroupHubScreen({ groupId, userId, onOpen, onBack }: Props) {
  const [tab, setTab] = useState<Tab>('Plans');
  const roster = useGroupRoster(groupId);
  const extras = useQuery({ queryKey: groupExtrasKey(groupId), queryFn: () => fetchGroupExtras(groupId), refetchInterval: 30_000 });
  const round = useQuery({ queryKey: activeRoundKey(userId, groupId), queryFn: () => fetchActiveRound(groupId, userId) });
  const retry = async () => { await Promise.all([roster.refetch(), extras.refetch(), round.refetch()]); };

  if (roster.isPending || extras.isPending || round.isPending) return <Screen><Loading label="Loading this group…" /></Screen>;
  if (!roster.data || !extras.data) {
    return <Screen><ErrorState title="Couldn’t load this group" message="Check your connection and try again." onRetry={retry} /></Screen>;
  }
  const { groupName, members } = roster.data;
  if (members.length === 0) return <Screen>
    <Empty title="You’re no longer in this group" description={NO_LONGER_IN_GROUP} />
    <Button label="Back to your groups" variant="secondary" onPress={onBack} />
  </Screen>;
  const { openPick, plans } = extras.data;

  return <Screen>
    <GroupHeader name={groupName || 'Group'} count={members.length} onBack={onBack}>
      <Pressable accessibilityRole="button" accessibilityLabel="Create, new plan or new group" style={styles.iconButton}
        onPress={() => onOpen(`/create?group=${groupId}`)}>
        <Feather name="plus" size={size.tabIcon} color={color.text} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Members and group code" style={styles.iconButton}
        onPress={() => onOpen(`/groups/${groupId}/lobby`)}>
        <Feather name="more-horizontal" size={size.tabIcon} color={color.text} />
      </Pressable>
    </GroupHeader>
    {(roster.isError || extras.isError) && <ErrorState message="Couldn’t refresh this group. Showing what we loaded last." onRetry={retry} />}

    <View style={styles.tabs} accessibilityRole="tablist">
      {TABS.map(name => <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: tab === name }}
        onPress={() => setTab(name)} style={[styles.tab, tab === name && styles.tabOn]}>
        <Label style={type.subhead}>{name}</Label>
      </Pressable>)}
    </View>

    {tab === 'Plans' && <>
      {round.data === undefined
        ? <ErrorState message="Couldn’t load what this group is planning." onRetry={async () => { await round.refetch(); }} />
        : round.data
        ? <RoundStepsCard card={roundCard(round.data.round, round.data.quizSubmitted)} onOpen={onOpen} />
        : <Card>
          <Label accessibilityRole="header" style={type.title2}>Nothing being planned</Label>
          <Label style={styles.secondary}>Start a plan and the group picks what to do and when.</Label>
          <Button label="Start a plan" onPress={() => onOpen(`/round/new?group=${groupId}`)} />
        </Card>}
      {openPick && <Card>
        <LinkRow title={openPick.title} detail={`Vote open · ${closesIn(openPick.deadline)}`} onPress={() => onOpen(`/pick/${openPick.id}`)} />
      </Card>}
      <Label style={[type.overline, styles.secondary]}>Upcoming</Label>
      <Card>
        {plans.length === 0
          ? <Label style={styles.secondary}>No upcoming plans you’re invited to.</Label>
          : plans.map((plan, index) => <PlanRow key={plan.id} plan={plan} divider={index > 0} onPress={() => onOpen(`/plan/${plan.id}`)} />)}
      </Card>
      <RepeatingPlans groupId={groupId} userId={userId} />
    </>}

    {tab === 'Ideas' && <>
      <Card>
        <Label accessibilityRole="header" style={type.title2}>Saved ideas</Label>
        <SavedIdeas groupId={groupId} userId={userId} onOpenExperience={id => onOpen(`/experience/${id}`)} />
      </Card>
      <BucketIdeas userId={userId} scope={{ kind: 'group', groupId }} listName="Group bucket list" />
      <BucketList groupId={groupId} userId={userId} />
    </>}

    {tab === 'Memories' && <PastOutings groupId={groupId} onOpenAlbum={planId => onOpen(`/album/${planId}`)} />}
  </Screen>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  secondary: { color: color.textSecondary },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: minTap },
  planRow: { paddingVertical: space.xs },
  thumb: { width: size.thumb, height: size.thumb, borderRadius: radius.sm },
  thumbFallback: { backgroundColor: color.orangeSoft, alignItems: 'center', justifyContent: 'center' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  iconButton: { minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', backgroundColor: color.muted, borderRadius: radius.md, padding: space.xs },
  tab: { flex: 1, minHeight: minTap, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  tabOn: { backgroundColor: color.bg },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  stepMark: { width: space.xl, height: space.xl, borderRadius: radius.pill, borderWidth: 1, borderColor: color.lineStrong,
    alignItems: 'center', justifyContent: 'center' },
  stepDone: { backgroundColor: color.primary, borderColor: color.primary },
  stepCurrent: { borderColor: color.primary, borderWidth: 2 },
});
