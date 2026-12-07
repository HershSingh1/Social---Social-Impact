// Figma: 4171:1747 Event detail · Public reviews (Reviews · last 4 weeks, rating and count, rows of avatar, name, quote and
// stars); 4229:7065 Experience detail · Cap City Comedy places the same section under About. 3.7 Plan Details 4223:5688 reuses
// this component (TEC-168 wires it). A review stays for four weeks after it is published.
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Label, Loading, Overline, RefreshNotice, Sheet } from '../../ui';
import { color, size, space, type } from '../../ui/theme';
import { formatRating } from '../../lib/format';
import { fetchReviewsPage, retractReview, reviewFailed, reviewsKey, starsLabel, type PublicReview, type ReviewCursor } from './reviews';

function Stars({ stars }: { stars: number }) {
  return <Text style={[type.caption, styles.stars]} accessibilityLabel={starsLabel(stars)} maxFontSizeMultiplier={1.5}>
    {'★'.repeat(stars)}<Text style={styles.emptyStar}>{'☆'.repeat(5 - stars)}</Text>
  </Text>;
}

/** What the row calls the author: "You", the full name for a group mate, otherwise the initials alone. */
export const reviewerName = (r: Pick<PublicReview, 'isMine' | 'name' | 'initials'>) => r.isMine ? 'You' : r.name?.trim() || r.initials || 'Guest';

function ReviewRow({ review, onRemove }: { review: PublicReview; onRemove: () => void }) {
  const who = reviewerName(review);
  const label = `${who}, ${starsLabel(review.stars)}${review.comment ? `, “${review.comment}”` : ''}${review.tags.length ? `. ${review.tags.join(', ')}` : ''}`;
  return <View style={styles.row}>
    <View style={styles.rowMain} accessible accessibilityLabel={label}>
      <View style={styles.badge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text maxFontSizeMultiplier={1} style={[type.captionStrong, styles.badgeText]}>{review.initials || '?'}</Text>
      </View>
      <View style={styles.rowText}>
        <Label style={type.subhead}>{who}</Label>
        {review.comment && <Label style={styles.secondary}>{`“${review.comment}”`}</Label>}
        {review.tags.length > 0 && <Label style={styles.secondary}>{review.tags.join(' · ')}</Label>}
      </View>
      <Stars stars={review.stars} />
    </View>
    {review.isMine && <View style={styles.remove}>
      <Button label="Remove my review" variant="text" size="compact" onPress={async () => onRemove()} />
    </View>}
  </View>;
}

export function PublicReviews({ experienceId }: { experienceId: string }) {
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<PublicReview | null>(null);
  const query = useInfiniteQuery({
    queryKey: reviewsKey(experienceId), initialPageParam: null as ReviewCursor | null,
    queryFn: ({ pageParam }) => fetchReviewsPage(experienceId, pageParam),
    getNextPageParam: page => page.nextCursor,
  });
  const first = query.data?.pages[0];
  const items = query.data?.pages.flatMap(p => p.items) ?? [];
  const rating = first ? formatRating(first.average, first.count) : null;
  const retry = async () => { await (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch()); };

  return <View style={styles.section}>
    <View style={styles.header}>
      <Overline accessibilityRole="header" style={styles.headerTitle}>Reviews · last 4 weeks</Overline>
      {rating && <Label accessibilityLabel={`Rated ${first!.average!.toFixed(1)} out of 5 from ${first!.count} ${first!.count === 1 ? 'review' : 'reviews'}`}
        style={type.captionStrong}>{rating}</Label>}
    </View>
    {query.isPending ? <Loading label="Loading reviews…" />
      : !query.data ? <ErrorState message="Couldn’t load reviews." onRetry={retry} />
        : <>
          {query.isError && <RefreshNotice onRetry={retry} title="Couldn’t refresh reviews" />}
          {items.length === 0
            ? <Empty title="No reviews yet" description="People who went can share what it was like. Reviews stay for four weeks." />
            : <Card variant="dense">
              {items.map((review, index) => <View key={review.id} style={index > 0 && styles.divided}>
                <ReviewRow review={review} onRemove={() => setRemoving(review)} />
              </View>)}
            </Card>}
          {query.hasNextPage && <Button label="Show more reviews" variant="text" size="compact" onPress={async () => { await query.fetchNextPage(); }} />}
        </>}
    <Sheet title="Remove your review?" visible={removing !== null} onClose={() => setRemoving(null)}>
      <Label>It leaves the list right away. You can’t post another review of this outing.</Label>
      <Button label="Remove review" errorMessage={e => reviewFailed(e, 'Couldn’t remove it. Try again.')} onPress={async () => {
        if (!removing) return;
        await retractReview(removing.id);
        setRemoving(null);
        await queryClient.invalidateQueries({ queryKey: reviewsKey(experienceId) });
      }} />
    </Sheet>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headerTitle: { flex: 1 },
  row: { paddingVertical: space.sm },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowText: { flex: 1, gap: space.xxs },
  secondary: { ...type.caption, color: color.textSecondary },
  divided: { borderTopWidth: 1, borderColor: color.line },
  badge: { width: size.avatar.sm, height: size.avatar.sm, borderRadius: size.avatar.sm / 2, backgroundColor: color.strong,
    alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: color.textSecondary },
  stars: { color: color.text, letterSpacing: 1 },
  emptyStar: { color: color.textTertiary },
  remove: { alignSelf: 'flex-start' },
});
