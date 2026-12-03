// Figma: 4223:5388 3.1 New Plan · 4171:1194 own idea · 4216:5053 own idea, find a time · 4171:1348 saved ideas ·
// 4193:2533 voting deadline · 4193:2721 repeat · 4193:2864 sending (file 2kbelG2zUMSgjLrSy0YLUF).
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, ErrorState, Label, Loading, Overline, Screen, Sheet, Tag, TextField } from '@/ui';
import { color, minTap, radius, size, space, type } from '@/ui/theme';
import { formatDateRange } from '@/lib/format';
import { detailLine, fetchIdeasPage, ideasKey, type IdeaCursor, type IdeaScope } from '../../bucket/ideas';
import { fetchActiveRoundId, RoundError, roundErrorMessage } from '../api';
import type { RepeatRule, StartRoundResult } from '../contract';
import { fetchNewPlanContext, newPlanKey } from './context';
import {
  DEADLINE_LABEL, discardPlanDraft, loadPlanDraft, newPlanDraft, planAction, RANGE_LABEL, rangeDates, REPEAT_LABEL, savePlanDraft,
  type DeadlinePreset, type NewPlanDraft, type NewPlanMode, type RangePreset,
} from './draft';
import { sendRound } from './send';

type Props = {
  userId: string; groupId: string; experienceId?: string;
  /** A bucket-list idea in words (no catalog activity): opens I already have an idea with the title filled in. */
  ideaTitle?: string;
  onClose: () => void; onStarted: (round: StartRoundResult) => void; onOpen: (href: string) => void;
};
type View3 = 'choose' | 'idea' | 'saved';
type Picker = 'range' | 'deadline' | 'repeat' | null;
type Feathers = keyof typeof Feather.glyphMap;
/** Feather has no sparkles glyph; Help us decide uses Lucide's sparkles in Figma (4223:5388). */
type TileIcon = Feathers | 'sparkles';

const MODES: { mode: NewPlanMode; icon: TileIcon; title: string; line: string }[] = [
  { mode: 'decide', icon: 'sparkles', title: 'Help us decide', line: 'Quick quiz + suggestions based on everyone’s interests and budget' },
  { mode: 'idea', icon: 'edit-2', title: 'I already have an idea', line: 'Propose an activity and time' },
  { mode: 'saved', icon: 'bookmark', title: 'Pick from saved ideas', line: 'Choose from the group’s bucket list' },
];

