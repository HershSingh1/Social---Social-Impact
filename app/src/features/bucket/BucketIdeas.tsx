// Figma: 4223:6286 6.4 Bucket List (Add item row, To do and Done cards, seasonal chips) and 4192:3259 Group hub → Ideas
// (Add pill, GROUP BUCKET LIST card). One list, two places: the Bucket list screen (`variant="list"`, Mine or a group) and
// the group hub Ideas tab (`variant="hub"`). Reads and writes are the same in both; only the layout differs.
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, Overline, RefreshNotice, Tag } from '../../ui';
import { Icon } from '@/ui/Icon';
import { color, inset, minTap, opacity, radius, space, type } from '../../ui/theme';
import { AddIdeaSheet } from './AddIdeaSheet';
import {
  detailLine, fetchIdeasPage, ideaErrorMessage, ideasKey, markIdeaDone, planHref, type BucketIdea, type IdeaCursor, type IdeaScope,
} from './ideas';
import { SeasonalChips } from './SeasonalChips';

type Props = {
  userId: string; scope: IdeaScope; listName: string;
  /** `list` is the Bucket list screen, `hub` the group hub Ideas tab. */
  variant?: 'list' | 'hub';
  /** The screen's "+" nav action opens the same sheet, so it can own the open state. */
  adding?: boolean; onAddingChange?: (adding: boolean) => void;
};

export function BucketIdeas({ userId, scope, listName, variant = 'list', adding: addingProp, onAddingChange }: Props) {
  const queryClient = useQueryClient();
  const [ownAdding, setOwnAdding] = useState(false);
  const adding = addingProp ?? ownAdding;
  const setAdding = onAddingChange ?? setOwnAdding;
  const [editing, setEditing] = useState<BucketIdea>();
  const key = ideasKey(userId, scope);
  const query = useInfiniteQuery({
    queryKey: key, initialPageParam: null as IdeaCursor | null,
    queryFn: ({ pageParam }) => fetchIdeasPage(scope, pageParam), getNextPageParam: page => page.nextCursor,
  });
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: key }); };
  const retry = async () => { await (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch()); };
  const items = query.data?.pages.flatMap(p => p.items) ?? [];
  const todo = items.filter(i => !i.doneAt);
  const done = items.filter(i => i.doneAt);
  const groupId = scope.kind === 'group' ? scope.groupId : null;
  const hub = variant === 'hub';
  const rowProps = { groupId, onChanged: refresh, onEdit: setEditing, hub };

  return <View style={styles.wrap}>
    {query.data && <AddRow label={hub ? `Add an idea for ${listName}` : 'Add something you want to do'}
      accessibilityLabel={`Add an idea to ${listName}`} hub={hub} onPress={() => setAdding(true)} />}
    {query.data && scope.kind === 'mine' && <Label style={styles.caption}>Only you can see this list.</Label>}
    {query.isPending ? <Loading variant="skeleton" label="Loading the bucket list…" />
      : !query.data ? <ErrorState message="Couldn’t load the bucket list." onRetry={retry} />
        : <>
          {query.isError && <RefreshNotice onRetry={retry} title="Couldn’t refresh the bucket list" />}
          {items.length === 0
            ? <>
              <Empty title="Nothing here yet" icon="bookmark" description={scope.kind === 'mine'
                ? 'Add things you want to try. Only you see them.' : 'Add things the group wants to do. Everyone in the group sees them.'}
              action={{ label: 'Add the first idea', onPress: () => setAdding(true) }} />
              {!hub && <SeasonalChips scope={scope} items={items} onAdded={refresh} />}
            </>
            : hub
              ? <View style={styles.section}>
                <Overline accessibilityRole="header" style={styles.overline}>Group bucket list</Overline>
                <Card variant="default" style={styles.hubCard}>
                  {[...todo, ...done].map((idea, index) => <IdeaRow key={idea.id} idea={idea} divider={index > 0} {...rowProps} />)}
                </Card>
              </View>
              : <>
                <Section title="To do" ideas={todo} {...rowProps} />
                <SeasonalChips scope={scope} items={items} onAdded={refresh} />
                <Section title="Done" ideas={done} {...rowProps} />
              </>}
          {query.hasNextPage && <Button label="Show more ideas" variant="text" size="compact" onPress={async () => { await query.fetchNextPage(); }} />}
        </>}
    {editing && <AddIdeaSheet key={editing.id} visible onClose={() => setEditing(undefined)} scope={scope}
      listName={listName} existing={editing} onAdded={refresh} />}
    <AddIdeaSheet visible={adding} onClose={() => setAdding(false)} scope={scope} listName={listName} onAdded={refresh} />
  </View>;
}

