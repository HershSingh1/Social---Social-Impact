import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { SuggestionsScreen } from '@/features/rounds/suggestions/SuggestionsScreen';

// /round/[id]/suggestions: 3.5 Group suggestions (PLAN-4, TEC-168).
export default function SuggestionsRoute() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  return <SuggestionsScreen viewerId={session?.user.id ?? ''} roundId={id} onBack={() => router.back()}
    onChangeTime={() => router.replace(`/round/${id}/best-times` as never)}
    onVoteOpened={() => router.replace(`/round/${id}/vote` as never)} />;
}