export function NewPlanScreen({ userId, groupId, experienceId, ideaTitle, onClose, onStarted, onOpen }: Props) {
  const context = useQuery({ queryKey: newPlanKey(userId, groupId), queryFn: () => fetchNewPlanContext(groupId, userId) });
  const [draft, setDraft] = useState<NewPlanDraft | null>(null);
  const [view, setView] = useState<View3>('choose');
  const [picker, setPicker] = useState<Picker>(null);
  const [tab, setTab] = useState<'group' | 'mine'>('group');
  const [error, setError] = useState<{ field: string; message: string; activeRoundId?: string } | null>(null);
  const [sending, setSending] = useState(false);
  const scope: IdeaScope = tab === 'group' ? { kind: 'group', groupId } : { kind: 'mine' };
  const bucket = useInfiniteQuery({
    enabled: view === 'saved', queryKey: ideasKey(userId, scope), initialPageParam: null as IdeaCursor | null,
    queryFn: ({ pageParam }) => fetchIdeasPage(scope, pageParam), getNextPageParam: page => page.nextCursor,
  });

  useEffect(() => {
    void loadPlanDraft(userId, groupId).then(saved => {
      const base = saved ?? newPlanDraft(groupId, experienceId ? [experienceId] : []);
      // Plan this on a bucket-list idea: start from I already have an idea with its title.
      if (ideaTitle) { setDraft({ ...base, mode: 'idea', title: ideaTitle.slice(0, 80) }); setView('idea'); } else setDraft(base);
    });
  }, [userId, groupId, experienceId, ideaTitle]);
  useEffect(() => { if (draft) void savePlanDraft(userId, draft); }, [draft, userId]);

  if (!draft || context.isLoading) return <Screen><Loading label="Loading new plan…" /></Screen>;
  if (context.isError || !context.data) return <Screen><ErrorState message="Couldn’t load this group." onRetry={async () => { await context.refetch(); }} /></Screen>;
  const { groupName, memberCount, groupIdeas, myIdeas } = context.data;
  const edit = (change: Partial<NewPlanDraft>) => { setError(null); setDraft(d => d && { ...d, ...change }); };
  const now = new Date();
  const { start, end } = rangeDates(draft.range, now);
  const rangeLine = formatDateRange(`${start}T18:00:00Z`, `${end}T18:00:00Z`);
  // With nobody else in the group yet, the button says what it does without "to 0 members".
  const members = memberCount === 0 ? '' : ` to ${memberCount} ${memberCount === 1 ? 'member' : 'members'}`;
  const picked = draft.mode === 'saved' ? draft.experienceIds.length : 0;
  const cta = sending ? 'Sending' : draft.mode === 'decide' ? `Send quiz${members}` : draft.mode === 'idea' ? `Send${members}`
    : picked === 0 ? 'Choose an idea' : picked === 1 ? 'Propose' : `Start vote · ${picked} options`;

  async function send() {
    if (!draft) return;
    const action = planAction(draft, groupIdeas.map(i => i.experienceId));
    if (action.kind === 'invalid') { setError({ field: action.field, message: action.message }); return; }
    if (action.kind === 'send_plan') { onOpen(action.href); return; }
    setSending(true);
    try {
      const round = await sendRound(userId, draft, action, new Date(), setDraft);
      await discardPlanDraft(userId, groupId); // again, in case the autosave of the sending state landed after
      onStarted(round);
    }
    catch (e) {
      const activeRoundId = e instanceof RoundError && e.code === 'active_round_exists' ? await fetchActiveRoundId(groupId).catch(() => null) : null;
      setError({ field: 'form', message: roundErrorMessage(e), activeRoundId: activeRoundId ?? undefined });
    } finally { setSending(false); }
  }

  const footer = <View style={styles.gap}>
    {error?.field === 'form' && <Label accessibilityRole="alert" accessibilityLiveRegion="polite">{error.message}</Label>}
    {error?.activeRoundId && <Button label="Open it" variant="secondary" size="small" onPress={() => onOpen(`/round/${error.activeRoundId}`)} />}
    <Button label={cta} revised loading={sending} disabled={draft.mode === 'saved' && picked === 0} onPress={send} />
  </View>;
  const header = (title: string, back: boolean) => <View style={styles.header}>
    <Pressable accessibilityRole="button" accessibilityLabel={back ? 'Back' : 'Close'} onPress={back ? () => setView('choose') : onClose} style={styles.tap}>
      <Feather name={back && view === 'saved' ? 'chevron-left' : 'x'} size={size.tabIcon} color={color.text} />
    </Pressable>
    <View style={styles.headerText}><Label accessibilityRole="header" style={type.headline}>{title}</Label>
      <Label style={styles.caption}>{groupName}</Label></View>
    <View style={styles.tap} />
  </View>;
  const deadlineRow = <Row icon="clock" title="Voting deadline" line={DEADLINE_LABEL[draft.deadline]} onPress={() => setPicker('deadline')} />;
  const sheets = <>
    {picker === 'range' && <Choice title="Dates" value={draft.range} labels={RANGE_LABEL}
      onDone={range => { edit({ range: range as RangePreset }); setPicker(null); }} onClose={() => setPicker(null)} />}
    {picker === 'deadline' && <Choice title="Voting deadline" value={draft.deadline} labels={DEADLINE_LABEL}
      onDone={deadline => { edit({ deadline: deadline as DeadlinePreset }); setPicker(null); }} onClose={() => setPicker(null)} />}
    {picker === 'repeat' && <Choice title="Repeat" value={draft.repeat ?? 'none'} labels={REPEAT_LABEL}
      onDone={r => { edit({ repeat: r === 'none' ? null : r as RepeatRule }); setPicker(null); }} onClose={() => setPicker(null)} />}
  </>;

  if (view === 'saved') {
    const legacy = tab === 'group' ? groupIdeas : myIdeas;
    const current = (bucket.data?.pages.flatMap(page => page.items) ?? []).filter(idea => !idea.doneAt && !idea.expired);
    const linkedIds = new Set(current.flatMap(idea => idea.experienceId ? [idea.experienceId] : []));
    const ideas = [
      ...current.map(idea => ({ id: idea.id, experienceId: idea.experienceId, name: idea.title, detail: detailLine(idea) })),
      ...legacy.filter(idea => !linkedIds.has(idea.experienceId))
        .map(idea => ({ ...idea, id: idea.experienceId, detail: null })),
    ];
    function toggle(id: string) {
      if (!draft) return;
      edit({ experienceIds: draft.experienceIds.includes(id)
        ? draft.experienceIds.filter(x => x !== id) : [...draft.experienceIds, id] });
    }
    return <Screen tinted footer={footer}>
      {header('Pick from saved ideas', true)}
      <View style={styles.segment}>{(['group', 'mine'] as const).map(t => <Segment key={t} label={t === 'group' ? groupName : 'Mine'}
        selected={tab === t} onPress={() => setTab(t)} />)}</View>
      {bucket.isError && <ErrorState message="Couldn’t load the bucket list." onRetry={async () => {
        await (bucket.isFetchNextPageError ? bucket.fetchNextPage() : bucket.refetch());
      }} />}
      {bucket.isPending && <Loading label="Loading saved ideas…" />}
      {bucket.data && ideas.length === 0 && <>
        <Overline>No saved ideas yet</Overline>
        <Label>Save an idea to your bucket list, then come back here.</Label>
      </>}
      {ideas.length > 0 && <>
        <Overline>Bucket list</Overline>
        <Card>{ideas.map(idea => {
          const id = idea.experienceId;
          const checked = !!id && draft.experienceIds.includes(id);
          return <Pressable key={idea.id} accessibilityRole={id ? 'checkbox' : 'button'} accessibilityLabel={idea.name}
            accessibilityState={id ? { checked } : undefined}
            onPress={() => {
              if (id) toggle(id);
              else { edit({ mode: 'idea', title: idea.name.slice(0, 80), experienceIds: [] }); setView('idea'); }
            }} style={styles.check}>
            {id ? <View style={[styles.box, checked && styles.boxOn]}>
              {checked && <Feather name="check" size={space.lg} color={color.onPrimary} />}
            </View> : <Feather name="edit-2" size={space.lg} color={color.primary} />}
            <View style={{ flex: 1 }}>
              <Label style={type.bodyStrong}>{idea.name}</Label>
              {idea.detail && <Label style={styles.caption}>{idea.detail}</Label>}
            </View>
          </Pressable>;
        })}</Card>
        <Label>Pick a listing to propose or several to vote. A free-text idea opens a new proposal.</Label>
      </>}
      {bucket.hasNextPage && <Button label="Show more ideas" variant="text" onPress={async () => { await bucket.fetchNextPage(); }} />}
    </Screen>;
  }

  if (view === 'idea') return <Screen tinted footer={footer}>
    {header('New plan', true)}
    <Label accessibilityRole="header" style={type.title2}>What’s the idea?</Label>
    <TextField label="Activity" revised value={draft.title} maxLength={80} onChangeText={title => edit({ title })}
      error={error?.field === 'title' ? error.message : undefined} />
    <Overline>Details</Overline>
    <Card variant="default">
      <View style={styles.segment}>{(['fixed', 'find_time'] as const).map(t => <Segment key={t} label={t === 'fixed' ? 'Pick a time' : 'Find a time'}
        selected={draft.timing === t} onPress={() => edit({ timing: t })} />)}</View>
      {draft.timing === 'fixed'
        ? <Row icon="clock" title="Date and time" line="Set on the next screen" onPress={send} />
        : <><Row icon="clock" title="Date range" line={rangeLine} onPress={() => setPicker('range')} />{deadlineRow}</>}
      {error?.field === 'timing' && <Label accessibilityRole="alert">{error.message}</Label>}
    </Card>
    <TextField label="Description" revised multiline value={draft.description} placeholder="Add a short note for the group"
      onChangeText={description => edit({ description })} style={styles.note} />
    {sheets}
  </Screen>;

  return <Screen tinted footer={footer}>
    {header('New plan', false)}
    <Label accessibilityRole="header" style={type.title1}>How do you want to plan?</Label>
    {MODES.map(m => <Pressable key={m.mode} accessibilityRole="radio" accessibilityLabel={m.title} accessibilityHint={m.line}
      accessibilityState={{ selected: draft.mode === m.mode }} style={[styles.mode, draft.mode === m.mode && styles.modeOn]}
      onPress={() => { edit({ mode: m.mode, experienceIds: m.mode === 'saved' ? [] : draft.experienceIds }); if (m.mode !== 'decide') setView(m.mode); }}>
      <Tile icon={m.icon} />
      <View style={styles.grow}><View style={styles.row}><Label style={type.bodyStrong}>{m.title}</Label>
        {m.mode === 'decide' && <Tag label="Recommended" variant="accent" />}</View><Label style={styles.caption}>{m.line}</Label></View>
      <View style={[styles.radio, draft.mode === m.mode && styles.radioOn]} />
    </Pressable>)}
    {draft.mode === 'decide' && <Card variant="default">
      <Overline>Details</Overline>
      <TextField label="Plan name" revised value={draft.title} maxLength={80} placeholder="Saturday hangout" onChangeText={title => edit({ title })} />
      <Row icon="calendar" title="Find a time from calendars" line={rangeLine} onPress={() => setPicker('range')} />
      {deadlineRow}
      <Row icon="repeat" title="Repeat" line={REPEAT_LABEL[draft.repeat ?? 'none']} onPress={() => setPicker('repeat')} />
      {error?.field === 'ideas' && <Label accessibilityRole="alert">{error.message}</Label>}
    </Card>}
    {sheets}
  </Screen>;
}

