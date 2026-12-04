import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet } from 'react-native';
import { color, opacity, radius, size } from './theme';
import { useReducedMotion } from './motion';

// Toggle (all 58 instances on Drafts · Claude, e.g. 4208:4745): 51 x 31 track, 16 pt corner, fill/primary when on and
// bg/strong when off. The knob is a 27 pt white circle inset 2 pt with one drop shadow (0 2 4 rgba(0,0,0,.15)).
// It replaces the native Switch, which iOS 26 draws as a wider capsule.
const { width, height, knob, inset } = size.toggle;
const TRAVEL = width - knob - inset * 2;
// The track is 31 pt tall; hitSlop adds 7 pt above and below so the touch target is 45 pt. The width is already 51.
const HIT_SLOP = { top: 7, bottom: 7, left: 0, right: 0 };

type ToggleProps = {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  accessibilityLabel: string;
  testID?: string;
};

export function Toggle({ value, onValueChange, disabled = false, accessibilityLabel, testID }: ToggleProps) {
  const [progress] = useState(() => new Animated.Value(value ? 1 : 0));
  // Reduce Motion and unit tests move the knob straight to its end state.
  const instant = useReducedMotion() || process.env.NODE_ENV === 'test';
  useEffect(() => {
    if (instant) { progress.setValue(value ? 1 : 0); return; }
    const animation = Animated.timing(progress, { toValue: value ? 1 : 0, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [value, instant, progress]);
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [0, TRAVEL] });
  return <Pressable accessibilityRole="switch" accessibilityLabel={accessibilityLabel} accessibilityState={{ checked: value, disabled }}
    disabled={disabled} hitSlop={HIT_SLOP} testID={testID} onPress={() => onValueChange(!value)}
    style={[styles.track, value ? styles.on : styles.off, disabled && styles.disabled]}>
    <Animated.View style={[styles.knob, { transform: [{ translateX }] }]} />
  </Pressable>;
}

const styles = StyleSheet.create({
  track: { width, height, borderRadius: radius.toggle, padding: inset, justifyContent: 'center' },
  on: { backgroundColor: color.primary },
  off: { backgroundColor: color.strong },
  knob: { width: knob, height: knob, borderRadius: knob / 2, backgroundColor: color.onPrimary,
    boxShadow: [{ offsetX: 0, offsetY: 2, blurRadius: 4, color: 'rgba(0,0,0,0.15)' }] },
  disabled: { opacity: opacity.disabled },
});
