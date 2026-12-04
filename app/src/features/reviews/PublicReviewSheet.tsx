// The explicit public review composer opened from the album (M1 → M2, handoff rows 6.2 Album and Album → rating saved 4198:4720).
// Nothing is prefilled from the private rating and nothing is sent until the person turns on the consent switch and taps Post.
// The client key is made once per opening, so retrying after a lost reply returns the same review. Review text is personal and
// is never logged (rule 8).
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Button, Chip, Label, Sheet, TextField } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { newKey } from '../album/api';
import { publishReview, reviewFailed, reviewsRootKey, REVIEW_COMMENT_MAX, REVIEW_TAGS, starsLabel, type PublishedReview } from './reviews';

type Errors = { stars?: string; comment?: string; consent?: string };

export function PublicReviewSheet({ planId, planName, onClose, onPublished, initialStars = 0 }: {
  planId: string; planName: string; onClose: () => void; onPublished: (review: PublishedReview) => void;
  /** Starts the star choice at the person's private rating (group hub); consent still has to be turned on. */
  initialStars?: number;
}) {
  const queryClient = useQueryClient();
  const clientKey = useRef(newKey());
  const [stars, setStars] = useState(initialStars);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  async function post() {
    const found: Errors = {};
    if (stars < 1) found.stars = 'Pick 1 to 5 stars.';
    if (Array.from(comment.trim()).length > REVIEW_COMMENT_MAX) found.comment = `Use ${REVIEW_COMMENT_MAX} characters or fewer.`;
    if (!consent) found.consent = 'Confirm that you want this review to be public.';
    setErrors(found);
    if (found.stars || found.comment || found.consent) return;
    const review = await publishReview({ planId, stars, tags, comment, consent, clientKey: clientKey.current });
    await queryClient.invalidateQueries({ queryKey: reviewsRootKey });
    onPublished(review);
    onClose();
  }

  return <Sheet title={`Review ${planName}`} visible onClose={onClose}>
    <Label>This is a public review, separate from your private rating. Nothing is posted until you confirm below.</Label>
    <View accessibilityRole="radiogroup" style={styles.chips}>
      {[1, 2, 3, 4, 5].map(n => <Chip key={n} label={n === 1 ? '1 star' : `${n} stars`} selected={stars === n} onPress={() => { setStars(n); setErrors(e => ({ ...e, stars: undefined })); }} />)}
    </View>
    {errors.stars && <Label accessibilityRole="alert" style={styles.caption}>{errors.stars}</Label>}
    <View style={styles.chips}>
      {REVIEW_TAGS.map(t => <Chip key={t} label={t} selected={tags.includes(t)} onPress={() => setTags(tags.includes(t) ? tags.filter(x => x !== t) : [...tags, t])} />)}
    </View>
    <TextField label="What was it like? (optional)" value={comment} onChangeText={setComment} multiline placeholder="A short comment" error={errors.comment} />
    <Label style={[styles.caption, styles.right]}>{Array.from(comment).length} of {REVIEW_COMMENT_MAX}</Label>
    <View style={styles.consentRow}>
      <View style={styles.flex}>
        <Label style={type.bodyStrong}>Make this review public</Label>
        <Label style={styles.caption}>Group mates see your name and everyone else sees your initials. It shows for four weeks and you can remove it.</Label>
      </View>
      <Switch accessibilityLabel="Make this review public" value={consent} onValueChange={v => { setConsent(v); setErrors(e => ({ ...e, consent: undefined })); }} trackColor={{ true: color.primary }} />
      <Label style={type.bodyStrong}>{consent ? 'On' : 'Off'}</Label>
    </View>
    {errors.consent && <Label accessibilityRole="alert" style={styles.caption}>{errors.consent}</Label>}
    <Button label="Post public review" accessibilityLabel={stars ? `Post public review, ${starsLabel(stars)}` : 'Post public review'} errorMessage={e => reviewFailed(e)} onPress={post} />
  </Sheet>;
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  caption: { ...type.caption, color: color.textSecondary },
  right: { textAlign: 'right' },
  consentRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
});
