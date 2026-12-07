// Figma: 4207:4571 3.6 Vote revised · 4209:4968 Vote submitted · 4209:5207 Vote tie-breaker · 4209:5113 Vote → Remind
//        4171:1489 Vote closed · Confirmed · 4171:1634 Vote closed · No votes · 4254:7176 No votes → Start a new vote?
//        4254:7202 No votes → Cancel plan? · 4254:7228 Vote → Plan cancelled
// One ballot: every activity the person would do plus one time. The checks are local until Submit; "Vote sent" shows
// only after submit_round_ballot returns an accepted ballot_version. After the close the same cards freeze.
import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  formatCardDateLine, formatCount, formatDate, formatDeadline, formatProgress, formatTime, formatTimeRange, joinMeta, META_SEPARATOR,
} from '@/lib/format';
import { Button, Card, Empty, ErrorState, Loading, NavIconButton, Overline, RefreshNotice, Sheet, Tag, Toast, useToast } from '@/ui';
import { color, minTap, opacity, radius, size, space, type } from '@/ui/theme';
import { RoundCommandError } from '../availability/api';
import { windowLabel } from '../availability/grid';
import { RoundFrame } from '../availability/RoundFrame';
import type { GetRoundVoteResult, Id } from '../contract';
import { placeText, usePosition } from '../place';
import {
  cancelRound, closeVote, remindPending, restartRound, submitBallot, useTally, useVoteRound, useVoters, voteErrorMessage, voteKeys,
  type Voter, type VoteRound,
} from './api';
import { plansHubQueryKey } from '../../plans/hub';
import { myGroupsKey } from '../../groups/overview';
import { roundKey } from '../api';
import { useClock } from '../useClock';
import { SuggestTimeSheet } from './SuggestTimeSheet';
import { VoteOptionCard } from './VoteOptionCard';
import { Icon } from '@/ui/Icon';

type Props = {
  viewerId: Id; roundId: Id; onBack: () => void; onOpenExperience: (id: Id) => void; onOpenPlan: (planId: Id) => void;
  /** Opens another round: the one a restart made. */
  onOpenRound: (roundId: Id) => void;
};
type Draft = { activities: Id[]; time: Id | null };
type Time = GetRoundVoteResult['times'][number];

const codeOf = (error: unknown) => (error instanceof RoundCommandError ? error.command.code : 'unknown');

/** When the plan would start with this activity: a fixed listing's session in the time, else the time itself. The time
 * is the one picked (or the winner) when the activity fits it, otherwise the first time it fits. */
export function activityWhen(experienceId: Id, times: Time[], preferred: Id | null, zone: string): string | null {
  const fits = times.filter(t => t.experience_ids.includes(experienceId));
  const time = fits.find(t => t.time_id === preferred) ?? fits[0] ?? times[0];
  if (!time) return null;
  const session = time.sessions?.find(s => s.experience_id === experienceId);
  if (session) return formatCardDateLine(session.start_at, { timeZone: zone });
  return `${formatDate(time.start_at, { timeZone: zone })}${META_SEPARATOR}${formatTimeRange(time.start_at, time.end_at, { timeZone: zone })}`;
}

/** "All 6 free", "4 of 6 free", or nothing when the time isn't whole hours of the grid. */
export function freeText(free: number | null | undefined, eligible: number): string | null {
  if (free == null || eligible === 0) return null;
  return free >= eligible ? `All ${eligible} free` : `${free} of ${eligible} free`;
}

export function VoteScreen(props: Props) {
  const { viewerId, roundId, onBack } = props;
  const round = useVoteRound(viewerId, roundId);
  const tally = useTally(viewerId, roundId);
  let body;
  if (round.data && tally.data) body = <VoteBody {...props} round={round.data} tally={tally.data}
    refreshFailed={tally.isRefetchError || round.isRefetchError}
    onRefresh={async () => { await Promise.all([round.refetch(), tally.refetch()]); }} />;
  else if (round.error || tally.error) body = <ErrorState title="Couldn’t load the vote" message="Check your connection and try again."
    onRetry={async () => { await Promise.all([round.refetch(), tally.refetch()]); }} />;
  else body = <Loading variant="skeleton" label="Loading the vote…" rows={2} />;
  if (round.data && tally.data) return body;
  return <RoundFrame title="Vote" subtitle={round.data?.title} onBack={onBack}>{body}</RoundFrame>;
}

