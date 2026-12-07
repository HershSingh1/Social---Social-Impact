import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { RoundQuizScreen } from '@/features/rounds/quiz/RoundQuizScreen';

// /round/[id]/quiz: the round's own activity quiz (PLAN-2, TEC-164).
export default function RoundQuizRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  if (!session) return null;
  return <RoundQuizScreen userId={session.user.id} roundId={id} onClose={() => router.back()}
    onAvailability={() => router.replace(`/round/${id}/availability`)} onBack={groupId => router.replace(`/groups/${groupId}`)} />;
}
