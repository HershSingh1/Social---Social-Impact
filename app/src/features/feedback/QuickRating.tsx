// Frame 4198:4720 Album → rating saved (fidelity unverified: built from the node name and the handoff row, Figma was rate-limited).
// One tap saves the private rating right away (set_feedback). It stays private and keeps any tags, reason and share choice the
// person already set. It never becomes a public review: that is a separate, explicit step (PublicReviewSheet).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Chip, ErrorState, Label, Loading } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { FeedbackSheet } from './FeedbackSheet';
import { feedbackFailed, feedbackKey, fetchMyFeedback, RATINGS, setFeedback, summaryKey, type Rating } from './feedback';

export function QuickRating({ planId, planName, userId }: { planId: string; planName: string; userId: string }) {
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

  if (mine.isPending) return <Card><Loading label="Loading your rating…" /></Card>;
  if (mine.isError && !mine.data && mine.data !== null) return <Card><ErrorState message="Couldn’t load your rating." onRetry={async () => { await mine.refetch(); }} /></Card>;
  const feedback = mine.data ?? null;
  return <Card>
    <Label accessibilityRole="header" style={type.title2}>How was it?</Label>
    <Label style={styles.caption}>Tap to save. Only you see your rating unless you choose to share it.</Label>
    <View accessibilityRole="radiogroup" style={styles.chips}>
      {RATINGS.map(r => <Chip key={r.value} label={r.label} selected={feedback?.rating === r.value} disabled={busy !== null} onPress={() => { void choose(r.value); }} />)}
    </View>
    {busy && <Label accessibilityLiveRegion="polite" style={styles.caption}>Saving…</Label>}
    {saved && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>
      {`Rating saved: ${saved.label}. ${saved.shared ? 'Shared with the group as a count.' : 'Only you can see it.'}`}
    </Label>}
    {failed && <Label accessibilityRole="alert" accessibilityLiveRegion="polite">{failed}</Label>}
    {mine.isError && <Label accessibilityRole="alert" style={styles.caption}>Couldn’t refresh your rating. Showing what we loaded last.</Label>}
    {feedback && <Button label="Add details or share a count" variant="text" size="small" onPress={async () => setDetails(true)} />}
    {details && <FeedbackSheet key={`${feedback?.rating}-${feedback?.shared}`} planId={planId} planName={planName} userId={userId} initial={feedback} visible onClose={() => setDetails(false)} />}
  </Card>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
