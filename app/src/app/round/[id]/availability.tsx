import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { MarkAvailabilityScreen } from '@/features/rounds/availability';

export default function AvailabilityRoute() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  return <MarkAvailabilityScreen viewerId={session?.user.id ?? ''} roundId={id} onBack={() => router.back()}
    onShowGroup={() => router.replace(`/round/${id}/best-times` as never)} />;
}
