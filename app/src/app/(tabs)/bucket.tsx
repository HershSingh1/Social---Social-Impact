import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { BucketListScreen } from '@/features/bucket/BucketListScreen';

// 6.4 Bucket List (U2, TEC-182). /bucket opens Mine; /bucket?group=… opens that group's list.
export default function BucketRoute() {
  const { group } = useLocalSearchParams<{ group?: string }>();
  const { session } = useAuth();
  if (!session) return null;
  return <BucketListScreen userId={session.user.id} initialGroupId={group || undefined} />;
}
