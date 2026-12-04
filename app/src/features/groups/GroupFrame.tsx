// Screen frame for the group screens: a NavBar outside the scroll, the content, and an optional footer bar
// (Figma nav bar 52 pt, content padding 8/20/24/20 and footer 12/20/4/20 in 4322:7564, 4322:7619, 4322:7724).
// Same chrome as ui `Screen`, which has no slot for a nav bar yet.
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { NavBar, NavIconButton } from '@/ui';
import { Icon, type IconName } from '@/ui/Icon';
import { color, inset, screenGradient, space } from '@/ui/theme';

type Props = {
  title: string; subtitle?: string; left?: ReactNode; right?: ReactNode;
  footer?: ReactNode; children: ReactNode;
  /** Gap between content blocks; 16 unless a frame says otherwise (2.4 Group hub uses 14). */
  /** Makes the title and member count a link, as on the hub where it opens the lobby. */
  onTitlePress?: () => void;
  titleHint?: string;
  gap?: number;
  /** Screens drawn above the tab bar leave the bottom inset to it. */
  edges?: readonly Edge[];
};

export function GroupFrame({ title, subtitle, left, right, footer, children, gap = space.lg, edges, onTitlePress, titleHint }: Props) {
  return <SafeAreaView style={styles.screen} edges={edges}>
    <NavBar title={title} subtitle={subtitle} left={left} right={right} onTitlePress={onTitlePress} titleHint={titleHint} />
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { gap }]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      {footer && <View style={styles.footer}>{footer}</View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

/** A 24 pt icon in the 40 pt nav button. */
export function NavIcon({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return <NavIconButton label={label} onPress={onPress} icon={<Icon name={icon} size={24} color={color.text} />} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  flex: { flex: 1 },
  content: { paddingHorizontal: inset.screen, paddingTop: space.sm, paddingBottom: space.xl, flexGrow: 1 },
  footer: { paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xs, backgroundColor: color.bg,
    borderTopWidth: 1, borderTopColor: color.line },
});
