// Figma: 4223:5388 3.1 New Plan · 4171:1194 own idea · 4216:5053 own idea, find a time · 4171:1348 saved ideas ·
// 4193:2533 voting deadline · 4193:2721 repeat · 4193:2864 sending (file 2kbelG2zUMSgjLrSy0YLUF).
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Button, Card, ErrorState, Label, Loading, Overline, Screen, Segmented, Sheet, Tag, TextField } from '@/ui';
import { color, minTap, radius, shadow, size, space, type } from '@/ui/theme';
import { formatDateRange } from '@/lib/format';
import { activeRoundKey } from '../../groups/hub';
import { myGroupsKey } from '../../groups/overview';
import { TimeField } from '../../plans/TimeField';
import { detailLine, fetchIdeasPage, ideasKey, type IdeaCursor, type IdeaScope } from '../../bucket/ideas';
import { fetchActiveRoundId, RoundError, roundErrorMessage } from '../api';
import type { RepeatRule, StartRoundResult } from '../contract';
import { fetchNewPlanContext, newPlanKey } from './context';
import {
  DEADLINE_LABEL, DEFAULT_PLAN_TITLE, deadlineInstant, deadlineLabel, discardPlanDraft, loadPlanDraft, newPlanDraft, planAction, RANGE_LABEL, rangeDates, REPEAT_LABEL, savePlanDraft, validCustomDeadline,
  type DeadlinePreset, type NewPlanDraft, type NewPlanMode, type RangePreset,
} from './draft';
import { sendRound } from './send';
import { RoundFrame } from '../availability/RoundFrame';
import { Icon, type IconName } from '@/ui/Icon';

type Props = {
  userId: string; groupId: string; experienceId?: string;
  /** A bucket-list idea in words (no catalog activity): opens I already have an idea with the title filled in. */
  ideaTitle?: string;
  onClose: () => void; onStarted: (round: StartRoundResult) => void; onOpen: (href: string) => void;
};
type View3 = 'choose' | 'idea' | 'saved';
type Picker = 'range' | 'deadline' | 'custom' | 'repeat' | null;
const TIMING = [{ key: 'fixed', label: 'Pick a time' }, { key: 'find_time', label: 'Find a time' }] as const;

const MODES: { mode: NewPlanMode; icon: IconName; title: string; line: string }[] = [
  { mode: 'decide', icon: 'sparkles', title: 'Help us decide', line: 'Quick quiz + suggestions based on everyone’s interests and budget' },
  { mode: 'idea', icon: 'pencil', title: 'I already have an idea', line: 'Propose an activity and time' },
  { mode: 'saved', icon: 'bookmark', title: 'Pick from saved ideas', line: 'Choose from the group’s bucket list' },
];

