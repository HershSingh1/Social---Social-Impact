// Frame: `TEC-152 · Shared album (P2-02) · draft`, boards A and C, and 6.2 Album · revised 4208:5370 (fidelity to 4208:5370 unverified:
// Figma was rate-limited). "Photos and notes" on a past plan. The audience line is always first. A photo that fails to upload
// stays here as a draft, never as posted, with Retry for that photo. A photo opens the swipe viewer (4198:4490). No public reviews here (N8).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, Overline, Tag } from '../../ui';
import { color, minTap, radius, space, type } from '../../ui/theme';
import { answersKey, fetchMyAnswers } from '../outings/outings';
import { AddSheet, type NewPost } from './AddSheet';
import { albumKey, ALBUM_REFRESH_MS, addNote, fetchAlbum, newKey, type AlbumItem } from './api';
import { ItemSheet } from './ItemSheet';
import { PhotoViewer } from './PhotoViewer';
import { UploadTray } from './UploadTray';
import { useUploads } from './useUploads';

export const audienceLine = (count: number) => `Visible to the ${count} ${count === 1 ? 'person' : 'people'} on this plan`;

/**
 * `variant="album"` is the Album screen (4208:5370): no card, a "Shared album" overline with an Add photos action, and a
 * three-column grid with 4 pt gaps. The screen then owns the Add photos footer, so it can open the sheet through
 * `adding` and `onAddingChange`. The default is the card the plan page uses.
 */
