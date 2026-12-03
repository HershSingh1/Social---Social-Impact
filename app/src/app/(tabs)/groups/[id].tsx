// 2.4 Group Hub (4223:5309). It lives under (tabs) as a hidden tab so the tab bar stays visible, as in the frame.
import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../../features/auth';
import { GroupHubScreen } from '../../../features/groups';

export default function GroupRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  if (!session) return null; // the auth gate keeps signed-out people off this screen
  return <GroupHubScreen groupId={id} userId={session.user.id} onOpen={href => router.push(href as never)}
    onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}
