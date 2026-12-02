// Shared chrome for 3.3 and 3.4 (Figma 4223:5512, 4207:4786): nav bar with back and a two-line title, the Mine /
// Group overlap segmented control, a scroll area that a grid drag can pause, and a pinned footer. Local to this feature
// because app/src/ui has no nav bar or segmented control yet.
import Feather from '@expo/vector-icons/Feather';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { color, inset, minTap, radius, shadow, size, space, type } from '@/ui/theme';

export function RoundFrame({ title, subtitle, onBack, footer, scrollEnabled = true, children }: {
  title: string; subtitle?: string; onBack: () => void; footer?: ReactNode; scrollEnabled?: boolean; children: ReactNode;
}) {
  return <SafeAreaView style={styles.screen}>
    <View style={styles.nav}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.back}>
        <Feather name="chevron-left" size={size.tabIcon + 2} color={color.text} />
      </Pressable>
      <View style={styles.title}>
        <Text accessibilityRole="header" style={type.headline} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      <View style={styles.back} />
    </View>
    <ScrollView scrollEnabled={scrollEnabled} contentContainerStyle={styles.content}>{children}</ScrollView>
    {footer && <View style={styles.footer}>{footer}</View>}
  </SafeAreaView>;
}

export type AvailabilityView = 'mine' | 'group';

export function MineGroupSwitch({ value, onChange }: { value: AvailabilityView; onChange: (next: AvailabilityView) => void }) {
  const options: { key: AvailabilityView; label: string }[] = [{ key: 'mine', label: 'Mine' }, { key: 'group', label: 'Group overlap' }];
  return <View style={styles.segmented} accessibilityRole="tablist">
    {options.map(o => {
      const active = o.key === value;
      return <Pressable key={o.key} accessibilityRole="tab" accessibilityLabel={o.label} accessibilityState={{ selected: active }}
        onPress={() => { if (!active) onChange(o.key); }} style={styles.segmentHit}>
        <View style={[styles.segment, active && styles.segmentActive]}>
          <Text style={[type.captionStrong, { color: active ? color.text : color.textSecondary }]}>{o.label}</Text>
        </View>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: `linear-gradient(${color.greenSoft}, ${color.bg})` },
  nav: { flexDirection: 'row', alignItems: 'center', minHeight: size.buttonLarge, paddingHorizontal: space.sm, gap: space.xs },
  back: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, alignItems: 'center' },
  subtitle: { ...type.caption, color: color.textSecondary },
  content: { paddingHorizontal: inset.screen, paddingTop: space.sm, paddingBottom: space.xl, gap: space.md },
  footer: { paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xs, backgroundColor: color.bg,
    borderTopWidth: 1, borderTopColor: color.line },
  segmented: { flexDirection: 'row', gap: space.xxs, padding: space.xxs + 1, borderRadius: radius.sm, backgroundColor: color.muted },
  segmentHit: { flex: 1, minHeight: minTap, justifyContent: 'center' },
  segment: { minHeight: size.buttonCompact + space.xs, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: color.bg, boxShadow: [...shadow.card] },
});
