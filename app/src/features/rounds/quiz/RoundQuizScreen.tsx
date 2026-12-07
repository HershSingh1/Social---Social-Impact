// Figma: 4223:5462 3.2 Activity Quiz · 4193:2987 Quiz done (file 2kbelG2zUMSgjLrSy0YLUF).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { Animated, Image, Pressable, StyleSheet, View } from 'react-native';
import { AvatarStack, Button, Empty, ErrorState, Label, Loading, Screen, Tag } from '@/ui';
import { useSlideIn } from '@/ui/motion';
import { color, radius, shadow, size, space, type } from '@/ui/theme';
import { formatDuration, formatMoney, joinMeta } from '@/lib/format';
import { myGroupsKey } from '../../groups/overview';
import { activeRoundKey } from '../../groups/hub';
import { RoundError, roundErrorMessage, roundKey } from '../api';
import { RoundFrame } from '../availability/RoundFrame';
import { fetchVoters } from '../vote/api';
import type { QuizValue } from '../contract';
import {
  allAnswered, completionText, fetchRoundQuiz, nextUnanswered, priceTag, putRoundQuiz, rebase, roundQuizKey, type QuizAnswers, type RoundQuiz,
} from './quiz';
import { Icon } from '@/ui/Icon';

type Props = { userId: string; roundId: string; onClose: () => void; onBack: (groupId: string) => void; onAvailability?: () => void };

const CHOICES: { value: QuizValue; label: string; icon: 'check' | 'circle-help' | 'x' }[] = [
  { value: 'yes', label: 'Yes', icon: 'check' }, { value: 'maybe', label: 'Maybe', icon: 'circle-help' }, { value: 'no', label: 'No', icon: 'x' },
];

export function RoundQuizScreen(props: Props) {
  const query = useQuery({ queryKey: roundQuizKey(props.userId, props.roundId), queryFn: () => fetchRoundQuiz(props.roundId, props.userId) });
  if (query.isPending) return <Screen tinted><Loading label="Loading the quiz…" /></Screen>;
  if (!query.data) return <Screen tinted><ErrorState message={roundErrorMessage(query.error)} onRetry={async () => { await query.refetch(); }} /></Screen>;
  if (query.data.activities.length === 0) return <Screen tinted><Empty title="Nothing to answer" description="This plan has no activities to rate." /></Screen>;
  return <QuizBody {...props} quiz={query.data} />;
}