function Tile({ icon }: { icon: TileIcon }) {
  return <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {icon === 'sparkles' ? <MaterialCommunityIcons name="star-four-points-outline" size={size.mapIcon} color={color.text} />
      : <Feather name={icon} size={size.mapIcon} color={color.text} />}</View>;
}

function Row({ icon, title, line, onPress }: { icon: Feathers; title: string; line: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}: ${line}`} onPress={onPress} style={styles.rowItem}>
    <Tile icon={icon} /><View style={styles.grow}><Label style={type.bodyStrong}>{title}</Label><Label style={styles.caption}>{line}</Label></View>
    <Feather name="chevron-right" size={size.mapIcon} color={color.textSecondary} />
  </Pressable>;
}

function Segment({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected }} onPress={onPress} style={[styles.segmentItem, selected && styles.segmentOn]}>
    <Label style={[type.subhead, styles.center]}>{label}</Label></Pressable>;
}

// Mounted only while open, so each opening starts from the saved value.
function Choice({ title, value, labels, onDone, onClose }: {
  title: string; value: string; labels: Record<string, string>; onDone: (value: string) => void; onClose: () => void;
}) {
  const [choice, setChoice] = useState(value);
  return <Sheet title={title} visible onClose={onClose}>
    {Object.entries(labels).map(([key, label]) => <Pressable key={key} accessibilityRole="radio" accessibilityLabel={label}
      accessibilityState={{ selected: choice === key }} onPress={() => setChoice(key)} style={styles.rowItem}>
      <Label style={styles.grow}>{label}</Label><View style={[styles.radio, choice === key && styles.radioOn]} /></Pressable>)}
    <Button label="Done" revised onPress={() => onDone(choice)} />
  </Sheet>;
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerText: { flex: 1, alignItems: 'center' },
  tap: { minWidth: minTap, minHeight: minTap, justifyContent: 'center' },
  caption: { ...type.caption, color: color.textSecondary },
  grow: { flex: 1, gap: space.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  center: { textAlign: 'center' },
  mode: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, backgroundColor: color.bg,
    borderRadius: radius.lg, borderWidth: 1, borderColor: color.line },
  modeOn: { borderColor: color.primary, borderWidth: 1.5 },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  radio: { width: space.xl, height: space.xl, borderRadius: radius.pill, borderWidth: 1.5, borderColor: color.lineStrong },
  radioOn: { borderWidth: 7, borderColor: color.primary },
  rowItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  segment: { flexDirection: 'row', backgroundColor: color.muted, borderRadius: radius.sm, padding: space.xs },
  segmentItem: { flex: 1, minHeight: minTap - space.sm, justifyContent: 'center', borderRadius: radius.sm - 2 },
  segmentOn: { backgroundColor: color.bg },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, borderBottomWidth: 1, borderBottomColor: color.line },
  box: { width: space.xl, height: space.xl, borderRadius: radius.xs, borderWidth: 1.5, borderColor: color.lineStrong,
    alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  note: { minHeight: size.homePhoto - space.lg, textAlignVertical: 'top' },
});
