import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { Label } from '../../ui';
import { color, minTap, size, space, type } from '../../ui/theme';

/** Back on the plan screens, which have no header of their own. `toHome` goes to Home even when the stack has history. */
export function PlanBackBar({ toHome = false }: { toHome?: boolean }) {
  const label = toHome ? 'Home' : 'Back';
  return <Pressable accessibilityRole="button" accessibilityLabel={toHome ? 'Back to Home' : 'Back'} style={styles.back}
    onPress={() => (!toHome && router.canGoBack() ? router.back() : router.replace('/'))}>
    <Feather name="chevron-left" size={size.tabIcon} color={color.text} />
    <Label style={styles.label}>{label}</Label>
  </Pressable>;
}

const styles = StyleSheet.create({
  back: { minHeight: minTap, minWidth: minTap, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.xs },
  label: { ...type.body, color: color.text },
});
