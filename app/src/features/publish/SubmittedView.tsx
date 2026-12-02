// Figma 4171:941 Post an event, submitted. The state comes from the person's own submission, so it moves from
// "In review" to "Needs changes" or "Published" as a reviewer decides; the words carry the state, not the color.
import Feather from '@expo/vector-icons/Feather';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Label, Tag } from '../../ui';
import { color, radius, size, space, type } from '../../ui/theme';
import { joinMeta } from '../../lib/format';
import type { Submission, SubmissionState } from '../discovery/suggestions';
import { whenLabel } from './EventPreview';
import type { EventDraft } from './eventDraft';

export const stateWords: Record<SubmissionState, string> = {
  pending: 'In review', approved: 'Published', needs_changes: 'Needs changes', rejected: 'Not approved',
};

export function SubmittedView({ draft, submission, onEdit }: { draft: EventDraft; submission?: Submission; onEdit: (submission: Submission) => void }) {
  const state = submission?.state ?? 'pending';
  return <View style={styles.wrap}>
    <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Feather name="clock" size={size.tabIcon} color={color.text} />
    </View>
    <Label accessibilityRole="header" style={[type.title2, styles.center]}>Submitted for review</Label>
    <Label style={[styles.center, { color: color.textSecondary }]}>We’ll check it before it goes live and let you know when it’s published.</Label>
    <Card variant="default" style={styles.card}>
      <View style={styles.cardRow}>
        <View style={styles.text}>
          <Label style={type.bodyStrong}>{draft.name.trim()}</Label>
          <Label style={styles.meta}>{joinMeta([whenLabel(draft), draft.location.trim()])}</Label>
        </View>
        <Tag label={stateWords[state]} variant="outline" />
      </View>
      {state === 'needs_changes' && submission && <>
        {submission.reason ? <Label>Reviewer: {submission.reason}</Label> : null}
        <Button label="Edit and resend" variant="secondary" size="small" onPress={() => onEdit(submission)} />
      </>}
    </Card>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.md, paddingTop: space.xxl },
  tile: { width: size.thumb, height: size.thumb, borderRadius: radius.md, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  card: { alignSelf: 'stretch', marginTop: space.md },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  text: { flex: 1, gap: space.xxs },
  meta: { ...type.caption, color: color.textSecondary },
});
