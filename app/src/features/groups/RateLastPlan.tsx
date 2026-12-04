// Figma: 4223:5367 Rate your last plan (on 2.4 Group Hub 4223:5309, file 2kbelG2zUMSgjLrSy0YLUF). The newest past plan the
// viewer went to, with five tappable stars. A rating is private by default (`feedback.stars`, spec-decision R1). "Make public"
// is a small text link, not in the frame, that opens the existing public review composer, where the person confirms
// consent before anything is posted (`publish_review`).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Label } from '../../ui';
import { Icon } from '@/ui/Icon';
import { formatDay } from '../../lib/time';
import { color, opacity, radius, size, space, type } from '../../ui/theme';
import { feedbackKey } from '../feedback/feedback';
import { fetchGroupHistory, groupHistoryKey } from '../outings/outings';
import { PublicReviewSheet } from '../reviews/PublicReviewSheet';
import { fetchMyStars, myStarsKey, saveStars, starsFailed } from './stars';

export function RateLastPlan({ groupId, userId }: { groupId: string; userId: string }) {
  const queryClient = useQueryClient();
  const history = useQuery({ queryKey: groupHistoryKey(groupId), queryFn: () => fetchGroupHistory(groupId) });
  // Quiet while loading or failing: this card is an extra on the hub and never blocks it.
  const last = history.data?.find(outing => !outing.cancelled && outing.youWent);
  const planId = last?.planId ?? '';
  const mine = useQuery({ queryKey: myStarsKey(planId, userId), queryFn: () => fetchMyStars(planId), enabled: Boolean(last) });
  const saving = useRef(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [posted, setPosted] = useState(false);
  if (!last) return null;
  const when = formatDay(last.startAt).replace(/^\w+, /, '');
  const stars = busy ?? mine.data?.stars ?? 0;

  async function rate(value: number) {
    if (saving.current) return;
    saving.current = true; setBusy(value); setFailed(null);
    try {
      await saveStars(last!.planId, value, mine.data ?? null);
      await Promise.all([queryClient.invalidateQueries({ queryKey: myStarsKey(planId, userId) }),
        queryClient.invalidateQueries({ queryKey: feedbackKey(planId, userId) })]);
    } catch (error) { setFailed(starsFailed(error)); }
    finally { saving.current = false; setBusy(null); }
  }

  return <View style={styles.wrap}>
    <Label accessibilityRole="header" style={styles.overline}>Rate your last plan</Label>
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={styles.thumb} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon name="image" size={size.mapIcon} color={color.orangeInk} />
        </View>
        <View style={styles.text}>
          <Label style={type.bodyStrong} numberOfLines={1}>{`${last.name} · ${when}`}</Label>
          {/* Stars sit 44 pt apart so each is a full-size target; the first one lines up with the text above. */}
          <View accessibilityRole="radiogroup" accessibilityLabel={`Your rating of ${last.name}`} style={styles.stars}>
            {[1, 2, 3, 4, 5].map(n => <Pressable key={n} accessibilityRole="radio" accessibilityLabel={n === 1 ? '1 star' : `${n} stars`}
              accessibilityState={{ checked: stars === n, disabled: busy !== null }} disabled={busy !== null} onPress={() => { void rate(n); }}
              style={({ pressed }) => [styles.star, pressed && styles.pressed]}>
              <Star size={20} strokeWidth={2} color={n <= stars ? color.primary : color.textTertiary} fill={n <= stars ? color.primary : 'none'} />
            </Pressable>)}
          </View>
        </View>
      </View>
      {failed && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.caption}>{failed}</Label>}
      {Boolean(mine.data?.stars) && !failed && <View style={styles.privacy}>
        <Label accessibilityLiveRegion="polite" style={[styles.caption, styles.flex]}>
          {posted ? 'Posted publicly. You can remove it from the plan’s album.' : 'Saved. Only you can see it.'}
        </Label>
        {!posted && <Button label="Make public" accessibilityLabel={`Make your rating of ${last.name} public`} variant="text" size="compact"
          onPress={async () => setPublishing(true)} />}
      </View>}
    </View>
    {publishing && <PublicReviewSheet planId={last.planId} planName={last.name} initialStars={mine.data?.stars ?? 0}
      onClose={() => setPublishing(false)} onPublished={() => setPosted(true)} />}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  overline: { ...type.overline, color: color.textTertiary },
  card: { gap: space.sm, padding: 12, backgroundColor: color.bg, borderRadius: radius.lg,
    boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(66,28,46,0.05)' },
      { offsetX: 0, offsetY: 8, blurRadius: 24, spreadDistance: -4, color: 'rgba(66,28,46,0.09)' }] },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: opacity.pressed },
  thumb: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: color.tileFill, borderWidth: 1, borderColor: color.tileBorder,
    alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xxs },
  stars: { flexDirection: 'row', marginLeft: -12 },
  star: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  caption: { ...type.caption, color: color.textSecondary },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
});