function QuizBody({ userId, roundId, quiz, onClose, onBack, onAvailability }: Props & { quiz: RoundQuiz }) {
  const queryClient = useQueryClient();
  const { activities } = quiz;
  // What the server has acknowledged, plus answers made here that haven't reached it yet. Sends go one at a time.
  const sync = useRef({ version: quiz.answerVersion, answers: quiz.answers, unsent: {} as QuizAnswers, submitted: quiz.submitted, busy: false });
  const [answers, setAnswers] = useState(quiz.answers);
  // Resume at the next unanswered card; with every card answered but not finished, the last one.
  const [index, setIndex] = useState(() => { const next = nextUnanswered(activities, quiz.answers); return next >= 0 ? next : activities.length - 1; });
  const [progress, setProgress] = useState({ completed: quiz.completed, eligible: quiz.eligible });
  const [submitted, setSubmitted] = useState(quiz.submitted);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Each question slides in from the right; Reduce Motion skips it.
  const slide = useSlideIn(index);

  async function flush() {
    const s = sync.current;
    if (s.busy) return;
    s.busy = true; setSaving(true); setFailure(null);
    let staleRetries = 0;
    try {
      for (;;) {
        const batch = { ...s.unsent };
        const finish = allAnswered(activities, s.answers) && !s.submitted;
        if (Object.keys(batch).length === 0 && !finish) break;
        try {
          const result = await putRoundQuiz({ round_id: roundId, complete: finish,
            answers: Object.entries(batch).map(([experience_id, value]) => ({ experience_id, value })), expected_answer_version: s.version });
          s.version = result.answer_version;
          for (const [id, value] of Object.entries(batch)) if (s.unsent[id] === value) delete s.unsent[id];
          setProgress({ completed: result.completed, eligible: result.eligible });
          if (result.submitted) {
            s.submitted = true;
            setSubmitted(true);
            void queryClient.invalidateQueries({ queryKey: roundKey(userId, roundId) });
            void queryClient.invalidateQueries({ queryKey: activeRoundKey(userId, quiz.groupId) });
            void queryClient.invalidateQueries({ queryKey: myGroupsKey });
          }
          if (!result.submitted && Object.keys(s.unsent).length === 0) break;
        } catch (error) {
          // Another device answered first: take its version and answers, keep this phone's unsent ones, send again.
          if (!(error instanceof RoundError && error.code === 'stale_answer') || ++staleRetries > 2) throw error;
          const fresh = await queryClient.fetchQuery({ queryKey: roundQuizKey(userId, roundId), staleTime: 0,
            queryFn: () => fetchRoundQuiz(roundId, userId) });
          s.version = fresh.answerVersion; s.submitted = fresh.submitted;
          s.answers = rebase(fresh.answers, s.unsent); setAnswers(s.answers);
        }
      }
    } catch (error) { setFailure(roundErrorMessage(error)); }
    finally { s.busy = false; setSaving(false); }
  }

  function answer(value: QuizValue) {
    const s = sync.current;
    const id = activities[index].id;
    s.answers = { ...s.answers, [id]: value }; s.unsent[id] = value; setAnswers(s.answers);
    const next = nextUnanswered(activities, s.answers, index + 1);
    if (next >= 0) setIndex(next);
    void flush();
  }

  const frame = (subtitle: string, body: ReactNode, footer?: ReactNode) => <RoundFrame title="Activity quiz" subtitle={subtitle} close
    gap={space.md + 2} onBack={onClose} footer={footer}>{body}</RoundFrame>;
  const finishers = useQuery({ queryKey: ['round', userId, roundId, 'quiz-finished', quiz.finishedIds], enabled: quiz.finishedIds.length > 0,
    queryFn: () => fetchVoters(quiz.finishedIds), staleTime: 5 * 60_000 });
  // The stack is a nicety: without names it stays out rather than showing a row of "Member" initials.
  const people = quiz.finishedIds.filter(id => id !== userId).flatMap(id => finishers.data?.get(id) ?? []).slice(0, 4);
  const finished = progress.eligible > 1 && <View style={styles.finished}>
    {people.length > 0 && <AvatarStack people={people} size="xs" />}
    <Label style={styles.caption} accessibilityLiveRegion="polite">{completionText(Math.max(0, progress.completed - Number(submitted)), progress.eligible - 1)}</Label>
  </View>;

  if (submitted) return frame(quiz.title, <View style={styles.done}>
      <View style={styles.doneTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name="check" size={size.tabIcon} color={color.text} /></View>
      <Label accessibilityRole="header" style={type.title2}>Quiz done</Label>
      <Label style={[styles.secondary, styles.center]}>Add your availability to help your group find a time.</Label>
      {finished}
    </View>, <Button label={onAvailability ? "Add your availability" : `Back to ${quiz.groupName}`} revised
      onPress={onAvailability ?? (() => onBack(quiz.groupId))} />);

  const activity = activities[index];
  const meta = joinMeta([formatDuration(activity.durationMin),
    activity.free ? 'Free' : formatMoney({ min: activity.priceMin, max: activity.priceMax }, { unit: 'each' })]);
  const price = priceTag(activity);
  return frame(`Question ${index + 1} of ${activities.length}`, <>
    <View style={styles.track} accessible accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: activities.length, now: index + 1 }}>
      <View style={[styles.fill, { width: `${((index + 1) / activities.length) * 100}%` }]} /></View>
    <Animated.View style={[styles.question, slide]}>
    <View style={styles.card}>
      {activity.imageUrl && <Image source={{ uri: activity.imageUrl }} style={styles.photo} accessible={false} />}
      <View style={styles.cardText}>
        <View style={styles.tags}><Tag label={activity.category} variant="soft" />{price && <Tag label={price} variant="accent" />}</View>
        <Label style={type.title1}>{activity.name}</Label>
        {meta ? <Label style={styles.secondary}>{meta}</Label> : null}
      </View>
    </View>
    </Animated.View>
    <Animated.View style={[styles.question, slide]}>
    <Label style={[type.headline, styles.center]}>Would you do this with the group?</Label>
    <View style={styles.choices}>{CHOICES.map(c => {
      const on = answers[activity.id] === c.value;
      return <Pressable key={c.value} accessibilityRole="radio" accessibilityLabel={c.label} accessibilityState={{ selected: on }}
        onPress={() => answer(c.value)} style={styles.choice}>
        <View style={[styles.circle, on && styles.circleOn]}><Icon name={c.icon} size={26} color={on ? color.onPrimary : color.text} /></View>
        <Label style={[type.subhead, styles.choiceLabel]}>{c.label}</Label>
      </Pressable>;
    })}</View>
    </Animated.View>
    {finished}
    {saving && allAnswered(activities, answers) && <Loading label="Saving your answers…" />}
    {failure && <View style={styles.failure}>
      <Label accessibilityRole="alert" accessibilityLiveRegion="polite">{failure}</Label>
      <Button label="Try again" variant="secondary" size="small" revised onPress={flush} />
    </View>}
  </>);
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  secondary: { ...type.callout, color: color.textSecondary },
  center: { textAlign: 'center' },
  choiceLabel: { color: color.textSecondary },
  track: { height: space.xs, borderRadius: 2, backgroundColor: color.muted, overflow: 'hidden' },
  fill: { height: space.xs, backgroundColor: color.primary },
  question: { gap: space.md + 2 },
  // 3.2 (4223:5462): card radius 20, 250 pt photo, text px16 gap6, card shadow.
  card: { borderRadius: radius.xl, backgroundColor: color.bg, overflow: 'hidden', paddingBottom: space.lg, gap: space.md, boxShadow: shadow.card },
  photo: { width: '100%', height: 250, backgroundColor: color.muted },
  cardText: { paddingHorizontal: space.lg, gap: space.xs + space.xxs },
  tags: { flexDirection: 'row', gap: space.xs + space.xxs },
  choices: { flexDirection: 'row', justifyContent: 'center', gap: 28 },
  choice: { alignItems: 'center', gap: space.xs + space.xxs, width: 64 },
  circle: { width: 64, height: 64, borderRadius: radius.pill, backgroundColor: color.bg,
    alignItems: 'center', justifyContent: 'center', boxShadow: shadow.card },
  circleOn: { backgroundColor: color.primary },
  finished: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  failure: { gap: space.sm, alignItems: 'flex-start' },
  done: { alignItems: 'center', gap: space.sm, paddingTop: space.xxl },
  doneTile: { width: size.thumb, height: size.thumb, borderRadius: radius.md, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
});
