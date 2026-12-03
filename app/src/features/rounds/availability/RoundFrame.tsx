// Shared chrome for 3.3 and 3.4 (Figma 4223:5512, 4207:4786): nav bar with back and a two-line title, the Mine /
// Group overlap segmented control, a scroll area that a grid drag can pause, and a pinned footer.
import Feather from '@expo/vector-icons/Feather';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NavBar, NavIconButton, Segmented } from '@/ui';
import { color, inset, screenGradient, space } from '@/ui/theme';

export function RoundFrame({ title, subtitle, onBack, footer, scrollEnabled = true, children }: {
  title: string; subtitle?: string; onBack: () => void; footer?: ReactNode; scrollEnabled?: boolean; children: ReactNode;
}) {
  return <SafeAreaView style={styles.screen}>
    <NavBar title={title} subtitle={subtitle}
      left={<NavIconButton label="Back" onPress={onBack} icon={<Feather name="chevron-left" size={24} color={color.text} />} />} />
    <ScrollView scrollEnabled={scrollEnabled} contentContainerStyle={styles.content}>{children}</ScrollView>
    {footer && <View style={styles.footer}>{footer}</View>}
  </SafeAreaView>;
}

export type AvailabilityView = 'mine' | 'group';

const VIEWS = [{ key: 'mine', label: 'Mine' }, { key: 'group', label: 'Group overlap' }] as const;

export function MineGroupSwitch({ value, onChange }: { value: AvailabilityView; onChange: (next: AvailabilityView) => void }) {
  return <Segmented options={VIEWS} value={value} onChange={onChange} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  content: { paddingHorizontal: inset.screen, paddingTop: space.sm, paddingBottom: space.xl, gap: space.md },
  footer: { paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xs, backgroundColor: color.bg,
    borderTopWidth: 1, borderTopColor: color.line },
});
