// Figma: 4207:4571 3.6 Vote revised · 4209:4968 Vote submitted · 4209:5207 Vote tie-breaker
//        4171:1489 Vote closed · Confirmed · 4171:1634 Vote closed · No votes
// One ballot: every activity the person would do plus one time. The checks are local until Submit; "Vote sent" shows
// only after submit_round_ballot returns an accepted ballot_version. After the close the same cards freeze.
import Feather from '@expo/vector-icons/Feather';
import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatCardDateLine, formatCount, formatDate, formatDeadline, formatProgress, formatTime, joinMeta } from '@/lib/format';
import { Button, Card, Empty, ErrorState, Loading, Overline, RefreshNotice, Sheet, Tag } from '@/ui';
import { color, minTap, opacity, radius, size, space, type } from '@/ui/theme';
import { RoundCommandError } from '../availability/api';
import { windowLabel } from '../availability/grid';
import { RoundFrame } from '../availability/RoundFrame';
import type { GetRoundVoteResult, Id } from '../contract';
import { closeVote, submitBallot, useTally, useVoteRound, voteErrorMessage, voteKeys, type VoteRound } from './api';
import { VoteOptionCard } from './VoteOptionCard';

type Props = {
  viewerId: Id; roundId: Id; onBack: () => void; onOpenExperience: (id: Id) => void; onOpenPlan: (planId: Id) => void;
  /** 3.6 alternative time; left out until the proposal sheet exists. */
  timeExtra?: (select: (timeId: Id) => void) => ReactNode;
};
type Draft = { activities: Id[]; time: Id | null };

const codeOf = (error: unknown) => (error instanceof RoundCommandError ? error.command.code : 'unknown');
const TOAST_MS = 3000;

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