export function NewPlanScreen({ userId, groupId, experienceId, ideaTitle, onClose, onStarted, onOpen }: Props) {
  const client = useQueryClient();
  const context = useQuery({ queryKey: newPlanKey(userId, groupId), queryFn: () => fetchNewPlanContext(groupId, userId) });
  const [draft, setDraft] = useState<NewPlanDraft | null>(null);
  const [view, setView] = useState<View3>('choose');
  const [picker, setPicker] = useState<Picker>(null);
  const [custom, setCustom] = useState<Date | null>(null);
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
  // On the first view, I already have an idea and Pick from saved ideas stay selected and Continue opens them (4331:7904, 4331:7964).
  const continuing = view === 'choose' && draft.mode !== 'decide';
  const cta = sending ? 'Sending' : continuing ? 'Continue' : draft.mode === 'decide' ? `Send quiz${members}` : draft.mode === 'idea' ? `Send${members}`
    : picked === 0 ? 'Choose an idea' : picked === 1 ? 'Propose' : `Start vote · ${picked} options`;

  async function send() {
    if (!draft) return;
    const action = planAction(draft, groupIdeas.map(i => i.experienceId));
    if (action.kind === 'invalid') { setError({ field: action.field, message: action.message }); return; }
    if (action.kind === 'send_plan') { onOpen(action.href); return; }
    if (draft.deadline === 'custom' && !validCustomDeadline(deadlineInstant('custom', now, draft.customDeadline), new Date())) {
      setError({ field: 'form', message: 'Pick a voting deadline between 2 minutes and 30 days from now.' });
      return;
    }
    setSending(true);
    try {
      const round = await sendRound(userId, draft, action, new Date(), setDraft);
      await discardPlanDraft(userId, groupId); // again, in case the autosave of the sending state landed after
      void client.invalidateQueries({ queryKey: myGroupsKey });
      void client.invalidateQueries({ queryKey: activeRoundKey(userId, groupId) });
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
    <Button label={cta} revised loading={sending} disabled={!continuing && draft.mode === 'saved' && picked === 0}
      onPress={continuing ? () => setView(draft.mode as 'idea' | 'saved') : send} />
  </View>;
  const frame = (title: string, back: boolean, body: ReactNode) => <RoundFrame title={title} subtitle={groupName} close={!back}
    onBack={back ? () => setView('choose') : onClose} footer={footer}>{body}</RoundFrame>;
  const deadlineRow = <Row icon="clock" title="Voting deadline" line={deadlineLabel(draft.deadline, now, draft.customDeadline)} onPress={() => setPicker('deadline')} />;
  const sheets = <>
    {picker === 'range' && <Choice title="Dates" value={draft.range} labels={RANGE_LABEL}
      onDone={range => { edit({ range: range as RangePreset }); setPicker(null); }} onClose={() => setPicker(null)} />}
    {picker === 'deadline' && <Choice title="Voting deadline" value={draft.deadline} labels={{ ...DEADLINE_LABEL, tonight: deadlineLabel('tonight', now) }}
      onDone={deadline => {
        if (deadline === 'custom') {
          setCustom(draft.customDeadline ? new Date(draft.customDeadline) : deadlineInstant('in_3_hours', now));
          setPicker('custom');
        } else {
          edit({ deadline: deadline as DeadlinePreset });
          setPicker(null);
        }
      }} onClose={() => setPicker(null)} />}
    {picker === 'custom' && custom && <Sheet title="Custom voting deadline" visible onClose={() => setPicker(null)}>
      <TimeField label="Deadline in Austin" value={custom.toISOString()} onChange={setCustom}
        error={validCustomDeadline(custom, now) ? undefined : 'Choose a time between 2 minutes and 30 days from now.'} />
      <Button label="Done" revised disabled={!validCustomDeadline(custom, now)} onPress={() => {
        edit({ deadline: 'custom', customDeadline: custom.toISOString() });
        setPicker(null);
      }} />
    </Sheet>}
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
    return frame('Pick from saved ideas', true, <>
      <Segmented options={[{ key: 'group', label: groupName }, { key: 'mine', label: 'Mine' }]} value={tab} onChange={setTab} />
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
              {checked && <Icon name="check" size={space.lg} color={color.onPrimary} />}
            </View> : <Icon name="pencil" size={space.lg} color={color.primary} />}
            <View style={{ flex: 1 }}>
              <Label style={type.bodyStrong}>{idea.name}</Label>
              {idea.detail && <Label style={styles.caption}>{idea.detail}</Label>}
            </View>
          </Pressable>;
        })}</Card>
        <Label>Pick a listing to propose or several to vote. A free-text idea opens a new proposal.</Label>
      </>}
      {bucket.hasNextPage && <Button label="Show more ideas" variant="text" onPress={async () => { await bucket.fetchNextPage(); }} />}
    </>);
  }

  if (view === 'idea') return frame('New plan', true, <>
    <Label accessibilityRole="header" style={type.title2}>What’s the idea?</Label>
    <TextField label="Activity" revised value={draft.title} maxLength={80} onChangeText={title => edit({ title })}
      error={error?.field === 'title' ? error.message : undefined} />
    <Overline>Details</Overline>
    <View style={styles.details}>
      <Segmented options={TIMING} value={draft.timing} onChange={timing => edit({ timing })} />
      {draft.timing === 'fixed'
        ? <Row icon="clock" title="Date and time" line="Set on the next screen" onPress={send} />
        : <><Row icon="clock" title="Date range" line={rangeLine} onPress={() => setPicker('range')} />{deadlineRow}</>}
      {error?.field === 'timing' && <Label accessibilityRole="alert">{error.message}</Label>}
    </View>
    <TextField label="Description" revised multiline value={draft.description} placeholder="Add a short note for the group"
      onChangeText={description => edit({ description })} style={styles.note} />
    {sheets}
  </>);

  return frame('New plan', false, <>
    <Label accessibilityRole="header" style={type.title1}>How do you want to plan?</Label>
    {MODES.map(m => <Pressable key={m.mode} accessibilityRole="radio" accessibilityLabel={m.title} accessibilityHint={m.line}
      accessibilityState={{ selected: draft.mode === m.mode }} style={[styles.mode, draft.mode === m.mode && styles.modeOn]}
      onPress={() => { edit({ mode: m.mode, experienceIds: m.mode === 'saved' ? [] : draft.experienceIds }); }}>
      <Tile icon={m.icon} large />
      <View style={styles.grow}><View style={styles.row}><Label style={type.bodyStrong}>{m.title}</Label>
        {m.mode === 'decide' && <Tag label="Recommended" variant="accent" />}</View><Label style={styles.caption}>{m.line}</Label></View>
      <View style={[styles.radio, draft.mode === m.mode && styles.radioOn]} />
    </Pressable>)}
    {draft.mode === 'decide' && <View style={styles.details}>
      <Overline>Details</Overline>
      <TextField label="Plan name" revised value={draft.title} maxLength={80} placeholder={DEFAULT_PLAN_TITLE} onChangeText={title => edit({ title })} />
      <Row icon="calendar" title="Find a time from calendars" line={rangeLine} onPress={() => setPicker('range')}
        trailing={<Switch accessibilityLabel="Find a time from calendars" value={draft.useCalendars !== false}
          onValueChange={useCalendars => edit({ useCalendars })} trackColor={{ true: color.primary, false: color.muted }} />} />
      {deadlineRow}
      <Row icon="repeat" title="Repeat" line={REPEAT_LABEL[draft.repeat ?? 'none']} onPress={() => setPicker('repeat')} />
      {error?.field === 'ideas' && <Label accessibilityRole="alert">{error.message}</Label>}
    </View>}
    {sheets}
  </>);
}

