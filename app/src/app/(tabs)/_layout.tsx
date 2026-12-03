// Figma: 4208:4869 2.1 Home · revised (file 2kbelG2zUMSgjLrSy0YLUF): Home, Discover, +, Activity and Profile.
// The group hub (/groups/[id]) and /bucket are hidden tabs, so they open with the tab bar showing.
// The + is not a screen: it opens the Create sheet (4192:1785) over the current tab. /suggest is now a stack screen.
import { Tabs, router } from 'expo-router';
import type { BottomTabBarButtonProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, View } from 'react-native';
import { FiltersProvider } from '@/features/discovery';
import { color, opacity, radius, size, space, type } from '@/ui/theme';
import { buildPlansHub } from '@/features/plans/hub';
import { usePlansHubQuery, usePlansHubRealtime } from '@/features/plans/usePlansHub';
import { useAuth } from '@/features/auth';
import { Icon, type IconName } from '@/ui/Icon';

const activeTint = color.primary;
// text/tertiary, as on the Figma tab bar (4208:4941)
const inactiveTint = color.textTertiary;

function tabIcon(name: IconName) {
  return function TabIcon({ focused }: { focused: boolean }) {
    return <Icon name={name} size={size.tabBarIcon} color={focused ? activeTint : inactiveTint} />;
  };
}

// The + is a 48 x 36 button with no label (Tab/Create in 4208:4941). It replaces the tab item so React Navigation
// does not squeeze it into the icon slot or draw a label under it; the whole column stays tappable.
function CreateTabButton({ onPress, accessibilityState: _state, style }: BottomTabBarButtonProps) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Create, new plan or new group"
    style={[style, styles.createColumn]}>
    {({ pressed }) => <View style={[styles.plus, pressed && styles.pressed]}>
      <Icon name="plus" size={size.tabIcon} color={color.onPrimary} />
    </View>}
  </Pressable>;
}

// The label's line height is left out so it can grow with the text size setting.
const { lineHeight: _fixed, ...tabLabel } = type.tab;

// With no badge, React Navigation's own label is used ("Activity, tab, 4 of 5").
function activityAccessibilityLabel(badgeCount: number) {
  if (!badgeCount) return undefined;
  return `Activity, ${badgeCount} ${badgeCount === 1 ? 'item needs' : 'items need'} your response`;
}

export default function TabsLayout() {
  const { session } = useAuth();
  const query = usePlansHubQuery();
  usePlansHubRealtime(session?.user.id, query.data);
  // Votes and RSVPs waiting on you are listed in Activity, so the count sits on that item.
  const badgeCount = query.data ? buildPlansHub(query.data).badgeCount : 0;
  return (
    // One set of Activity and Price filters for the Map and List.
    <FiltersProvider>
      <Tabs backBehavior="history" screenOptions={{
        headerShown: false,
        // Cross-fade when switching tabs; drill-ins keep the native stack push.
        animation: 'fade',
        tabBarActiveTintColor: activeTint,
        tabBarInactiveTintColor: inactiveTint,
        tabBarLabelStyle: tabLabel,
        tabBarStyle: { backgroundColor: color.bg, borderTopColor: color.line, paddingTop: space.sm },
        tabBarItemStyle: { gap: space.xs },
      }}>
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('house') }} />
        <Tabs.Screen name="discover" options={{ title: 'Discover', tabBarIcon: tabIcon('compass') }} />
        <Tabs.Screen name="plus" options={{ title: 'Create', tabBarButton: CreateTabButton }}
          listeners={{ tabPress: event => { event.preventDefault(); router.push('/create'); } }} />
        <Tabs.Screen name="activity" options={{
          title: 'Activity',
          tabBarIcon: tabIcon('bell'),
          tabBarBadge: badgeCount || undefined,
          tabBarBadgeStyle: { backgroundColor: color.primary, color: color.onPrimary },
          tabBarAccessibilityLabel: activityAccessibilityLabel(badgeCount),
        }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: tabIcon('user') }} />
        {/* Pushed screens that keep the tab bar (Figma 2.4 Group Hub 4223:5309, 6.4 Bucket List 4223:6286). They have no tab. */}
        <Tabs.Screen name="groups/[id]" options={{ href: null }} />
        <Tabs.Screen name="bucket" options={{ href: null }} />
      </Tabs>
    </FiltersProvider>
  );
}

const styles = StyleSheet.create({
  createColumn: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  // Create button (4208:4941): 48 x 36, 12 pt corners, 0 4 12 -2 rgba(67,29,45,.3).
  plus: { width: size.createButton.width, height: size.createButton.height, borderRadius: radius.md, backgroundColor: color.primary,
    alignItems: 'center', justifyContent: 'center',
    boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 12, spreadDistance: -2, color: 'rgba(67,29,45,0.3)' }] },
  pressed: { opacity: opacity.pressed },
});
