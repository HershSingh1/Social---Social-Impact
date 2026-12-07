// The tab bar as Figma draws it on pushed screens: 2.4 Group Hub (4223:5309, 4192:3259, 4192:3524) and 6.4 Bucket List
// (4223:6286). The hub and /bucket are root stack screens, so they sit above the tabs and cannot show the real bar.
// Nesting them inside the tab navigator pushed a second tab navigator onto the stack, which doubled the screens' realtime
// subscriptions. This bar draws the same five items (same icons, labels and sizes as `(tabs)/_layout.tsx`) and takes the
// person back to a tab. The tab the screen belongs to is highlighted: Home on the hub (4332:8029), Profile on the bucket list.
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Label } from '../../ui';
import { Icon, type IconName } from '@/ui/Icon';
import { color, opacity, radius, size, space, type } from '../../ui/theme';
import { useAuth } from '../auth';
import { buildPlansHub } from '../plans/hub';
import { usePlansHubQuery } from '../plans/usePlansHub';

// The native tab bar is 49 pt plus the bottom inset tall. Measured on an iPhone 17 (874 pt tall) its icon centres are 31 pt
// under the bar's top edge and the + 30 pt, with the label 16 pt below the icon centre. The offsets below put ours there;
// they are measured, not derived from react-navigation's own padding, which the native bar absorbs into its fixed height.
const TABBAR_HEIGHT = 49;
const ICON_TOP = 19; // bar top to the top of a 24 pt icon
const PLUS_TOP = 12; // bar top to the top of the 36 pt + button
// Phones without a home indicator have no inset and a bar of 49 pt, where the same offsets would push the label out.
const COMPACT_ICON_TOP = 5;
const COMPACT_PLUS_TOP = 6;

const ITEMS: { label: string; icon: IconName; href: string }[] = [
  { label: 'Home', icon: 'house', href: '/' },
  { label: 'Discover', icon: 'compass', href: '/discover' },
  { label: 'Activity', icon: 'bell', href: '/activity' },
  { label: 'Profile', icon: 'user', href: '/profile' },
];

/** `createHref` is where + goes; on a group's hub it names the group so the Create sheet starts with it. */
export function PinnedTabBar({ createHref = '/create', current }: { createHref?: string; current?: 'Home' | 'Profile' }) {
  const insets = useSafeAreaInsets();
  const tall = insets.bottom > 0;
  const { session } = useAuth();
  const hub = usePlansHubQuery();
  const badge = session && hub.data ? buildPlansHub(hub.data).badgeCount : 0;
  const open = (href: string) => () => { router.navigate(href as Href); };
  const item = ({ label, icon, href }: (typeof ITEMS)[number]) => {
    const spoken = label === 'Activity' && badge
      ? `Activity, ${badge} ${badge === 1 ? 'item needs' : 'items need'} your response` : label;
    const tint = label === current ? color.primary : color.textTertiary;
    return <Pressable key={label} accessibilityRole="button" accessibilityLabel={spoken} accessibilityState={{ selected: label === current }}
      onPress={open(href)}
      style={({ pressed }) => [styles.item, { paddingTop: tall ? ICON_TOP : COMPACT_ICON_TOP }, pressed && styles.pressed]}>
      <View style={styles.iconBox}>
        <Icon name={icon} size={size.tabBarIcon} color={tint} />
        {label === 'Activity' && badge > 0 && <View style={styles.badge}><Label style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Label></View>}
      </View>
      <Label style={[styles.label, { color: tint }]} maxFontSizeMultiplier={1.3}>{label}</Label>
    </Pressable>;
  };
  return <View style={[styles.bar, { height: TABBAR_HEIGHT + insets.bottom }]}>
    {item(ITEMS[0])}
    {item(ITEMS[1])}
    <Pressable accessibilityRole="button" accessibilityLabel="Create, new plan or new group" onPress={() => { router.push(createHref as Href); }}
      style={[styles.create, { paddingTop: tall ? PLUS_TOP : COMPACT_PLUS_TOP }]}>
      {({ pressed }) => <View style={[styles.plus, pressed && styles.pressed]}>
        <Icon name="plus" size={size.tabIcon} color={color.onPrimary} />
      </View>}
    </Pressable>
    {item(ITEMS[2])}
    {item(ITEMS[3])}
  </View>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: color.bg, borderTopWidth: 1, borderTopColor: color.line },
  item: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', gap: space.xs },
  iconBox: { width: size.tabBarIcon, height: size.tabBarIcon, alignItems: 'center', justifyContent: 'center' },
  create: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  pressed: { opacity: opacity.pressed },
  // Raised 6 pt: the native bar's label centre is 6 pt higher than icon box + 4 pt gap puts it (measured on iPhone 17).
  label: { ...type.tab, color: color.textTertiary, marginTop: -6 },
  plus: { width: size.createButton.width, height: size.createButton.height, borderRadius: radius.md, backgroundColor: color.primary,
    alignItems: 'center', justifyContent: 'center',
    boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 12, spreadDistance: -2, color: 'rgba(67,29,45,0.3)' }] },
  badge: { position: 'absolute', top: 0, right: -4, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4,
    backgroundColor: color.primary, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...type.tab, color: color.onPrimary, lineHeight: 14 },
});