export function AlbumSection({ planId, userId, invitees, groupName, hasGroup, variant = 'card', adding: addingProp, onAddingChange }: {
  planId: string; userId: string; invitees: { userId: string; name: string }[]; groupName: string | null; hasGroup: boolean;
  variant?: 'card' | 'album'; adding?: boolean; onAddingChange?: (adding: boolean) => void;
}) {
  const queryClient = useQueryClient();
  // Photo links last five minutes, so a screen left open reads the album again before they lapse.
  const album = useQuery({ queryKey: albumKey(planId), queryFn: () => fetchAlbum(planId), refetchInterval: ALBUM_REFRESH_MS });
  const went = useQuery({ queryKey: answersKey(planId, userId), queryFn: () => fetchMyAnswers(planId, userId, false) });
  const [ownAdding, setOwnAdding] = useState(false);
  const adding = addingProp ?? ownAdding;
  const setAdding = onAddingChange ?? setOwnAdding;
  const albumLook = variant === 'album';
  const [open, setOpen] = useState<AlbumItem | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [more, setMore] = useState<AlbumItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const audience = audienceLine(invitees.length);
  const nameOf = (id: string) => id === userId ? 'You' : invitees.find(i => i.userId === id)?.name ?? 'Someone';
  const canAdd = went.data?.attended === 'yes';
  const items = album.data ?? [];
  const photos = items.filter(i => i.kind === 'photo');
  const mineCount = photos.filter(i => i.userId === userId).length;
  const refresh = () => queryClient.invalidateQueries({ queryKey: albumKey(planId) });
  const uploads = useUploads(planId, async count => {
    setNotice(`${count} ${count === 1 ? 'photo' : 'photos'} added.`);
    await refresh();
  });
  const drafts = uploads.drafts;
  const failed = drafts.filter(d => d.stage === 'failed');
  const audienceOf = (i: AlbumItem) => i.audience === 'group' ? `Shared with ${groupName ?? 'the group'}` : audience;
  const sheetFor = (item: AlbumItem, hideMedia: boolean) => <ItemSheet item={item} hideMedia={hideMedia} mine={item.userId === userId} by={nameOf(item.userId)}
    groupName={groupName} canShare={hasGroup} audience={item.audience === 'group' ? `shared with ${groupName ?? 'the group'}` : audience.toLowerCase()}
    onClose={() => { setOpen(null); setMore(null); }}
    onChanged={async n => { setNotice(n ?? null); setViewing(null); await refresh(); }} />;

  async function add({ photos: picked, note }: NewPost) {
    if (note) await addNote(planId, newKey(), note); // throws to the button, which shows the error and keeps the sheet
    await refresh();
    uploads.add(picked);
  }

  const Wrap = albumLook ? View : Card;
  return <Wrap style={albumLook ? styles.albumWrap : undefined}>
    {albumLook
      ? <View style={styles.albumHeader}>
        <Overline accessibilityRole="header" style={styles.overline}>Shared album</Overline>
        {canAdd && <Button label="Add photos" accessibilityLabel="Add photos to the shared album" size="compact" variant="text" onPress={async () => setAdding(true)} />}
      </View>
      : <View style={styles.header}>
        <Label accessibilityRole="header" style={type.title2}>Photos and notes</Label>
        {canAdd && <Button label="Add" accessibilityLabel="Add to the album" size="small" variant="secondary" onPress={async () => setAdding(true)} />}
      </View>}
    <Label style={styles.muted}>{audience}</Label>
    {notice && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>{notice}</Label>}
    {album.isPending ? <Loading label="Loading the album…" />
      : album.isError && !album.data ? <ErrorState message="Couldn’t load the album." onRetry={async () => { await album.refetch(); }} />
      : <>
        {album.isError && <ErrorState message="Couldn’t refresh the album. Showing what we loaded last." onRetry={async () => { await album.refetch(); }} />}
        {failed.length > 0 && <>
          <Label accessibilityRole="alert" style={styles.warn}>{failed.length} {failed.length === 1 ? 'photo' : 'photos'} didn’t upload. They’re saved here as drafts and aren’t posted. Nobody else can see them.</Label>
          <View style={styles.actions}>
            {failed.some(d => d.canRetry !== false) && <Button label="Retry" size="small" onPress={async () => uploads.retryAll()} />}
            <Button label="Remove drafts" size="small" variant="secondary" onPress={async () => uploads.removeFailed()} />
          </View>
        </>}
        <UploadTray drafts={drafts} onRetry={uploads.retry} onRemove={uploads.remove} />
        {items.length === 0 && drafts.length === 0
          ? <Empty title="No photos yet" description={canAdd ? 'Add the first one.' : 'Only people who went can add photos.'} />
          : photos.length > 0 && <View style={albumLook ? styles.albumGrid : styles.grid}>
            {photos.map((i, index) => <Pressable key={i.id} accessibilityRole="button" onPress={() => setViewing(i.id)}
              accessibilityHint={`Opens the photo viewer. Photo ${index + 1} of ${photos.length}`}
              accessibilityLabel={`Photo added by ${nameOf(i.userId)}${i.audience === 'group' ? ', shared with group' : ''}`} style={albumLook ? styles.albumTileBox : styles.tileBox}>
              {i.url ? <Image source={{ uri: i.url }} style={albumLook ? styles.albumTile : styles.tile} accessible={false} /> : <View style={albumLook ? styles.albumTile : styles.tile} />}
              {i.audience === 'group' && <View style={styles.tag}><Tag label="Shared with group" variant="dark" /></View>}
            </Pressable>)}
          </View>}
        {items.filter(i => i.kind === 'note').map(i => <Pressable key={i.id} accessibilityRole="button" onPress={() => setOpen(i)}
          accessibilityLabel={`Note from ${nameOf(i.userId)}: ${i.note}`} style={styles.note}>
          <Label style={type.bodyStrong}>{nameOf(i.userId)}</Label>
          <Label>{i.note}</Label>
          {i.userId === userId && <Label style={styles.muted}>{i.audience === 'group' ? 'Shared with group' : 'Visible to this plan'}</Label>}
        </Pressable>)}
      </>}
    <AddSheet visible={adding} audience={audience} have={mineCount} onClose={() => setAdding(false)} onAdd={add} />
    {open && sheetFor(open, false)}
    {viewing && <PhotoViewer photos={photos} startId={viewing} nameOf={nameOf} audienceOf={audienceOf}
      onMore={setMore} onClose={() => { setViewing(null); setMore(null); }} onStale={() => { void refresh(); }}>
      {more && sheetFor(more, true)}
    </PhotoViewer>}
  </Wrap>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: minTap },
  muted: { color: color.textSecondary },
  warn: { ...type.bodyStrong, color: color.orangeInk, backgroundColor: color.orangeSoft, padding: space.md, borderRadius: 8 },
  actions: { flexDirection: 'row', gap: space.sm },
  // 6.2 Album: header row (4208:5413), 350 pt grid of 114 pt squares with 4 pt gaps and 6 pt corners (4208:5416, 4208:5417).
  albumWrap: { gap: space.md },
  albumHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: minTap },
  overline: { color: color.textSecondary },
  albumGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  albumTileBox: { width: '32.5%', aspectRatio: 1 },
  albumTile: { width: '100%', height: '100%', borderRadius: radius.xs, backgroundColor: color.surface },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tileBox: { width: '31%', aspectRatio: 1, minHeight: minTap },
  tile: { width: '100%', height: '100%', borderRadius: radius.sm, backgroundColor: color.surface },
  tag: { position: 'absolute', left: space.xs, bottom: space.xs },
  note: { gap: space.xs, padding: space.md, borderRadius: radius.lg, backgroundColor: color.surface, minHeight: minTap },
});
