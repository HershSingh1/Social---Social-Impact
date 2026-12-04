import { router } from 'expo-router';
import { useAuth } from '@/features/auth';
import { NewGroupScreen } from '@/features/groups';

// 2.2 New group (4322:7619) is a full screen. After create, 2.2b shows the code and View group opens the group lobby.
export default function NewGroupRoute() {
  const { session } = useAuth();
  if (!session) return null; // the auth gate keeps signed-out people off this screen
  return <NewGroupScreen userId={session.user.id} onClose={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}
    onViewGroup={groupId => router.replace({ pathname: '/groups/[id]/lobby', params: { id: groupId } })} />;
}
