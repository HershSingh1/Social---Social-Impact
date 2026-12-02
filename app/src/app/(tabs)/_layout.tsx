// Figma: 4208:4869 2.1 Home · revised (file 2kbelG2zUMSgjLrSy0YLUF): Home, Discover, +, Activity and Profile.
// The + is not a screen: it opens the Create sheet (4192:1785) over the current tab. /suggest is now a stack screen.
import Feather from '@expo/vector-icons/Feather';
import { Tabs, router } from 'expo-router';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { FiltersProvider } from '@/features/discovery';
import { color, radius, size, space, type } from '@/ui/theme';
import { buildPlansHub } from '@/features/plans/hub';
import { usePlansHubQuery, usePlansHubRealtime } from '@/features/plans/usePlansHub';
import { useAuth } from '@/features/auth';

const activeTint = color.primary;
const inactiveTint = color.textSecondary;

function tabIcon(name: ComponentProps<typeof Feather>['name']) {
  return function TabIcon({ focused }: { focused: boolean }) {
    return <Feather name={name} size={size.tabIcon} color={focused ? activeTint : inactiveTint} />;
  };
}

function PlusIcon() {
  return <View style={styles.plus}><Feather name="plus" size={size.tabIcon} color={color.onPrimary} /></View>;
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
      <Tabs screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: activeTint,
        tabBarInactiveTintColor: inactiveTint,
        tabBarLabelStyle: tabLabel,
        tabBarStyle: { backgroundColor: color.bg, borderTopColor: color.line },
      }}>
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
        <Tabs.Screen name="discover" options={{ title: 'Discover', tabBarIcon: tabIcon('compass') }} />
        <Tabs.Screen name="plus" options={{ title: 'Create', tabBarIcon: PlusIcon, tabBarShowLabel: false,
          tabBarAccessibilityLabel: 'Create, new plan or new group' }}
          listeners={{ tabPress: event => { event.preventDefault(); router.push('/create'); } }} />
        <Tabs.Screen name="activity" options={{
          title: 'Activity',
          tabBarIcon: tabIcon('bell'),
          tabBarBadge: badgeCount || undefined,
          tabBarBadgeStyle: { backgroundColor: color.primary, color: color.onPrimary },
          tabBarAccessibilityLabel: activityAccessibilityLabel(badgeCount),
        }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: tabIcon('user') }} />
      </Tabs>
    </FiltersProvider>
  );
}

const styles = StyleSheet.create({
  plus: { backgroundColor: color.primary, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.xs },
});
