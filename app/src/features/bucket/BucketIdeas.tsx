// Figma: 4223:6286 6.4 Bucket List and 4192:3259 Group hub Ideas (fidelity unverified: built from the node IDs and
// existing patterns). One list, two places: the Bucket list screen (Mine or a group) and the group hub Ideas tab.
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, RefreshNotice, Tag } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { AddIdeaSheet } from './AddIdeaSheet';
import {
  detailLine, fetchIdeasPage, ideaErrorMessage, ideasKey, markIdeaDone, planHref, type BucketIdea, type IdeaCursor, type IdeaScope,
} from './ideas';

type Props = { userId: string; scope: IdeaScope; listName: string };

export function BucketIdeas({ userId, scope, listName }: Props) {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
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

  const addButton = <Button label="Add idea" size="small" accessibilityLabel={`Add an idea to ${listName}`} onPress={() => setAdding(true)} />;
  return <View style={styles.wrap}>
    <View style={styles.header}>
      <Label accessibilityRole="header" style={[type.title2, styles.flex]}>{scope.kind === 'mine' ? 'Mine' : listName}</Label>
      {query.data && addButton}
    </View>
    {scope.kind === 'mine' && <Label style={styles.caption}>Only you can see this list.</Label>}
    {query.isPending ? <Loading variant="skeleton" label="Loading the bucket list…" />
      : !query.data ? <ErrorState message="Couldn’t load the bucket list." onRetry={retry} />
        : <>
          {query.isError && <RefreshNotice onRetry={retry} title="Couldn’t refresh the bucket list" />}
          {items.length === 0
            ? <Empty title="Nothing here yet" icon="bookmark" description={scope.kind === 'mine'
              ? 'Add things you want to try. Only you see them.' : 'Add things the group wants to do. Everyone in the group sees them.'}
            action={{ label: 'Add the first idea', onPress: () => setAdding(true) }} />
            : <>
              <Section title="To do" ideas={todo} groupId={groupId} onChanged={refresh} onEdit={setEditing} />
              <Section title="Done" ideas={done} groupId={groupId} onChanged={refresh} />
              {query.hasNextPage && <Button label="Show more ideas" variant="text" size="compact" onPress={async () => { await query.fetchNextPage(); }} />}
            </>}
        </>}
    {editing && <AddIdeaSheet key={editing.id} visible onClose={() => setEditing(undefined)} scope={scope}
      listName={listName} existing={editing} onAdded={refresh} />}
    <AddIdeaSheet visible={adding} onClose={() => setAdding(false)} scope={scope} listName={listName} onAdded={refresh} />
  </View>;
}

function Section({ title, ideas, groupId, onChanged, onEdit }: {
  title: string; ideas: BucketIdea[]; groupId: string | null; onChanged: () => Promise<void>; onEdit?: (idea: BucketIdea) => void;
}) {
  if (ideas.length === 0) return null;
  return <View style={styles.section}>
    <Label accessibilityRole="header" style={type.headline}>{`${title} · ${ideas.length}`}</Label>
    <Card>{ideas.map(idea => <IdeaRow key={idea.id} idea={idea} groupId={groupId} onChanged={onChanged} onEdit={onEdit} />)}</Card>
  </View>;
}

function IdeaRow({ idea, groupId, onChanged, onEdit }: {
  idea: BucketIdea; groupId: string | null; onChanged: () => Promise<void>; onEdit?: (idea: BucketIdea) => void;
}) {
  // The same key is resent while the idea is unchanged, so a retried tap never makes a second change.
  const doneKey = useRef<{ version: number; key: string } | null>(null);
  const detail = detailLine(idea);
  const finished = idea.doneAt !== null;
  const spoken = [idea.title, detail, finished ? 'Done' : 'To do'].filter(Boolean).join('. ');
  return <View style={styles.row} accessible={false}>
    <View style={styles.titleLine} accessibilityLabel={spoken} accessible>
      <Label style={[type.bodyStrong, styles.flex]}>{idea.title}</Label>
      {finished && <Tag label="Done" variant="dark" />}
    </View>
    {detail && <Label style={styles.caption}>{detail}</Label>}
    {!finished && <View style={styles.actions}>
      <Button label="Plan this" size="small" variant="secondary" accessibilityLabel={`Plan ${idea.title}`}
        onPress={() => router.push(planHref(idea, groupId) as Href)} />
      {onEdit && <Button label="Edit" size="small" variant="text" accessibilityLabel={`Edit ${idea.title}`} onPress={() => onEdit(idea)} />}
      <Button label="Mark done" size="small" variant="secondary" accessibilityLabel={`Mark ${idea.title} done`}
        errorMessage={ideaErrorMessage}
        onPress={async () => {
          if (doneKey.current?.version !== idea.version) doneKey.current = { version: idea.version, key: randomUUID() };
          try {
            await markIdeaDone(idea, doneKey.current.key);
          } finally {
            await onChanged();  // a stale list refreshes even when the server refused
          }
        }} />
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  section: { gap: space.sm },
  row: { gap: space.xs, paddingVertical: space.sm },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  caption: { ...type.caption, color: color.textSecondary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
