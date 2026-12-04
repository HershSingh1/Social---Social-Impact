import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Label, NavBar, NavIconButton } from '../../ui';
import { color, minTap, space, type } from '../../ui/theme';
import { Icon } from '@/ui/Icon';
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

// What the three onboarding frames share (Figma 1.3 parity 4322:7934, 1.4 4223:5251, 1.5 4208:4707): the Nav Bar with
// "Step N of 3" and a back arrow, a 4 pt progress line, the title (with a subtitle on step 1) and the footer bar.
export function OnboardingFrame({ step, title, subtitle, onBack, backLabel = 'Back', onSkip, gap, footer, children }: Props) {
  const nav = <NavBar title={`Step ${step} of 3`}
    left={<NavIconButton label={backLabel} onPress={onBack} icon={<Icon name="chevron-left" size={24} color={color.text} />} />}
    right={onSkip && <Pressable accessibilityRole="button" accessibilityLabel="Skip" onPress={onSkip} style={styles.skip}>
      <Label style={styles.skipText}>Skip</Label>
    </Pressable>} />;
  return <NavScreen nav={nav} footer={footer} gap={gap}>
    <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`Step ${step} of 3`}
      accessibilityValue={{ min: 0, max: 3, now: step }}>
      <View style={[styles.fill, { width: `${(step / 3) * 100}%` }]} />
    </View>
    <View style={styles.heading}>
      <Label accessibilityRole="header" style={type.title1}>{title}</Label>
      {subtitle ? <Label style={styles.secondary}>{subtitle}</Label> : null}
    </View>
    {children}
  </NavScreen>;
}

// 4 pt line with 2 pt ends on the Progress component (4322:7934).
const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, backgroundColor: color.muted, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: color.primary },
  heading: { gap: space.sm },
  secondary: { color: color.textSecondary },
  skip: { minHeight: minTap, minWidth: minTap, alignItems: 'flex-end', justifyContent: 'center', paddingRight: space.sm },
  skipText: { ...type.subhead, color: color.textSecondary },
});
