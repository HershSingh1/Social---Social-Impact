// The tab bar as Figma draws it on pushed screens: 2.4 Group Hub (4223:5309, 4192:3259, 4192:3524) and 6.4 Bucket List
// (4223:6286). The hub and /bucket are root stack screens, so they sit above the tabs and cannot show the real bar.
// Nesting them inside the tab navigator pushed a second tab navigator onto the stack, which doubled the screens' realtime
// subscriptions. This bar draws the same five items (same icons, labels and sizes as `(tabs)/_layout.tsx`) and takes the
// person back to a tab; no tab is selected, as in the frames.
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Label } from '../../ui';
import { Icon, type IconName } from '@/ui/Icon';
import { color, opacity, radius, size, space, type } from '../../ui/theme';
import { useAuth } from '../auth';
import { buildPlansHub } from '../plans/hub';
import { usePlansHubQuery } from '../plans/usePlansHub';

// The native tab bar is 49 pt plus the bottom inset tall with 8 pt above its items (tabBarStyle in `(tabs)/_layout.tsx`);
// each item has 5 pt padding and a 31 x 28 icon box, and the label sits 4 pt under it (react-navigation BottomTabItem).
const TABBAR_HEIGHT = 49;

const ITEMS: { label: string; icon: IconName; href: string }[] = [
  { label: 'Home', icon: 'house', href: '/' },
  { label: 'Discover', icon: 'compass', href: '/discover' },
  { label: 'Activity', icon: 'bell', href: '/activity' },
  { label: 'Profile', icon: 'user', href: '/profile' },
];

/** `createHref` is where + goes; on a group's hub it names the group so the Create sheet starts with it. */
export function PinnedTabBar({ createHref = '/create' }: { createHref?: string }) {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const hub = usePlansHubQuery();
  const badge = session && hub.data ? buildPlansHub(hub.data).badgeCount : 0;
  const open = (href: string) => () => { router.navigate(href as Href); };
  const item = ({ label, icon, href }: (typeof ITEMS)[number]) => {
    const spoken = label === 'Activity' && badge
      ? `Activity, ${badge} ${badge === 1 ? 'item needs' : 'items need'} your response` : label;
    return <Pressable key={label} accessibilityRole="button" accessibilityLabel={spoken} onPress={open(href)}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
      <View style={styles.iconBox}>
        <Icon name={icon} size={size.tabBarIcon} color={color.textTertiary} />
        {label === 'Activity' && badge > 0 && <View style={styles.badge}><Label style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Label></View>}
      </View>
      <Label style={styles.label} maxFontSizeMultiplier={1.3}>{label}</Label>
    </Pressable>;
  };
  return <View style={[styles.bar, { height: TABBAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]}>
    {item(ITEMS[0])}
    {item(ITEMS[1])}
    <Pressable accessibilityRole="button" accessibilityLabel="Create, new plan or new group" onPress={() => { router.push(createHref as Href); }}
      style={styles.create}>
      {({ pressed }) => <View style={[styles.plus, pressed && styles.pressed]}>
        <Icon name="plus" size={size.tabIcon} color={color.onPrimary} />
      </View>}
    </Pressable>
    {item(ITEMS[2])}
    {item(ITEMS[3])}
  </View>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', paddingTop: space.sm, backgroundColor: color.bg, borderTopWidth: 1, borderTopColor: color.line },
  item: { flex: 1, padding: 5, alignItems: 'center', justifyContent: 'flex-start', gap: space.xs },
  iconBox: { width: 31, height: 28, alignItems: 'center', justifyContent: 'center' },
  create: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  pressed: { opacity: opacity.pressed },
  label: { ...type.tab, color: color.textTertiary },
  plus: { width: size.createButton.width, height: size.createButton.height, borderRadius: radius.md, backgroundColor: color.primary,
    alignItems: 'center', justifyContent: 'center',
    boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 12, spreadDistance: -2, color: 'rgba(67,29,45,0.3)' }] },
  badge: { position: 'absolute', top: 0, right: -4, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4,
    backgroundColor: color.primary, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...type.tab, color: color.onPrimary, lineHeight: 14 },
});
