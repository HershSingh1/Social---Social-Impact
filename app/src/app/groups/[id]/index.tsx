// 2.4 Group Hub (4223:5309). The frame keeps the tab bar, so it is drawn under the screen (PinnedTabBar).
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useAuth } from '../../../features/auth';
import { GroupHubScreen } from '../../../features/groups';
import { PinnedTabBar } from '../../../features/groups/PinnedTabBar';

export default function GroupRoute() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { session } = useAuth();
  if (!session) return null; // the auth gate keeps signed-out people off this screen
  return <View style={{ flex: 1 }}>
    <GroupHubScreen groupId={id} userId={session.user.id} onOpen={href => router.push(href as never)}
      initialTab={tab}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    <PinnedTabBar createHref={`/create?group=${id}`} current="Home" />
  </View>;
}
