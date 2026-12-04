// A screen with a NavBar pinned above the scrolling content and an optional footer bar under it, as on the Figma
// frames with a Nav Bar (1.3 Profile Setup 4322:7934, 6.2 Album 4208:5370, 6.4 Bucket List 4223:6286, Settings 4170:1141).
// Content padding is 8 / 20 / 24 / 20 and the gap between blocks is 12 or 16 depending on the frame.
// `Screen` in the shared UI has no header slot yet; this can move there once it does.
import type { ReactElement, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { color, inset, screenGradient, space } from '../../ui/theme';

type Props = {
  nav: ReactNode;
  footer?: ReactNode;
  gap?: number;
  refreshControl?: ReactElement<RefreshControlProps>;
  /** Safe-area edges to pad. A screen above a pinned tab bar leaves `bottom` out, because the bar owns that inset. */
  edges?: readonly Edge[];
  children: ReactNode;
};

export function NavScreen({ nav, footer, gap = space.lg, refreshControl, edges, children }: Props) {
  return <SafeAreaView style={styles.screen} edges={edges}>
    {nav}
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { gap }]} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
        {children}
      </ScrollView>
      {footer && <View style={styles.footer}>{footer}</View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  flex: { flex: 1 },
  content: { paddingHorizontal: inset.screen, paddingTop: space.sm, paddingBottom: space.xl, flexGrow: 1 },
  // 12 / 20 / 4 / 20 with a line above (Footer on 1.3, 4322:7934).
  footer: { paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xs, backgroundColor: color.bg,
    borderTopWidth: 1, borderTopColor: color.line },
});
