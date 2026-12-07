import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { Label, NavBar, NavIconButton } from '../../ui';
import { color, minTap, space, type } from '../../ui/theme';
import { Icon } from '@/ui/Icon';
import { useReducedMotion } from '@/ui/motion';
import { NavScreen } from './NavScreen';

type Props = {
  step: 1 | 2 | 3;
  title: string;
  subtitle?: string;
  onBack: () => void;
  backLabel?: string;
  /** Only on the interests step: skips it without saving. */
  onSkip?: () => void;
  /** Gap between blocks: 16 on 1.3 and 1.5, 35 on 1.4. */
  gap?: number;
  footer: ReactNode;
  children: ReactNode;
};

/** The step shown before this one, so a frame knows which way to slide in and where its progress line starts. */
export const PreviousStep = createContext<number | null>(null);

const DURATION = 240;

// Moving between steps: the progress line grows or shrinks from the last step's length, and the heading and fields
// slide in from the side the user is heading (right going forward, left going back) as they fade up. The Nav Bar and
// footer stay put. Reduce Motion keeps the fade and drops the slide; the first step shown, and unit tests, don't move.
function useStepMotion(step: number) {
  const from = useContext(PreviousStep);
  const reduced = useReducedMotion();
  const still = from === null || from === step || process.env.NODE_ENV === 'test';
  const [enter] = useState(() => new Animated.Value(still ? 1 : 0));
  const [fill] = useState(() => new Animated.Value((still ? step : from) / 3));
  useEffect(() => {
    if (still) return;
    const easing = Easing.out(Easing.cubic);
    const animation = Animated.parallel([
      Animated.timing(enter, { toValue: 1, duration: DURATION, easing, useNativeDriver: true }),
      // Width can't run on the native driver; it is one small view.
      Animated.timing(fill, { toValue: step / 3, duration: DURATION, easing, useNativeDriver: false }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [still, step, enter, fill]);
  const offset = reduced || still ? 0 : (step > (from ?? 0) ? 32 : -32);
  return {
    content: { opacity: enter, transform: [{ translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] }) }] },
    fillWidth: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
  };
}

// What the three onboarding frames share (Figma 1.3 parity 4322:7934, 1.4 4223:5251, 1.5 4208:4707): the Nav Bar with
// "Step N of 3" and a back arrow, a 4 pt progress line, the title (with a subtitle on step 1) and the footer bar.
export function OnboardingFrame({ step, title, subtitle, onBack, backLabel = 'Back', onSkip, gap, footer, children }: Props) {
  const motion = useStepMotion(step);
  const nav = <NavBar title={`Step ${step} of 3`}
    left={<NavIconButton label={backLabel} onPress={onBack} icon={<Icon name="chevron-left" size={24} color={color.text} />} />}
    right={onSkip && <Pressable accessibilityRole="button" accessibilityLabel="Skip" onPress={onSkip} style={styles.skip}>
      <Label style={styles.skipText}>Skip</Label>
    </Pressable>} />;
  return <NavScreen nav={nav} footer={footer} gap={gap}>
    <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`Step ${step} of 3`}
      accessibilityValue={{ min: 0, max: 3, now: step }}>
      <Animated.View style={[styles.fill, { width: motion.fillWidth }]} />
    </View>
    <Animated.View style={[styles.body, { gap: gap ?? space.lg }, motion.content]}>
      <View style={styles.heading}>
        <Label accessibilityRole="header" style={type.title1}>{title}</Label>
        {subtitle ? <Label style={styles.secondary}>{subtitle}</Label> : null}
      </View>
      {children}
    </Animated.View>
  </NavScreen>;
}

// 4 pt line with 2 pt ends on the Progress component (4322:7934).
const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, backgroundColor: color.muted, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: color.primary },
  body: { flexGrow: 1 },
  heading: { gap: space.sm },
  secondary: { color: color.textSecondary },
  skip: { minHeight: minTap, minWidth: minTap, alignItems: 'flex-end', justifyContent: 'center', paddingRight: space.sm },
  skipText: { ...type.subhead, color: color.textSecondary },
});
