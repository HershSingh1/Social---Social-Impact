// Figma 4208:5370 6.2 Album · revised (NavBar with the outing name and date; the photo, rating and review cards are unchanged) (file 2kbelG2zUMSgjLrSy0YLUF), with Add photos 4198:4175, uploading 4198:4374, photo viewer 4198:4490,
// share photo 4198:4603 and rating saved 4198:4720. Fidelity UNVERIFIED: Figma was rate-limited, so this is built from the node names,
// the handoff rows and the existing album, feedback and review components. One outing's album, opened from Group hub → Memories.
// Photos: AlbumSection. Rating: QuickRating (private, saves on tap). Public review: only the explicit PublicReviewSheet.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, NavBar, NavIconButton, RefreshNotice } from '../../ui';
import { Icon } from '@/ui/Icon';
import { NavScreen } from '../auth/NavScreen';
import { color, type } from '../../ui/theme';
import { formatDay } from '../../lib/time';
import { QuickRating } from '../feedback/QuickRating';
import { SummaryLine } from '../feedback/OutingFeedback';
import { answersKey, fetchMyAnswers } from '../outings/outings';
import { fetchPlan, planKey } from '../plans/plan';
import { PublicReviews, PublicReviewSheet } from '../reviews';
import { AlbumSection } from './AlbumSection';

export function AlbumScreen({ planId, userId, onBack, now }: { planId: string; userId: string; onBack: () => void; now?: number }) {
  const plan = useQuery({ queryKey: planKey(planId), queryFn: () => fetchPlan(planId),
    retry: (count, error) => error.message !== 'plan_unavailable' && count < 2 });
  const went = useQuery({ queryKey: answersKey(planId, userId), queryFn: () => fetchMyAnswers(planId, userId, false) });
  const [opened] = useState(() => now ?? Date.now());
  const [reviewing, setReviewing] = useState(false);
  const [posted, setPosted] = useState(false);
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
  return <NavScreen nav={bar(p.name, formatDay(p.current.startAt))} gap={12}>
    {plan.isError && <RefreshNotice onRetry={async () => { await plan.refetch(); }} title="Couldn’t refresh this outing" />}
    {!eligible
      ? <Empty title={p.state === 'cancelled' ? 'This outing was cancelled' : 'The album opens after the outing'}
        description={p.state === 'cancelled' ? 'Cancelled outings don’t have an album.' : 'Photos, ratings and reviews open once the outing has ended.'} />
      : <>
        <AlbumSection planId={p.id} userId={userId} groupName={null} hasGroup={Boolean(p.groupId)}
          invitees={p.invitees.map(i => ({ userId: i.userId, name: i.name }))} />
        {attended && <QuickRating planId={p.id} planName={p.name} userId={userId} />}
        <SummaryLine planId={p.id} />
        {attended && p.experienceId && <Card>
          <Label accessibilityRole="header" style={type.title2}>Review it publicly</Label>
          <Label style={styles.caption}>Optional. A public review is separate from your private rating and is only posted if you confirm it.</Label>
          {posted && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={type.bodyStrong}>Your public review is posted. It shows for four weeks.</Label>}
          {!posted && <Button label="Write a public review" variant="secondary" onPress={async () => setReviewing(true)} />}
        </Card>}
        {attended && p.experienceId && <View><PublicReviews experienceId={p.experienceId} /></View>}
        {reviewing && <PublicReviewSheet planId={p.id} planName={p.name} onClose={() => setReviewing(false)} onPublished={() => setPosted(true)} />}
      </>}
  </NavScreen>;
}

const styles = StyleSheet.create({ caption: { ...type.caption, color: color.textSecondary } });
