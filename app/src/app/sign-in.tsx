import { Redirect } from 'expo-router';

// The email-code screen is retired: Google is the only sign-in (TEC-159). Old links and direct navigation land on Welcome.
export default function SignIn() {
  return <Redirect href="/welcome" />;
}
