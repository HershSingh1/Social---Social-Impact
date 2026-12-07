import { Redirect } from 'expo-router';

// The Calendar page became part of Calendar & notifications (4169:491).
export default function CalendarSettingsRoute() {
  return <Redirect href="/notification-settings" />;
}
