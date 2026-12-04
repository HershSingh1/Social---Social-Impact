// Frame 4208:5394 6.2 Album · revised "How was it?" card (title, rating chips, tag chips, a row for the public review), and 4198:4720 Album → rating saved (fidelity unverified: built from the node name and the handoff row, Figma was rate-limited).
// One tap saves the private rating right away (set_feedback). It stays private and keeps any tags, reason and share choice the
// person already set. It never becomes a public review: that is a separate, explicit step (PublicReviewSheet).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Chip, ErrorState, Label, Loading } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { FeedbackSheet } from './FeedbackSheet';
import { feedbackFailed, feedbackKey, fetchMyFeedback, RATINGS, setFeedback, summaryKey, TAGS, type Rating } from './feedback';

/**
 * `variant="album"` lays the card out as on 6.2 Album: the headline title, warm chips, then the tags as chips, and `footer`
 * (the public review row) under a divider. The data is the same private rating, tags and share choice. The frame's five
 * stars and comment field have no counterpart in that data (three ratings, one reason text), so the rating stays as chips
 * and the comment stays in the details sheet.
 */
export function QuickRating({ planId, planName, userId, variant = 'card', footer }: {
  planId: string; planName: string; userId: string; variant?: 'card' | 'album'; footer?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const mine = useQuery({ queryKey: feedbackKey(planId, userId), queryFn: () => fetchMyFeedback(planId) });
  const saving = useRef(false);
  const [busy, setBusy] = useState<Rating | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ label: string; shared: boolean } | null>(null);
  const [details, setDetails] = useState(false);

  async function choose(rating: Rating) {
    if (saving.current) return;
    saving.current = true; setBusy(rating); setFailed(null); setSaved(null);
    try {
      const before = mine.data;
      await setFeedback(planId, { rating, tags: before?.tags ?? [], reason: before?.reason ?? '', shared: before?.shared ?? false });
      await Promise.all([queryClient.invalidateQueries({ queryKey: feedbackKey(planId, userId) }), queryClient.invalidateQueries({ queryKey: summaryKey(planId) })]);
      setSaved({ label: RATINGS.find(r => r.value === rating)?.label ?? '', shared: before?.shared ?? false });
    } catch (error) { setFailed(feedbackFailed(error)); }
    finally { saving.current = false; setBusy(null); }
  }

  async function toggleTag(tag: string) {
    const before = mine.data;
    if (saving.current || !before) return;
    saving.current = true; setFailed(null); setSaved(null);
    try {
      const tags = before.tags.includes(tag) ? before.tags.filter(t => t !== tag) : [...before.tags, tag];
      await setFeedback(planId, { rating: before.rating, tags, reason: before.reason, shared: before.shared });
      await queryClient.invalidateQueries({ queryKey: feedbackKey(planId, userId) });
    } catch (error) { setFailed(feedbackFailed(error)); }
    finally { saving.current = false; }
  }

  if (mine.isPending) return <Card><Loading label="Loading your rating…" /></Card>;
  if (mine.isError && !mine.data && mine.data !== null) return <Card><ErrorState message="Couldn’t load your rating." onRetry={async () => { await mine.refetch(); }} /></Card>;
  const feedback = mine.data ?? null;
  const album = variant === 'album';
  return <Card variant={album ? 'default' : undefined}>
    <Label accessibilityRole="header" style={album ? type.headline : type.title2}>How was it?</Label>
    <Label style={styles.caption}>Tap to save. Only you see your rating unless you choose to share it.</Label>
    <View accessibilityRole="radiogroup" style={styles.chips}>
      {RATINGS.map(r => <Chip key={r.value} label={r.label} variant={album ? 'warm' : 'default'} selected={feedback?.rating === r.value} disabled={busy !== null} onPress={() => { void choose(r.value); }} />)}
    </View>
    {album && feedback && <View style={styles.chips}>
      {TAGS.map(tag => <Chip key={tag} label={tag} variant="warm" selected={feedback.tags.includes(tag)} onPress={() => { void toggleTag(tag); }} />)}
    </View>}
    {busy && <Label accessibilityLiveRegion="polite" style={styles.caption}>Saving…</Label>}
    {saved && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>
      {`Rating saved: ${saved.label}. ${saved.shared ? 'Shared with the group as a count.' : 'Only you can see it.'}`}
    </Label>}
    {failed && <Label accessibilityRole="alert" accessibilityLiveRegion="polite">{failed}</Label>}
    {mine.isError && <Label accessibilityRole="alert" style={styles.caption}>Couldn’t refresh your rating. Showing what we loaded last.</Label>}
    {feedback && <Button label="Add details or share a count" variant="text" size="small" onPress={async () => setDetails(true)} />}
    {album && footer && <><View style={styles.divider} />{footer}</>}
    {details && <FeedbackSheet key={`${feedback?.rating}-${feedback?.shared}`} planId={planId} planName={planName} userId={userId} initial={feedback} visible onClose={() => setDetails(false)} />}
  </Card>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  divider: { height: 1, backgroundColor: color.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
