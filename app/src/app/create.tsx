import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { CreateSheet } from '@/features/home/CreateSheet';

// The + sheet. With ?group= (opened inside a group) New plan uses that group; from a tab it asks which one.
export default function CreateRoute() {
  const { group } = useLocalSearchParams<{ group?: string }>();
  const { session } = useAuth();
  if (!session) return null;
  return <CreateSheet userId={session.user.id} groupId={group || undefined} onClose={() => router.back()}
    onNewGroup={() => router.replace('/groups/new')}
    onNewPlan={groupId => router.replace({ pathname: '/round/new', params: { group: groupId } })}
    onPostEvent={() => router.replace('/publish')} />;
}
