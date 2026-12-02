// Frames 4198:4490 Album → photo viewer and 4198:4603 Album → share photo (fidelity unverified: built from the node names and
// the handoff rows, Figma was rate-limited). Swipe between the album's photos. "Share photo" opens the phone's own share sheet
// and happens only on that tap. "Share with group" (ItemSheet) changes who in the app can see it; the two are labelled apart.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FlatList, Image, Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Label } from '../../ui';
import { color, minTap, radius, space, type } from '../../ui/theme';
import type { AlbumItem } from './api';
import { SHARE_FAILED, SHARE_NOTE, shareAlbumPhoto } from './sharePhoto';

type Props = {
  photos: AlbumItem[]; startId: string; nameOf: (userId: string) => string; audienceOf: (item: AlbumItem) => string;
  /** The photo's audience changes, delete and report all live in the existing item sheet. */
  onMore: (item: AlbumItem) => void; onClose: () => void;
  /** Rendered inside the viewer so a sheet opens over it, not beside it. */
  children?: ReactNode;
  /** Called when a link may have lapsed so the album can be read again. */
  onStale?: () => void;
};

export function PhotoViewer({ photos, startId, nameOf, audienceOf, onMore, onClose, onStale, children }: Props) {
  const { width } = useWindowDimensions();
  const start = Math.max(0, photos.findIndex(p => p.id === startId));
  const [index, setIndex] = useState(start);
  const [notice, setNotice] = useState<string | null>(null);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const onViewable = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const first = viewableItems[0]?.index;
    if (typeof first === 'number') { setIndex(first); setNotice(null); }
  });
  // If the photo being looked at was deleted or hidden while the viewer is open, keep the index inside the list.
  useEffect(() => { if (photos.length > 0 && index >= photos.length) setIndex(photos.length - 1); }, [photos.length, index]);
  const current = photos[Math.min(index, photos.length - 1)];
  if (!current) return null;

  return <Modal visible animationType="fade" onRequestClose={onClose}>
    <SafeAreaView style={styles.root} accessibilityViewIsModal>
      <View style={styles.top}>
        <Button label="Close" accessibilityLabel="Close photo viewer" variant="text" size="small" onPress={async () => onClose()} />
        <Label accessibilityLiveRegion="polite" style={styles.count}>{`Photo ${Math.min(index, photos.length - 1) + 1} of ${photos.length}`}</Label>
      </View>
      <FlatList data={photos} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={p => p.id}
        initialScrollIndex={start} getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onViewableItemsChanged={onViewable.current} viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        accessibilityHint="Swipe left or right for the next photo" style={styles.pager}
        renderItem={({ item, index: i }) => <View style={[styles.page, { width }]}>
          {item.url && !broken[item.id]
            ? <Image source={{ uri: item.url }} resizeMode="contain" style={styles.photo}
              accessibilityLabel={`Photo ${i + 1} of ${photos.length}, added by ${nameOf(item.userId)}`}
              onError={() => { setBroken(b => ({ ...b, [item.id]: true })); onStale?.(); }} />
            : <View style={styles.missing}>
              <Label style={styles.onDark}>This photo couldn’t be loaded.</Label>
              <Button label="Try again" accessibilityLabel={`Try loading photo ${i + 1} again`} variant="secondary" size="small"
                onPress={async () => { setBroken(b => ({ ...b, [item.id]: false })); onStale?.(); }} />
            </View>}
        </View>} />
      <View style={styles.bottom}>
        <Label style={type.bodyStrong}>{`Added by ${nameOf(current.userId)}`}</Label>
        <Label style={styles.small}>{audienceOf(current)}</Label>
        {notice && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>{notice}</Label>}
        <View style={styles.actions}>
          <Button label="Share photo" accessibilityLabel="Share photo with another app" disabled={!current.path}
            errorMessage={SHARE_FAILED} onPress={async () => {
              setNotice(null);
              if (current.path && await shareAlbumPhoto(current.path) === 'shared') setNotice('Shared. This photo is still only visible here as before.');
            }} />
          <Button label="More" accessibilityLabel="More options for this photo: share with group, report or delete" variant="secondary"
            onPress={async () => onMore(current)} />
        </View>
        <Label style={styles.small}>{SHARE_NOTE}</Label>
      </View>
      {children}
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, minHeight: minTap },
  count: type.bodyStrong,
  pager: { flex: 1, backgroundColor: color.overlay },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  missing: { gap: space.md, alignItems: 'center', padding: space.lg, borderRadius: radius.lg },
  bottom: { padding: space.lg, gap: space.sm },
  actions: { gap: space.sm },
  onDark: { color: color.onPrimary },
  small: { ...type.caption, color: color.textSecondary },
});
