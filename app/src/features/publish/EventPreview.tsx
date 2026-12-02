// Figma 4197:4026 Post an event, preview. It renders the same EventDraft the Publish button sends, in the viewer's own
// local time (D23). Hosted by the signed-in person: personal posting only (D24).
import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Card, Label, Tag } from '../../ui';
import { color, inset, minTap, radius, shadow, size, space, type } from '../../ui/theme';
import { formatDate, formatMoney, formatTime, joinMeta } from '../../lib/format';
import { parsePrice, startInstant, type EventDraft } from './eventDraft';

export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** "Free" or "$12.50", from the draft's price text. */
export function priceLabel(draft: Pick<EventDraft, 'price'>) {
  const price = parsePrice(draft.price);
  return price ? formatMoney({ min: price.kind === 'free' ? 0 : price.amount }) : null;
}

/** "Thu, Nov 20 · 7 PM" in the viewer's zone, or null while the draft has no valid start. */
export function whenLabel(draft: Pick<EventDraft, 'startLocal'>, style: 'compact' | 'full' = 'compact') {
  const start = startInstant(draft);
  if (!start) return null;
  const options = { timeZone: deviceZone() };
  return joinMeta([formatDate(start, options), formatTime(start, { ...options, style })]);
}

function Row({ icon, title, detail }: { icon: 'calendar' | 'map-pin' | 'user'; title: string; detail?: string }) {
  return <View style={styles.row} accessible accessibilityLabel={joinMeta([title, detail])}>
    <View style={styles.tile}><Feather name={icon} size={size.mapIcon} color={color.text} /></View>
    <View style={styles.text}>
      <Label style={type.bodyStrong}>{title}</Label>
      {detail ? <Label style={styles.detail}>{detail}</Label> : null}
    </View>
  </View>;
}

export function EventPreview({ draft, hostName, onBack }: { draft: EventDraft; hostName: string | null; onBack: () => void }) {
  const [imageFailed, setImageFailed] = useState(false);
  const price = priceLabel(draft);
  return <ScrollView contentContainerStyle={styles.content}>
    <View style={styles.hero}>
      {draft.imageUrl && !imageFailed
        ? <Image source={{ uri: draft.imageUrl }} resizeMode="cover" style={styles.image} accessibilityLabel="Your cover photo" onError={() => setImageFailed(true)} />
        : <View style={styles.placeholder} accessible accessibilityRole="image" accessibilityLabel="No cover photo yet">
          <Label style={type.title1}>{draft.category || 'Event'}</Label>
        </View>}
      <Pressable accessibilityRole="button" accessibilityLabel="Back to editing" onPress={onBack} style={styles.back}>
        <View style={styles.backCircle}><Feather name="chevron-left" size={size.tabIcon} color={color.text} /></View>
      </Pressable>
      <View style={styles.badge}><Label style={[type.captionStrong, { color: color.onPrimary }]}>Preview</Label></View>
    </View>
    <View style={styles.body}>
      <View style={styles.tags}>{draft.category ? <Tag label={draft.category} /> : null}{price ? <Tag label={price} variant="outline" /> : null}</View>
      <Label accessibilityRole="header" style={type.title1}>{draft.name.trim() || 'Untitled event'}</Label>
      <Row icon="calendar" title={whenLabel(draft, 'full') ?? 'Date and time not set'} detail="Your local time" />
      <Row icon="map-pin" title={draft.location.trim() || 'Location not set'} />
      <Row icon="user" title={hostName ? `Hosted by ${hostName}` : 'Hosted by you'} detail="Personal event" />
      {draft.description.trim() ? <Card variant="default"><Label style={type.headline}>About</Label><Label>{draft.description.trim()}</Label></Card> : null}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xl },
  hero: { height: 210, backgroundColor: color.muted },
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: inset.screen, backgroundColor: color.orangeSoft },
  back: { position: 'absolute', top: space.md, left: space.lg, minWidth: minTap, minHeight: minTap, justifyContent: 'center' },
  backCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center', boxShadow: [...shadow.card] },
  badge: { position: 'absolute', top: space.lg, alignSelf: 'center', paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.xs, backgroundColor: color.primary },
  body: { paddingHorizontal: inset.screen, paddingTop: space.md, gap: space.md },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder, backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xxs },
  detail: { ...type.caption, color: color.textSecondary },
});
