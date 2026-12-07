import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '@/features/auth';
import { BestTimesScreen } from './BestTimesScreen';
import { MarkAvailabilityScreen } from './MarkAvailabilityScreen';
import type { AvailabilityView } from './RoundFrame';
import { useToast } from '@/ui';

export function AvailabilityRoute({ initial }: { initial: AvailabilityView }) {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const [view, setView] = useState(initial);
  const { message, show } = useToast();
  if (!session) return null;
  const props = { viewerId: session.user.id, roundId: id, onBack: () => router.back() };

  // Keep Mine mounted so changing tabs preserves unsaved marks and their retry key.
  return <>
    <View style={{ flex: 1, display: view === 'mine' ? 'flex' : 'none' }}>
      <MarkAvailabilityScreen {...props} onShowGroup={() => setView('group')}
        onSaved={() => { show('Availability saved'); setView('group'); }} />
    </View>
    {view === 'group' && <BestTimesScreen {...props} notice={message} onShowMine={() => setView('mine')}
      onCommitted={() => router.replace(`/round/${id}/suggestions`)} />}
  </>;
}
