import { router } from 'expo-router';
import { useAuth } from '@/features/auth';
import { NewGroupScreen } from '@/features/groups';

// 2.2 New group (4322:7619) is a full screen. After create it skips 2.2b and opens the group hub on its Lobby tab (2.3).
export default function NewGroupRoute() {
  const { session } = useAuth();
  if (!session) return null; // the auth gate keeps signed-out people off this screen
  return <NewGroupScreen userId={session.user.id} onClose={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}
    onViewGroup={groupId => router.replace({ pathname: '/groups/[id]', params: { id: groupId, tab: 'lobby' } })} />;
}
