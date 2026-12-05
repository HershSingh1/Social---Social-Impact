import { useAuth } from '@/features/auth';
import { ProfileScreen } from '@/features/profile';

// Profile tab: 6.3 My Profile (4223:6224). The gear opens Settings.
export default function ProfileTab() {
  const { session } = useAuth();
  if (!session) return null;
  return <ProfileScreen userId={session.user.id} />;
}
