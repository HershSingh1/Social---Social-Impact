import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { PlanEntry } from '@/features/rounds/plan/PlanEntry';

export default function PlanRoute() {
  const { id, sent } = useLocalSearchParams<{ id: string; sent?: string }>();
  const { session } = useAuth();
  if (!session) return null;
  return <PlanEntry planId={id} viewerId={session.user.id} justSent={sent === '1'} />;
}