// The mode cards use the 40 pt tile with a 20 pt icon; rows in the Details card use 36 pt with 18 pt (4223:5388).
function Tile({ icon, large = false }: { icon: IconName; large?: boolean }) {
  return <View style={[styles.tile, large && styles.tileLarge]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Icon name={icon} size={large ? size.tabIcon - 2 : size.mapIcon} color={color.text} /></View>;
}

// A row opens a picker (chevron), or carries its own control (`trailing`) and then only the text opens the picker.
function Row({ icon, title, line, onPress, trailing }: {
  icon: IconName; title: string; line: string; onPress?: () => void; trailing?: ReactNode;
}) {
  const text = <><Tile icon={icon} /><View style={styles.grow}><Label style={type.bodyStrong}>{title}</Label>
    <Label style={styles.caption}>{line}</Label></View></>;
  if (trailing) return <View style={styles.rowItem}>
    {onPress
      ? <Pressable accessibilityRole="button" accessibilityLabel={`Dates: ${line}`} onPress={onPress} style={styles.rowText}>{text}</Pressable>
      : <View style={styles.rowText}>{text}</View>}
    {trailing}
  </View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}: ${line}`} onPress={onPress} style={styles.rowItem}>
    {text}<Icon name="chevron-right" size={size.mapIcon} color={color.textSecondary} />
  </Pressable>;
}

// Mounted only while open, so each opening starts from the saved value. Picker sheets have no Close (4193:2533);
// the scrim, a swipe and Done close them.
function Choice({ title, value, labels, onDone, onClose }: {
  title: string; value: string; labels: Record<string, string>; onDone: (value: string) => void; onClose: () => void;
}) {
  const [choice, setChoice] = useState(value);
  return <Sheet title={title} visible onClose={onClose} showClose={false}>
    {Object.entries(labels).map(([key, label]) => <Pressable key={key} accessibilityRole="radio" accessibilityLabel={label}
      accessibilityState={{ selected: choice === key }} onPress={() => setChoice(key)} style={styles.choiceRow}>
      <Label style={[type.subhead, styles.grow]}>{label}</Label><View style={[styles.radio, choice === key && styles.radioOn]} /></Pressable>)}
    <Button label="Done" revised onPress={() => onDone(choice)} />
  </Sheet>;
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  caption: { ...type.caption, color: color.textSecondary },
  grow: { flex: 1, gap: space.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  center: { textAlign: 'center' },
  // Mode card (4223:5388): px16 py14, card shadow and no border until selected, then a 1.5 primary border. The border is
  // always 1.5 wide (transparent when unselected) and the padding gives that width back, so selecting never moves anything.
  mode: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg - 1.5, paddingVertical: 14 - 1.5,
    backgroundColor: color.bg, borderRadius: radius.lg, borderWidth: 1.5, borderColor: 'transparent', boxShadow: shadow.card },
  modeOn: { borderColor: color.primary },
  // Details card: pt14 px14 pb6, gap 4.
  details: { paddingTop: 14, paddingHorizontal: 14, paddingBottom: space.xs + space.xxs, gap: space.xs, backgroundColor: color.bg,
    borderRadius: radius.lg, boxShadow: shadow.card },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: 9, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  tileLarge: { width: 40, height: 40, borderRadius: radius.sm },
  radio: { width: 22, height: 22, borderRadius: radius.pill, borderWidth: 1.5, borderColor: color.lineStrong },
  radioOn: { borderWidth: 7, borderColor: color.primary },
  rowItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: space.sm },
  choiceRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  rowText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, borderBottomWidth: 1, borderBottomColor: color.line },
  box: { width: space.xl, height: space.xl, borderRadius: radius.xs, borderWidth: 1.5, borderColor: color.lineStrong,
    alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  note: { minHeight: size.homePhoto - space.lg, textAlignVertical: 'top' },
});
