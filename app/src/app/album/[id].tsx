import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { AlbumScreen } from '@/features/album/AlbumScreen';

export default function AlbumRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  if (!session) return null; // the auth gate keeps signed-out people off this screen
  return <AlbumScreen planId={id} userId={session.user.id} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}