function VoteBody({ viewerId, roundId, onBack, onOpenExperience, onOpenPlan, onOpenRound, round, tally, refreshFailed, onRefresh }: Props & {
  round: VoteRound; tally: GetRoundVoteResult; refreshFailed: boolean; onRefresh: () => Promise<void>;
}) {
  const client = useQueryClient();
  const position = usePosition();
  const people = useVoters(viewerId, roundId, tally);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { message: toast, show: setToast } = useToast();
  const [sheet, setSheet] = useState<'menu' | 'time' | 'tie' | 'close' | 'restart' | 'cancel' | null>(null);
  const expected = useRef<number | null>(null);
  const mutation = useRef({ key: '', id: '' });
  // One key per intent: a retry after a lost reply reuses it, so a reminder or a restart happens once.
  const remindKey = useRef('');
  const restartKey = useRef('');
  const now = useClock();

  const zone = round.time_zone;
  const ballot = round.ballot;
  const isOrganizer = round.organizer_id === viewerId;
  const picks: Draft = draft ?? (ballot ? { activities: ballot.activity_ids, time: ballot.time_id } : { activities: [], time: null });
  const result = tally.result;
  const closed = !!result || tally.stage !== 'voting';
  const pastDeadline = Date.parse(tally.vote_by) <= now;
  const editable = !closed && !pastDeadline;
  const sent = !!ballot && !draft;
  const totals = new Map(tally.activities.map(a => [a.experience_id, a]));
  const timeFits = (experienceIds: Id[]) => picks.activities.length === 0 || experienceIds.some(id => picks.activities.includes(id));
  const shownTimes = editable ? tally.times.filter(time => Date.parse(time.start_at) > now) : tally.times;
  const chosenTime = shownTimes.find(t => t.time_id === picks.time);
  const canSubmit = picks.activities.length > 0 && !!chosenTime && timeFits(chosenTime.experience_ids);
  const votersOf = (id: Id): Voter[] => (totals.get(id)?.voter_ids ?? [])
    .map(uid => people.data?.get(uid) ?? { id: uid, name: uid === viewerId ? 'You' : 'Member' });

  const edit = (next: Partial<Draft>) => { setNotice(null); setDraft({ ...picks, ...next }); };
  const toggleActivity = (id: Id) => edit({ activities: picks.activities.includes(id)
    ? picks.activities.filter(a => a !== id) : [...picks.activities, id] });

  /** Named refusals become a notice; anything else goes to the button's own error line. */
  function refused(error: unknown) {
    const code = codeOf(error);
    if (code === 'unknown') throw error;
    setNotice(voteErrorMessage(code));
    return code;
  }

  async function submit() {
    if (!picks.time || !chosenTime || Date.parse(chosenTime.start_at) <= Date.now()) return;
    const activityIds = [...picks.activities].sort();
    const key = JSON.stringify([activityIds, picks.time, expected.current ?? ballot?.ballot_version ?? 0]);
    // A retry of the same ballot after a lost reply reuses its mutation_id, so the server never applies it twice.
    if (mutation.current.key !== key) mutation.current = { key, id: randomUUID() };
    try {
      const accepted = await submitBallot(roundId, { activity_ids: activityIds, time_id: picks.time, mutation_id: mutation.current.id,
        expected_ballot_version: expected.current ?? ballot?.ballot_version ?? 0 });
      expected.current = accepted.ballot_version;
      client.setQueryData<VoteRound>(voteKeys.round(viewerId, roundId), old => old && { ...old,
        ballot: { activity_ids: activityIds, time_id: picks.time!, ballot_version: accepted.ballot_version } });
      setDraft(null);
      setToast('Vote sent');
      void client.invalidateQueries({ queryKey: voteKeys.tally(viewerId, roundId) });
      void client.invalidateQueries({ queryKey: myGroupsKey });
      void client.invalidateQueries({ queryKey: plansHubQueryKey });
    } catch (error) {
      if (refused(error) === 'stale_ballot' && error instanceof RoundCommandError) expected.current = error.command.current_version ?? null;
      await onRefresh();
    }
  }

  async function close() {
    try {
      const result = await closeVote(roundId);
      if (result) {
        client.setQueryData<GetRoundVoteResult>(voteKeys.tally(viewerId, roundId), old => old && {
          ...old, result, stage: result.outcome,
        });
      }
      void client.invalidateQueries({ queryKey: myGroupsKey });
      void client.invalidateQueries({ queryKey: plansHubQueryKey });
      void client.invalidateQueries({ queryKey: ['group-active-round', viewerId] });
      void client.invalidateQueries({ queryKey: ['group-extras'] });
      void client.invalidateQueries({ queryKey: roundKey(viewerId, roundId) });
      setSheet(null);
      if (result?.outcome === 'confirmed') onOpenPlan(result.plan_id);
      await onRefresh();
    } catch (error) {
      refused(error);
      setSheet(null);
    }
  }

  async function remind() {
    setNotice(null);
    try {
      remindKey.current ||= randomUUID();
      const { sent_count: n } = await remindPending(roundId, remindKey.current);
      remindKey.current = '';
      setToast(n > 0 ? `Reminder sent to ${formatCount(n, 'person', 'people')}` : 'Nobody needed a reminder right now');
    } catch (error) { refused(error); }
  }

  async function restart() {
    try {
      restartKey.current ||= randomUUID();
      const fresh = await restartRound(roundId, restartKey.current);
      setSheet(null);
      onOpenRound(fresh.round_id);
    } catch (error) {
      refused(error);
      setSheet(null);
      await onRefresh();
    }
  }

  async function cancel() {
    try { await cancelRound(roundId); } catch (error) { refused(error); }
    setSheet(null);
    await onRefresh();
  }

  const frame = (children: ReactNode, footer?: ReactNode) => <RoundFrame title="Vote" subtitle={round.title} onBack={onBack}
    footer={footer}>
    {notice && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
    {children}
  </RoundFrame>;

  if (tally.stage === 'cancelled') {
    return frame(<Empty icon="x" title="Plan cancelled" description="The organizer cancelled this plan, so nothing is happening." />);
  }

  if (result?.outcome === 'no_votes' || tally.stage === 'no_votes') {
    const description = 'The vote closed without any votes so nothing was confirmed.';
    if (tally.replaced_by) {
      const next = tally.replaced_by;
      return frame(<Empty icon="clock" title="No one voted" description={`${description} A new vote has started.`}
        action={{ label: 'Go to the new vote', onPress: () => onOpenRound(next) }} />);
    }
    return frame(<>
      <Empty icon="clock" title="No one voted" description={description} />
      <Sheet title="Start a new vote?" showClose={false} visible={sheet === 'restart'} onClose={() => setSheet(null)}>
        <Text style={styles.callout}>You’ll start from the same options and time, and can change them before the vote opens. The new vote runs as long as the last one.</Text>
        <Button label="Start new vote" revised errorMessage="Couldn’t start a new vote. Try again." onPress={restart} />
        <Button label="Not now" variant="secondary" revised onPress={() => setSheet(null)} />
      </Sheet>
      <Sheet title="Cancel this plan?" showClose={false} visible={sheet === 'cancel'} onClose={() => setSheet(null)}>
        <Text style={styles.callout}>{`${round.title} ends for everyone in the group. Nothing was booked, and you can start a new plan any time.`}</Text>
        <Button label="Cancel plan" revised errorMessage="Couldn’t cancel. Try again." onPress={cancel} />
        <Button label="Keep plan" variant="secondary" revised onPress={() => setSheet(null)} />
      </Sheet>
    </>, isOrganizer ? <View style={styles.footer}>
      <Button label="Start a new vote" revised onPress={() => { setNotice(null); setSheet('restart'); }} />
      <Button label="Cancel plan" variant="secondary" revised onPress={() => { setNotice(null); setSheet('cancel'); }} />
    </View> : undefined);
  }

  const winner = result?.outcome === 'confirmed' ? result.winner : null;
  const preferredTime = winner?.time_id ?? picks.time;
  let footer;
  if (result?.outcome === 'confirmed') footer = <Button label="See plan" revised onPress={() => onOpenPlan(result.plan_id)} />;
  else if (!editable) footer = <Button label="See result" revised errorMessage="Couldn’t close the vote. Try again." onPress={close} />;
  else if (sent) footer = <Button label="Change vote" variant="secondary" revised onPress={() => edit({})} />;
  else footer = <Button label="Submit vote" revised disabled={!canSubmit} errorMessage="Couldn’t send your vote. Try again." onPress={submit} />;
  const organizerOpen = editable && isOrganizer;
  const pendingReminders = tally.pending_reminders ?? tally.eligible - tally.voted - Number(!ballot);

  return <RoundFrame title="Vote" subtitle={round.title} onBack={onBack} gap={10}
    right={isOrganizer && !closed ? <NavIconButton label="Vote menu" onPress={() => setSheet('menu')}
      icon={<Icon name="ellipsis" size={24} color={color.text} />} /> : undefined} footer={<View>
    <Toast message={toast} icon={<Icon name="check" size={size.mapIcon} color={color.onPrimary} />} />
    {footer}
  </View>}>
    {refreshFailed && <RefreshNotice onRetry={onRefresh} />}
    <StatusCard closed={!editable} confirmed={!!winner} tally={tally} zone={zone} now={now}
      action={organizerOpen && pendingReminders > 0
        ? <Button label="Remind" size="small" variant="secondary" accessibilityLabel="Remind everyone who hasn’t voted"
          errorMessage="Couldn’t send. Try again." onPress={remind} /> : null} />
    {notice && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
    <Overline accessibilityRole="header">{editable ? 'Activity · pick all you’d do' : 'Activity'}</Overline>
    {round.activities.map(a => <VoteOptionCard key={a.experience_id} activity={a}
      when={activityWhen(a.experience_id, tally.times, preferredTime, zone)} place={placeText(a, position)}
      eligible={tally.eligible} approvals={totals.get(a.experience_id)?.approvals ?? 0} voters={votersOf(a.experience_id)}
      editable={editable} checked={picks.activities.includes(a.experience_id)}
      picked={winner?.experience_id === a.experience_id} onToggle={() => toggleActivity(a.experience_id)}
      onDetails={() => onOpenExperience(a.experience_id)} />)}
    <Overline accessibilityRole="header">Time</Overline>
    {editable && shownTimes.length === 0 && <Text style={styles.caption}>All offered times have passed.</Text>}
    {shownTimes.map(t => {
      const fits = timeFits(t.experience_ids);
      const label = windowLabel(t.start_at, t.end_at, zone);
      const votes = formatCount(t.votes, 'vote');
      const whole = freeText(t.free_count, tally.eligible);
      const free = t.partial_free_count
        ? `${t.free_count} of ${tally.eligible} free the whole time · ${t.partial_free_count} free for part`
        : whole;
      const selected = picks.time === t.time_id;
      const why = editable && !fits ? 'Doesn’t fit the activities you picked' : null;
      const share = tally.eligible > 0 ? Math.min(1, t.votes / tally.eligible) : 0;
      const card = <Card variant="dense" style={[styles.timeCard, selected && editable && styles.timeSelected]}>
        <View style={styles.timeRow}>
          {editable && <View style={[styles.box, selected && styles.boxOn]}>
            {selected && <Icon name="check" size={size.mapIcon - 2} color={color.onPrimary} />}</View>}
          <View style={styles.flex}>
            <Text style={type.bodyStrong}>{label}</Text>
            {free && <Text style={styles.caption}>{free}</Text>}
            {why && <Text style={styles.caption}>{why}</Text>}
          </View>
          <Text style={styles.votes}>{votes}</Text>
          {winner?.time_id === t.time_id && <Tag label="Picked" variant="dark" />}
        </View>
        <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.fill, { width: `${Math.round(share * 100)}%` }]} />
        </View>
      </Card>;
      const spoken = [label, free, votes, why, winner?.time_id === t.time_id && 'picked'].filter(Boolean).join(', ');
      return editable
        ? <Pressable key={t.time_id} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: !fits }}
          accessibilityLabel={spoken} disabled={!fits} onPress={() => edit({ time: t.time_id })}
          style={!fits && styles.dim}>{card}</Pressable>
        : <View key={t.time_id} accessible accessibilityLabel={spoken}>{card}</View>;
    })}
    {editable && <LinkRow icon="plus" label="Suggest another time" onPress={() => setSheet('time')} />}
    {sheet === 'time' && <SuggestTimeSheet viewerId={viewerId} roundId={roundId} zone={zone}
      duration={round.duration_min} offered={tally.times} onClose={() => setSheet(null)} onAdded={id => {
        edit({ time: id });
        setSheet(null);
        void onRefresh();
      }} />}
    <LinkRow icon="shuffle" label="Built-in tie-breaker" onPress={() => setSheet('tie')} />
    <Sheet title={sheet === 'menu' ? 'Vote options' : sheet === 'tie' ? 'How ties are broken' : 'Close the vote now?'}
      showClose={sheet === 'menu'} visible={sheet === 'menu' || sheet === 'tie' || sheet === 'close'} onClose={() => setSheet(null)}>
      {sheet === 'menu' ? <LinkRow icon="lock" label="Close vote" onPress={() => setSheet('close')} />
        : sheet === 'tie' ? <>
          <Text style={styles.callout}>Most votes wins. If it’s still tied, the earliest time wins, then the option added first.</Text>
          <Button label="Got it" revised onPress={() => setSheet(null)} />
        </> : <>
          <Text style={styles.callout}>{`${formatProgress(tally.voted, tally.eligible, 'voted')}. The top choice becomes the plan, and no one can change their vote after this.`}</Text>
          <Button label="Close vote now" revised errorMessage="Couldn’t close. Try again." onPress={close} />
          <Button label="Not now" variant="secondary" revised onPress={() => setSheet(null)} />
        </>}
    </Sheet>
  </RoundFrame>;
}

