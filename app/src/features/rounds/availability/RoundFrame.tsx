// Shared chrome for 3.3 and 3.4 (Figma 4223:5512, 4207:4786): nav bar with back and a two-line title, the Mine /
// Group overlap segmented control, a scroll area that a grid drag can pause, and a pinned footer.
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NavBar, NavIconButton, Segmented } from '@/ui';
import { color, inset, screenGradient, space } from '@/ui/theme';
import { Icon } from '@/ui/Icon';

// `close` swaps the back chevron for the x on the New plan and quiz nav bars (4223:5388, 4223:5462). `gap` is the
// space between content blocks: 12 on most frames, 14 on the quiz.
export function RoundFrame({ title, subtitle, onBack, close = false, gap = space.md, footer, right, scrollEnabled = true, children }: {
  title: string; subtitle?: string; onBack: () => void; close?: boolean; gap?: number; footer?: ReactNode; right?: ReactNode;
  scrollEnabled?: boolean; children: ReactNode;
}) {
  return <SafeAreaView style={styles.screen}>
    <NavBar title={title} subtitle={subtitle} right={right}
      left={<NavIconButton label={close ? 'Close' : 'Back'} onPress={onBack}
        icon={<Icon name={close ? 'x' : 'chevron-left'} size={24} color={color.text} />} />} />
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { gap }]}>{children}</ScrollView>
    {footer && <View style={styles.footer}>{footer}</View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export type AvailabilityView = 'mine' | 'group';

const VIEWS = [{ key: 'mine', label: 'Mine' }, { key: 'group', label: 'Group overlap' }] as const;

export function MineGroupSwitch({ value, onChange }: { value: AvailabilityView; onChange: (next: AvailabilityView) => void }) {
  return <Segmented options={VIEWS} value={value} onChange={onChange} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  content: { paddingHorizontal: inset.screen, paddingTop: space.sm, paddingBottom: space.xl },
  footer: { paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xs, backgroundColor: color.bg,
    borderTopWidth: 1, borderTopColor: color.line },
});