// "Add item" on 6.4 (4223:6302: 47 pt, white, 1 pt searchBorder, 10 pt corners, 12 pt side padding) and the hub's
// "Add an idea for <group>" pill card (4192:3486: white, 16 pt corners, 6 / 16 padding).
function AddRow({ label, accessibilityLabel, hub, onPress }: { label: string; accessibilityLabel: string; hub: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress}
    style={({ pressed }) => [hub ? styles.addHub : styles.addList, pressed && styles.pressed]}>
    <Icon name="plus" size={18} color={color.textSecondary} />
    <Label style={[hub ? type.subhead : type.body, { color: color.textSecondary }]}>{label}</Label>
  </Pressable>;
}

type RowProps = { groupId: string | null; onChanged: () => Promise<void>; onEdit: (idea: BucketIdea) => void; hub: boolean };

function Section({ title, ideas, ...row }: RowProps & { title: string; ideas: BucketIdea[] }) {
  if (ideas.length === 0) return null;
  // 4223:6305 / 4223:6331: white 16 pt card, 14 / 14 / 6 / 14 padding, overline inside.
  return <View style={styles.listCard}>
    <Overline accessibilityRole="header" style={styles.overline}>{`${title} · ${ideas.length}`}</Overline>
    {ideas.map(idea => <IdeaRow key={idea.id} idea={idea} divider={false} {...row} />)}
  </View>;
}

function IdeaRow({ idea, groupId, onChanged, onEdit, hub, divider }: RowProps & { idea: BucketIdea; divider: boolean }) {
  // The same key is resent while the idea is unchanged, so a retried tap never makes a second change.
  const doneKey = useRef<{ version: number; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const detail = detailLine(idea);
  const finished = idea.doneAt !== null;
  const spoken = [idea.title, detail, finished ? 'Done' : 'To do'].filter(Boolean).join('. ');

  async function markDone() {
    if (busy) return;
    if (doneKey.current?.version !== idea.version) doneKey.current = { version: idea.version, key: randomUUID() };
    setBusy(true); setFailed(null);
    try {
      await markIdeaDone(idea, doneKey.current.key);
    } catch (error) {
      setFailed(ideaErrorMessage(error));
    } finally {
      setBusy(false);
      await onChanged();  // a stale list refreshes even when the server refused
    }
  }

  return <View>
    {divider && <View style={styles.divider} />}
    <View style={styles.row}>
      {!hub && (finished
        ? <View style={[styles.checkbox, styles.checkboxOn]} accessible={false}><Icon name="check" size={16} color={color.onPrimary} /></View>
        : <Pressable accessibilityRole="checkbox" accessibilityLabel={`Mark ${idea.title} done`} accessibilityState={{ checked: false, busy, disabled: busy }}
          disabled={busy} onPress={() => { void markDone(); }} style={styles.checkHit}>
          <View style={styles.checkbox} />
        </Pressable>)}
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${idea.title}`} accessibilityHint={spoken}
        onPress={() => onEdit(idea)} style={styles.text}>
        <Label style={type.subhead}>{idea.title}</Label>
        {detail && <Label style={styles.caption}>{detail}</Label>}
      </Pressable>
      {finished
        ? <Tag label="Done" variant="dark" />
        : <Button label="Plan" size="small" variant="secondary" accessibilityLabel={`Plan ${idea.title}`}
          onPress={() => router.push(planHref(idea, groupId) as Href)} />}
    </View>
    {failed && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.caption}>{failed}</Label>}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  section: { gap: space.sm },
  caption: { ...type.caption, color: color.textSecondary },
  overline: { color: color.textSecondary },
  pressed: { opacity: opacity.pressed },
  addList: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 47, paddingHorizontal: space.md, backgroundColor: color.bg,
    borderWidth: 1, borderColor: color.searchBorder, borderRadius: radius.sm },
  addHub: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: space.md, paddingHorizontal: space.lg,
    backgroundColor: color.bg, borderRadius: radius.lg },
  listCard: { backgroundColor: color.bg, borderRadius: radius.lg, paddingTop: 14, paddingHorizontal: 14, paddingBottom: 6 },
  hubCard: { gap: 0, paddingVertical: space.xs, paddingHorizontal: inset.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: 10 },
  text: { flex: 1, gap: space.xxs, minHeight: minTap, justifyContent: 'center' },
  divider: { height: 1, backgroundColor: color.line },
  checkHit: { width: minTap, height: minTap, marginHorizontal: -11, alignItems: 'center', justifyContent: 'center' },
  // Checkbox (4223:6308): 22 pt, 6 pt corners, 1.5 pt lineStrong; On is filled with the primary color (4223:6334).
  checkbox: { width: 22, height: 22, borderRadius: radius.xs, borderWidth: 1.5, borderColor: color.lineStrong, backgroundColor: color.bg,
    alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: color.primary, borderColor: color.primary },
});
