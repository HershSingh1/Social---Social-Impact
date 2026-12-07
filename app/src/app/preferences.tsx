import { Redirect } from 'expo-router';

// Settings dropped this page (4170:1141 has no row for it). Old links land on Settings.
export default function RemovedSettingsRoute() {
  return <Redirect href="/settings" />;
}
