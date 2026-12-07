import { useAuth } from '@/features/auth';
import { CalendarNotificationsScreen } from '@/features/notifications';

// Calendar & notifications (4169:491). Opened from Settings and from the gear on Activity.
export default function CalendarNotificationsRoute() {
  const { session } = useAuth();
  if (!session) return null;
  return <CalendarNotificationsScreen userId={session.user.id} />;
}
