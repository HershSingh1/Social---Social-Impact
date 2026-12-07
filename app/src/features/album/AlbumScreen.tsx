// Figma 4208:5370 6.2 Album · revised (NavBar with the outing name and date, stats card, "How was it?" card, Shared album grid, Add photos footer) (file 2kbelG2zUMSgjLrSy0YLUF), with Add photos 4198:4175, uploading 4198:4374, photo viewer 4198:4490,
// share photo 4198:4603 and rating saved 4198:4720. Layout read from 4208:5370 node by node; the five stars and the comment field have no counterpart in the private rating data and are left out (see QuickRating). One outing's album, opened from Group hub → Memories.
// Photos: AlbumSection. Rating: QuickRating (private, saves on tap). Public review: only the explicit PublicReviewSheet.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, NavBar, NavIconButton, RefreshNotice } from '../../ui';
import { Icon } from '@/ui/Icon';
import { NavScreen } from '../auth/NavScreen';
import { color, space, type } from '../../ui/theme';
import { formatDay } from '../../lib/time';
import { QuickRating } from '../feedback/QuickRating';
import { SummaryLine } from '../feedback/OutingFeedback';
import { answersKey, fetchMyAnswers } from '../outings/outings';
import { fetchPlan, planKey } from '../plans/plan';
import { PublicReviews, PublicReviewSheet } from '../reviews';
import { albumKey, fetchAlbum } from './api';
import { AlbumSection } from './AlbumSection';

export function AlbumScreen({ planId, userId, onBack, now }: { planId: string; userId: string; onBack: () => void; now?: number }) {
  const plan = useQuery({ queryKey: planKey(planId), queryFn: () => fetchPlan(planId),
    retry: (count, error) => error.message !== 'plan_unavailable' && count < 2 });
  const went = useQuery({ queryKey: answersKey(planId, userId), queryFn: () => fetchMyAnswers(planId, userId, false) });
  const [opened] = useState(() => now ?? Date.now());
  const [reviewing, setReviewing] = useState(false);
  const [posted, setPosted] = useState(false);
  const [adding, setAdding] = useState(false);
  const album = useQuery({ queryKey: albumKey(planId), queryFn: () => fetchAlbum(planId) });
  const bar = (title: string, subtitle?: string) => <NavBar title={title} subtitle={subtitle}
    left={<NavIconButton label="Back to the group" onPress={onBack} icon={<Icon name="chevron-left" size={24} color={color.text} />} />} />;

  if (plan.isPending) return <NavScreen nav={bar('Album')} gap={12}><Loading label="Loading the album…" variant="skeleton" rows={2} /></NavScreen>;
  if (!plan.data) {
    const gone = plan.error?.message === 'plan_unavailable';
    return <NavScreen nav={bar('Album')} gap={12}>{gone
      ? <Empty title="This album isn’t available" description="You can only open albums for outings you were invited to." />
      : <ErrorState title="Couldn’t load this album" message="Check your connection and try again." onRetry={async () => { await plan.refetch(); }} />}</NavScreen>;
  }

  const p = plan.data;
  const ended = new Date(p.current.endAt).getTime() <= opened;
  const eligible = p.state === 'sent' && ended;
  const attended = went.data?.attended === 'yes';
  const photoCount = (album.data ?? []).filter(i => i.kind === 'photo').length;
  const goingCount = p.invitees.filter(i => i.status === 'going').length;
  const hours = Math.round(((new Date(p.current.endAt).getTime() - new Date(p.current.startAt).getTime()) / 3_600_000) * 2) / 2;
  const reviewRow = attended && p.experienceId
    ? <View style={styles.reviewRow}>
      <View style={styles.reviewText}>
        <Label style={type.subhead}>Post a public review</Label>
        <Label style={styles.caption}>{posted ? 'Your public review is posted. It shows for four weeks.' : 'Optional and separate from your private rating. Visible to others for 4 weeks.'}</Label>
      </View>
      {!posted && <Button label="Write" accessibilityLabel="Write a public review" size="small" variant="secondary" onPress={async () => setReviewing(true)} />}
    </View>
    : null;
  const footer = eligible && attended
    ? <Button label="Add photos" accessibilityLabel="Add to the album" onPress={async () => setAdding(true)} /> : undefined;
  return <NavScreen nav={bar(p.name, formatDay(p.current.startAt))} gap={space.md} footer={footer}>
    {plan.isError && <RefreshNotice onRetry={async () => { await plan.refetch(); }} title="Couldn’t refresh this outing" />}
    {!eligible
      ? <Empty title={p.state === 'cancelled' ? 'This outing was cancelled' : 'The album opens after the outing'}
        description={p.state === 'cancelled' ? 'Cancelled outings don’t have an album.' : 'Photos, ratings and reviews open once the outing has ended.'} />
      : <>
        <Card variant="default" style={styles.stats}>
          <Stat value={String(goingCount)} label="went" />
          <Stat value={String(photoCount)} label={photoCount === 1 ? 'photo' : 'photos'} />
          <Stat value={`${hours} ${hours === 1 ? 'hr' : 'hrs'}`} label="together" />
        </Card>
        {attended && <QuickRating variant="album" planId={p.id} planName={p.name} userId={userId} footer={reviewRow} />}
        <SummaryLine planId={p.id} />
        <AlbumSection variant="album" planId={p.id} userId={userId} groupName={null} hasGroup={Boolean(p.groupId)}
          invitees={p.invitees.map(i => ({ userId: i.userId, name: i.name }))} adding={adding} onAddingChange={setAdding} />
        {attended && p.experienceId && <View><PublicReviews experienceId={p.experienceId} /></View>}
        {reviewing && <PublicReviewSheet planId={p.id} planName={p.name} onClose={() => setReviewing(false)} onPublished={() => setPosted(true)} />}
      </>}
  </NavScreen>;
}

// Stats card (4208:5383): three equal columns of a Title 2 number over a caption.
function Stat({ value, label }: { value: string; label: string }) {
  return <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
    <Label style={type.title2}>{value}</Label>
    <Label style={styles.caption}>{label}</Label>
  </View>;
}

const styles = StyleSheet.create({
  caption: { ...type.caption, color: color.textSecondary },
  stats: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.md },
  stat: { flex: 1 },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  reviewText: { flex: 1, gap: space.xxs },
});
