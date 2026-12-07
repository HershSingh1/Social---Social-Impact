// Figma: 4223:5309 2.4 Group Hub (file 2kbelG2zUMSgjLrSy0YLUF); Ideas 4192:3259, Memories 4192:3524, Rate your last plan
// 4223:5367. Plans: the active round's steps and its next step, the open vote and upcoming plans, each in its own card.
// 4192:3722 adds the repeating rows and their stop-repeating sheet (RepeatingPlans). The ⋯ opens the group menu
// (GroupMenu), and the title with "N members" opens the Lobby tab (2.3: code, members, invites); there is no + because the tab bar, which stays visible here, has the Create button.
// Ideas shows the saved ideas and the bucket list from bucket/**, which the 6.4 work restyles to 4192:3259.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, Screen, Segmented, Tag, Toast, useToast } from '../../ui';
import { color, minTap, radius, shadow, size, space, type } from '../../ui/theme';
import { closesIn, formatWhen } from '../../lib/time';
import { BucketIdeas } from '../bucket/BucketIdeas';
import { BucketList } from '../bucket/BucketList';
import { GroupFrame, NavIcon } from './GroupFrame';
import { GroupLobbyPanel } from './GroupLobbyScreen';
import { GroupMenu } from './GroupMenu';
import { MemoriesList } from './MemoriesList';
import { RateLastPlan } from './RateLastPlan';
import { NO_LONGER_IN_GROUP } from './GroupRosterScreen';
import { activeRoundKey, fetchActiveRound, roundCard, type RoundCard, type StepState } from './hub';
import { answersLine, fetchGroupExtras, groupExtrasKey, type UpcomingPlan } from './overview';
import { RepeatingPlans } from './RepeatingPlans';
import { SavedIdeas } from './SavedIdeas';
import { useGroupRoster } from './useGroupRoster';
import { Icon } from '@/ui/Icon';

type Props = {
  groupId: string;
  userId: string;
  /** Every destination is a route: round steps, /round/new, /pick, /plan, /album, /experience, the lobby and the Create sheet. */
  onOpen: (href: string) => void;
  onBack: () => void;
  /** Tab to open on; Plans when absent. */
  initialTab?: string;
};

const TABS = ['Plans', 'Ideas', 'Memories', 'Lobby'] as const;
type Tab = (typeof TABS)[number];
/** The route's `?tab=` value, so a link can open the hub on a tab (a new group opens on Lobby). */
const tabFromParam = (value?: string) => TABS.find(name => name.toLowerCase() === value?.toLowerCase());
const TAB_OPTIONS = TABS.map(name => ({ key: name, label: name }));
const STEP_WORDS: Record<StepState, string> = { done: 'done', current: 'now', todo: 'not yet' };

