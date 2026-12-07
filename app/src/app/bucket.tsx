import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useAuth } from '@/features/auth';
import { BucketListScreen } from '@/features/bucket/BucketListScreen';
import { PinnedTabBar } from '@/features/groups/PinnedTabBar';

// 6.4 Bucket List (U2, TEC-182). /bucket opens Mine; /bucket?group=… opens that group's list. The frame (4223:6286)
// keeps the tab bar, so it is drawn under the screen (PinnedTabBar).
export default function BucketRoute() {
  const { group } = useLocalSearchParams<{ group?: string }>();
  const { session } = useAuth();
  if (!session) return null;
  return <View style={{ flex: 1 }}>
    <BucketListScreen userId={session.user.id} initialGroupId={group || undefined} />
    <PinnedTabBar current="Profile" />
  </View>;
}
