// Figma: Overlay/Toast in Lobby → Remind Sam (4192:3149): 12 x 16 padding, 10 pt gap, 14 pt corners, #431d2d fill,
// an 18 pt check and Inter Medium 13 white text. It fades in and rises 8 pt (Reduce Motion: it just appears).
// Screen readers hear it as a polite alert. It floats just above its container (a footer bar, or a dock at the bottom of
// the screen) so showing it never moves the page under the person's finger (F33).
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, Text } from 'react-native';
import { useReducedMotion } from './motion';
import { color, space, type } from './theme';

const TOAST_MS = 3000;

/** Holds a message for `ms`, then clears it. Calling `show` again restarts the timer. */
export function useToast(ms = TOAST_MS) {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), ms);
    return () => clearTimeout(timer);
  }, [message, ms]);
  return { message, show: setMessage };
}

export function Toast({ message, icon }: { message: string | null; icon?: ReactNode }) {
  const instant = useReducedMotion() || process.env.NODE_ENV === 'test';
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!message) return;
    if (instant) { progress.setValue(1); return; }
    progress.setValue(0);
    const animation = Animated.timing(progress, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [message, instant, progress]);
  if (!message) return null;
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return <Animated.View accessible accessibilityRole="alert" accessibilityLiveRegion="polite" accessibilityLabel={message}
    style={[styles.toast, { opacity: progress, transform: [{ translateY }] }]}>
    {icon}
    <Text style={styles.text}>{message}</Text>
  </Animated.View>;
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', bottom: '100%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.lg, paddingVertical: space.md,
    borderRadius: 14, backgroundColor: color.primary, maxWidth: '100%', marginBottom: space.sm,
    boxShadow: [{ offsetX: 0, offsetY: 8, blurRadius: 24, color: 'rgba(66,28,46,0.09)' }, { offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(66,28,46,0.05)' }] },
  text: { ...type.subhead, color: color.onPrimary, flexShrink: 1 },
});
