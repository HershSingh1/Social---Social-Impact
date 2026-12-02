import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../../features/auth';
import { GroupLobbyScreen } from '../../../features/groups';

export default function GroupLobbyRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  if (!session) return null; // the auth gate keeps signed-out people off this screen
  return <GroupLobbyScreen groupId={id} userId={session.user.id}
    onStartPlan={() => router.push({ pathname: '/round/new', params: { group: id } })}
    onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/groups/[id]', params: { id } }))} />;
}