// "Close vote", "Built-in tie-breaker" and "Suggest another time" are their own cards: px16 py12, a bare 20 pt icon and
// Subhead text (4207:4571).
function LinkRow({ icon, label, onPress }: { icon: 'lock' | 'shuffle' | 'plus'; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
    <Card style={styles.linkRow}>
      <Icon name={icon} size={20} color={color.text} />
      <Text style={[type.subhead, styles.flex]}>{label}</Text>
    </Card>
  </Pressable>;
}

function StatusCard({ closed, confirmed, tally, zone, now, action }: {
  closed: boolean; confirmed: boolean; tally: GetRoundVoteResult; zone: string; now: number; action: ReactNode;
}) {
  const progress = formatProgress(tally.voted, tally.eligible, 'voted');
  const title = closed ? 'Vote closed' : formatDeadline(tally.vote_by, { timeZone: zone, now });
  const detail = closed
    ? joinMeta([confirmed ? 'Confirmed by group vote' : 'Waiting for the result', progress])
    : joinMeta([`${formatDate(tally.vote_by, { timeZone: zone })} at ${formatTime(tally.vote_by, { timeZone: zone, style: 'full' })}`, progress]);
  return <Card style={styles.status}>
    <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name={closed ? 'check' : 'clock'} size={size.mapIcon} color={color.text} />
    </View>
    <View style={styles.flex} accessible accessibilityLabel={`${title}. ${detail}`}>
      <Text style={type.bodyStrong}>{title}</Text>
      <Text style={styles.caption}>{detail}</Text>
    </View>
    {action}
  </Card>;
}

const BOX = 22;
const styles = StyleSheet.create({
  flex: { flex: 1, gap: space.xxs },
  footer: { gap: space.sm },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: 9, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  caption: { ...type.caption, color: color.textSecondary },
  callout: { ...type.callout, color: color.textSecondary },
  notice: { ...type.callout, color: color.orangeInk, backgroundColor: color.orangeSoft, padding: space.md, borderRadius: radius.md },
  // Time card: px16 py12 gap 10; the chosen one has a 1.5 primary border. The border is always there (transparent when
  // unchosen) and the padding gives its width back, so choosing never shifts the list.
  timeCard: { gap: 10, paddingHorizontal: space.lg - 1.5, paddingVertical: space.md - 1.5, borderWidth: 1.5, borderColor: 'transparent' },
  timeSelected: { borderColor: color.primary },
  votes: { ...type.captionStrong, color: color.textSecondary },
  track: { height: 6, borderRadius: 3, backgroundColor: color.muted, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: color.primary },
  dim: { opacity: opacity.disabled },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 40 },
  box: { width: BOX, height: BOX, borderRadius: radius.xs, borderWidth: 1.5, borderColor: color.lineStrong,
    alignItems: 'center', justifyContent: 'center', backgroundColor: color.bg },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
});
