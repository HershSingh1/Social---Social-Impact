// Frame 4198:4374 Album → uploading (fidelity unverified: built from the node name and the handoff row, Figma was rate-limited).
// One row per photo that is not in the album yet: thumbnail, the step it is on in words, a bar, and Retry or Remove for that
// photo alone. A photo that fails stays here as a draft, never as posted.
import { Image, StyleSheet, View } from 'react-native';
import { Button, Label } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { STAGE_PROGRESS, STAGE_WORDS, type Draft } from './useUploads';

export function UploadTray({ drafts, onRetry, onRemove }: { drafts: Draft[]; onRetry: (key: string) => void; onRemove: (key: string) => void }) {
  if (drafts.length === 0) return null;
  const left = drafts.filter(d => d.stage !== 'failed').length;
  return <View style={styles.tray}>
    {left > 0 && <Label accessibilityRole="header" accessibilityLiveRegion="polite" style={type.bodyStrong}>
      {`Adding ${left} ${left === 1 ? 'photo' : 'photos'}…`}
    </Label>}
    {drafts.map((d, index) => {
      const failed = d.stage === 'failed';
      const working = d.stage === 'preparing' || d.stage === 'uploading' || d.stage === 'posting';
      const words = failed ? `Not posted. ${d.error ?? ''}`.trim() : `${STAGE_WORDS[d.stage]}…`;
      return <View key={d.key} style={styles.row}>
        <Image source={{ uri: d.uri }} style={[styles.thumb, styles.dim]}
          accessibilityLabel={failed ? 'Photo not posted' : 'Photo uploading'} />
        <View style={styles.main}>
          <Label accessibilityLabel={`Photo ${index + 1}: ${words}`} accessibilityLiveRegion="polite" style={failed ? styles.warn : type.bodyStrong}>{words}</Label>
          {!failed && <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`Photo ${index + 1} progress`}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(STAGE_PROGRESS[d.stage] * 100), text: STAGE_WORDS[d.stage] }}>
            <View style={[styles.bar, { width: `${Math.round(STAGE_PROGRESS[d.stage] * 100)}%` }]} />
          </View>}
          <View style={styles.actions}>
            {failed && d.canRetry !== false && <Button label="Retry" accessibilityLabel={`Retry photo ${index + 1}`} size="small" onPress={async () => onRetry(d.key)} />}
            {!working && <Button label="Remove" accessibilityLabel={`Remove photo ${index + 1}`} size="small" variant="text" onPress={async () => onRemove(d.key)} />}
          </View>
        </View>
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  tray: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', minHeight: minTap },
  thumb: { width: size.thumb, height: size.thumb, borderRadius: radius.sm, backgroundColor: color.surface },
  dim: { opacity: 0.7 },
  main: { flex: 1, gap: space.xs },
  warn: { ...type.bodyStrong, color: color.orangeInk },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: color.muted, overflow: 'hidden' },
  bar: { height: 6, backgroundColor: color.primary },
  actions: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
});