function LinkRow({ title, detail, onPress }: { title: string; detail: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`} onPress={onPress} style={styles.link}>
    <View style={styles.flex}>
      <Label style={type.bodyStrong}>{title}</Label>
      <Label style={styles.caption}>{detail}</Label>
    </View>
    <Icon name="chevron-right" size={18} color={color.textTertiary} />
  </Pressable>;
}

// Each upcoming plan is its own card: 12 pt padding, 56 pt photo, chevron 18 (4223:5309).
function PlanCard({ plan, onPress }: { plan: UpcomingPlan; onPress: () => void }) {
  const [imageFailed, setImageFailed] = useState(false);
  const detail = `${formatWhen(plan.startAt)} · ${answersLine(plan.going, plan.maybe)}`;
  return <Card variant="dense">
    <Pressable accessibilityRole="button" accessibilityLabel={`${plan.name}, ${detail}`} onPress={onPress} style={styles.link}>
      {plan.imageUrl && !imageFailed
        ? <Image source={{ uri: plan.imageUrl }} resizeMode="cover" style={styles.thumb} onError={() => setImageFailed(true)}
          accessibilityElementsHidden importantForAccessibility="no" />
        : <View style={[styles.thumb, styles.thumbFallback]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon name="image" size={size.mapIcon} color={color.orangeInk} />
        </View>}
      <View style={styles.flex}>
        <Label style={type.bodyStrong} numberOfLines={1}>{plan.name}</Label>
        <Label style={styles.caption}>{detail}</Label>
      </View>
      <Icon name="chevron-right" size={18} color={color.textTertiary} />
    </Pressable>
  </Card>;
}

// Step marks (4223:5309): done is filled with a check, the current step has a 2 pt ring, later steps a hairline ring.
function RoundStepsCard({ card, onOpen }: { card: RoundCard; onOpen: (href: string) => void }) {
  return <Card style={styles.roundCard}>
    <View style={styles.row}>
      <Label accessibilityRole="header" style={[type.title2, styles.flex]}>{card.title}</Label>
      <Tag label="In progress" variant="accent" />
    </View>
    {card.steps.map((step, index) => <View key={step.label} style={styles.step} accessible
      accessibilityLabel={`Step ${index + 1}, ${step.label}, ${STEP_WORDS[step.state]}`}>
      <View style={[styles.stepMark, step.state === 'done' && styles.stepDone, step.state === 'current' && styles.stepCurrent,
        step.state === 'todo' && styles.stepTodo]}>
        {step.state === 'done'
          ? <Icon name="check" size={14} color={color.onPrimary} />
          : <Label style={[type.captionStrong, step.state === 'todo' && styles.stepTodoNumber]}>{index + 1}</Label>}
      </View>
      <Label style={step.state === 'todo' ? styles.stepTodoLabel : type.bodyStrong}>{step.label}</Label>
    </View>)}
    <Button label={card.action.label} onPress={() => onOpen(card.action.href)} />
  </Card>;
}

export function GroupHubScreen({ groupId, userId, onOpen, onBack, initialTab }: Props) {
  const [tab, setTab] = useState<Tab>(tabFromParam(initialTab) ?? 'Plans');
  const [menu, setMenu] = useState(false);
  const toast = useToast();
  const roster = useGroupRoster(groupId);
  const extras = useQuery({ queryKey: groupExtrasKey(groupId), queryFn: () => fetchGroupExtras(groupId), refetchInterval: 30_000 });
  const round = useQuery({ queryKey: activeRoundKey(userId, groupId), queryFn: () => fetchActiveRound(groupId, userId), refetchInterval: 30_000 });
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
  const { openPick, plans, code } = extras.data;
  const isOwner = members.some(m => m.userId === userId && m.isOwner);

  return <><GroupFrame title={groupName || 'Group'} subtitle={members.length === 1 ? '1 member' : `${members.length} members`} gap={14}
    edges={['top']} onTitlePress={() => setTab('Lobby')} titleHint="Opens the Lobby tab with the members and group code"
    left={<NavIcon icon="chevron-left" label="Back" onPress={onBack} />}
    right={<NavIcon icon="ellipsis" label="Group menu" onPress={() => setMenu(true)} />}>
    {(roster.isError || extras.isError) && <ErrorState message="Couldn’t refresh this group. Showing what we loaded last." onRetry={retry} />}

    <Segmented options={TAB_OPTIONS} value={tab} onChange={setTab} />

    {tab === 'Plans' && <>
      {round.data === undefined
        ? <ErrorState message="Couldn’t load what this group is planning." onRetry={async () => { await round.refetch(); }} />
        : round.data
        ? <RoundStepsCard card={roundCard(round.data.round, round.data.quizSubmitted, round.data.availabilitySubmitted, round.data.round.organizer_id === userId)} onOpen={onOpen} />
        : <Card style={styles.roundCard}>
          <Label accessibilityRole="header" style={type.title2}>Nothing being planned</Label>
          <Label style={styles.secondary}>Start a plan and the group picks what to do and when.</Label>
          <Button label="Start a plan" onPress={() => onOpen(`/round/new?group=${groupId}`)} />
        </Card>}
      {openPick && openPick.id !== round.data?.round.pick_id && <Card variant="dense">
        <LinkRow title={openPick.title} detail={`Vote open · ${closesIn(openPick.deadline)}`} onPress={() => onOpen(`/pick/${openPick.id}`)} />
      </Card>}
      <View style={styles.section}>
        <Label accessibilityRole="header" style={styles.overline}>Upcoming</Label>
        {plans.length === 0
          ? <Card variant="dense"><Label style={styles.secondary}>No upcoming plans you’re invited to.</Label></Card>
          : plans.map(plan => <PlanCard key={plan.id} plan={plan} onPress={() => onOpen(`/plan/${plan.id}`)} />)}
        <RepeatingPlans groupId={groupId} userId={userId} />
      </View>
      <RateLastPlan groupId={groupId} userId={userId} />
    </>}

    {tab === 'Ideas' && <>
      <Card>
        <Label accessibilityRole="header" style={type.title2}>Saved ideas</Label>
        <SavedIdeas groupId={groupId} userId={userId} onOpenExperience={id => onOpen(`/experience/${id}`)} />
      </Card>
      <BucketIdeas userId={userId} scope={{ kind: 'group', groupId }} listName="Group bucket list" />
      <BucketList groupId={groupId} userId={userId} />
    </>}

    {tab === 'Lobby' && <GroupLobbyPanel groupId={groupId} userId={userId} groupName={groupName} members={members} code={code}
      isOwner={isOwner} onNotice={toast.show} />}

    {tab === 'Memories' && <MemoriesList groupId={groupId} onOpenAlbum={planId => onOpen(`/album/${planId}`)} />}

    <GroupMenu groupId={groupId} userId={userId} visible={menu} onClose={() => setMenu(false)} onLeft={onBack}
      onNotice={toast.show} />
  </GroupFrame>
  <View pointerEvents="box-none" style={styles.toastDock}>
    <Toast message={toast.message} icon={<Icon name="check" size={18} color={color.onPrimary} />} />
  </View></>;
}

const styles = StyleSheet.create({
  // Floats the toast above the tab bar, over the content, so it never moves the page.
  toastDock: { position: 'absolute', left: 0, right: 0, bottom: space.lg },
  caption: { ...type.caption, color: color.textSecondary },
  secondary: { color: color.textSecondary },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  section: { gap: space.sm },
  overline: { ...type.overline, color: color.textTertiary },
  roundCard: { padding: 16, gap: 14 },
  thumb: { width: size.thumb, height: size.thumb, borderRadius: radius.sm },
  thumbFallback: { backgroundColor: color.tileFill, borderWidth: 1, borderColor: color.tileBorder, alignItems: 'center', justifyContent: 'center' },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 24 },
  stepMark: { width: 24, height: 24, borderRadius: 12, backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center' },
  stepDone: { backgroundColor: color.primary },
  stepCurrent: { borderWidth: 2, borderColor: color.primary },
  stepTodo: { borderWidth: 1, borderColor: color.searchBorder, boxShadow: [...shadow.field] },
  stepTodoNumber: { color: color.textTertiary },
  stepTodoLabel: { ...type.callout, color: color.textSecondary },
});