function VoteBody({ viewerId, roundId, onBack, onOpenExperience, onOpenPlan, timeExtra, round, tally, refreshFailed, onRefresh }: Props & {
  round: VoteRound; tally: GetRoundVoteResult; refreshFailed: boolean; onRefresh: () => Promise<void>;
}) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [toast, setToast] = useState(false);
  const [tieOpen, setTieOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const expected = useRef<number | null>(null);
  const mutation = useRef({ key: '', id: '' });
  // The countdown and the deadline check move on their own, without waiting for a refetch.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(false), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const zone = round.time_zone;
  const ballot = round.ballot;
  const picks: Draft = draft ?? (ballot ? { activities: ballot.activity_ids, time: ballot.time_id } : { activities: [], time: null });
  const result = tally.result;
  const closed = !!result || tally.stage !== 'voting';
  const pastDeadline = Date.parse(tally.vote_by) <= now;
  const editable = !closed && !pastDeadline;
  const sent = !!ballot && !draft;
  const firstTime = tally.times[0];
  const when = firstTime ? formatCardDateLine(firstTime.start_at, { timeZone: zone }) : null;
  const approvals = new Map(tally.activities.map(a => [a.experience_id, a.approvals]));
  const timeFits = (experienceIds: Id[]) => picks.activities.length === 0 || experienceIds.some(id => picks.activities.includes(id));
  const chosenTime = tally.times.find(t => t.time_id === picks.time);
  const canSubmit = picks.activities.length > 0 && !!chosenTime && timeFits(chosenTime.experience_ids);

  const edit = (next: Partial<Draft>) => { setNotice(null); setDraft({ ...picks, ...next }); };
  const toggleActivity = (id: Id) => edit({ activities: picks.activities.includes(id)
    ? picks.activities.filter(a => a !== id) : [...picks.activities, id] });

  async function submit() {
    if (!picks.time) return;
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
      setToast(true);
      void client.invalidateQueries({ queryKey: voteKeys.tally(viewerId, roundId) });
    } catch (error) {
      const code = codeOf(error);
      if (code === 'unknown') throw error;
      if (code === 'stale_ballot' && error instanceof RoundCommandError) expected.current = error.command.current_version ?? null;
      setNotice(voteErrorMessage(code));
      await onRefresh();
    }
  }

  async function close() {
    try { await closeVote(roundId); }
    catch (error) { const code = codeOf(error); if (code === 'unknown') throw error; setNotice(voteErrorMessage(code)); }
    await onRefresh();
  }

  if (result?.outcome === 'no_votes' || tally.stage === 'no_votes') {
    return <RoundFrame title="Vote" subtitle={round.title} onBack={onBack}>
      <Empty icon="clock" title="No one voted" description="The vote closed without any votes so nothing was confirmed." />
    </RoundFrame>;
  }

  const winner = result?.outcome === 'confirmed' ? result.winner : null;
  let footer;
  if (result?.outcome === 'confirmed') footer = <Button label="See plan" revised onPress={() => onOpenPlan(result.plan_id)} />;
  else if (!editable) footer = <Button label="See result" revised errorMessage="Couldn’t close the vote. Try again." onPress={close} />;
  else if (sent) footer = <Button label="Change vote" variant="secondary" revised onPress={() => edit({})} />;
  else footer = <Button label="Submit vote" revised disabled={!canSubmit} errorMessage="Couldn’t send your vote. Try again." onPress={submit} />;

  return <RoundFrame title="Vote" subtitle={round.title} onBack={onBack} footer={<View>
    {toast && <View style={styles.toast} accessible accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Feather name="check" size={size.mapIcon} color={color.onPrimary} />
      <Text style={[type.subhead, styles.toastText]}>Vote sent</Text>
    </View>}
    {footer}
  </View>}>
    {refreshFailed && <RefreshNotice onRetry={onRefresh} />}
    <StatusCard closed={!editable} confirmed={!!winner} tally={tally} zone={zone} now={now}
      action={editable && round.organizer_id === viewerId
        ? <Button label="Close vote" size="compact" variant="secondary" onPress={() => setCloseOpen(true)} /> : null} />
    {notice && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
    <Overline accessibilityRole="header">{editable ? 'Activity · pick all you’d do' : 'Activity'}</Overline>
    {round.activities.map(a => <VoteOptionCard key={a.experience_id} activity={a} when={when} eligible={tally.eligible}
      approvals={approvals.get(a.experience_id) ?? 0} editable={editable} checked={picks.activities.includes(a.experience_id)}
      picked={winner?.experience_id === a.experience_id} onToggle={() => toggleActivity(a.experience_id)}
      onDetails={() => onOpenExperience(a.experience_id)} />)}
    <Overline accessibilityRole="header">Time</Overline>
    <Card variant="dense" style={styles.times}>
      {tally.times.map(t => {
        const fits = timeFits(t.experience_ids);
        const label = windowLabel(t.start_at, t.end_at, zone);
        const votes = formatCount(t.votes, 'vote');
        const selected = picks.time === t.time_id;
        const row = <View style={styles.timeRow}>
          {editable && <View style={[styles.box, selected && styles.boxOn]}>
            {selected && <Feather name="check" size={size.mapIcon} color={color.onPrimary} />}</View>}
          <View style={styles.flex}>
            <Text style={type.bodyStrong}>{label}</Text>
            {editable && !fits && <Text style={styles.caption}>Doesn’t fit the activities you picked</Text>}
          </View>
          <Text style={styles.caption}>{votes}</Text>
          {winner?.time_id === t.time_id && <Tag label="Picked" variant="dark" />}
        </View>;
        return editable
          ? <Pressable key={t.time_id} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: !fits }}
            accessibilityLabel={`${label}, ${votes}${fits ? '' : ', doesn’t fit the activities you picked'}`} disabled={!fits}
            onPress={() => edit({ time: t.time_id })} style={[styles.hit, !fits && styles.dim]}>{row}</Pressable>
          : <View key={t.time_id} accessible accessibilityLabel={`${label}, ${votes}${winner?.time_id === t.time_id ? ', picked' : ''}`}>{row}</View>;
      })}
    </Card>
    {editable && timeExtra?.(id => edit({ time: id }))}
    <Pressable accessibilityRole="button" accessibilityLabel="Built-in tie-breaker" onPress={() => setTieOpen(true)}>
      <Card variant="dense" style={styles.linkRow}>
        <Feather name="shuffle" size={size.mapIcon} color={color.text} />
        <Text style={[type.subhead, styles.flex]}>Built-in tie-breaker</Text>
      </Card>
    </Pressable>
    <Sheet title="How ties are broken" visible={tieOpen} onClose={() => setTieOpen(false)}>
      <Text style={styles.callout}>Most votes wins. If it’s still tied, the earliest time wins, then the option added first.</Text>
      <Button label="Got it" revised onPress={() => setTieOpen(false)} />
    </Sheet>
    <Sheet title="Close the vote now?" visible={closeOpen} onClose={() => setCloseOpen(false)}>
      <Text style={styles.callout}>{`${formatProgress(tally.voted, tally.eligible, 'voted')}. The top choice becomes the plan, and no one can change their vote after this.`}</Text>
      <Button label="Close vote now" revised errorMessage="Couldn’t close. Try again."
        onPress={async () => { await close(); setCloseOpen(false); }} />
    </Sheet>
  </RoundFrame>;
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
      <Feather name={closed ? 'check' : 'clock'} size={size.mapIcon} color={color.text} />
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
  status: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.orange,
    backgroundColor: color.orangeSoft, alignItems: 'center', justifyContent: 'center' },
  caption: { ...type.caption, color: color.textSecondary },
  callout: { ...type.callout, color: color.textSecondary },
  notice: { ...type.callout, color: color.orangeInk, backgroundColor: color.orangeSoft, padding: space.md, borderRadius: radius.md },
  times: { gap: space.xs },
  hit: { minHeight: minTap, justifyContent: 'center' },
  dim: { opacity: opacity.disabled },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  box: { width: BOX, height: BOX, borderRadius: radius.xs, borderWidth: 1.5, borderColor: color.lineStrong,
    alignItems: 'center', justifyContent: 'center', backgroundColor: color.bg },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  toast: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg,
    paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: color.primary, marginBottom: space.sm },
  toastText: { color: color.onPrimary },
});
