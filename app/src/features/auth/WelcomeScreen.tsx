import { StyleSheet, View } from 'react-native';
import { Button, Label, Screen } from '../../ui';
import { color, space, type } from '../../ui/theme';
import { signInWithGoogle } from './api';
import { Wordmark } from './Wordmark';

// Figma: 1.1 Welcome 4223:5156 (splash 4223:5138; file 2kbelG2zUMSgjLrSy0YLUF). The wordmark, the tagline and the Google
// button sit centered with 24 pt between them; the frame has no hero photo. Google is the only way in (handoff "Design and
// access"): no email code, and joining with a code is the last onboarding step instead of a button here. As in the frame,
// there is no Terms line. A cancelled Google sheet stays here quietly; an error shows under the button (4191:1656).
export function WelcomeScreen() {
  return <Screen tinted>
    <View style={styles.center}>
      <View style={styles.intro}>
        <Wordmark />
        <Label style={styles.tagline}>Find something to do, a time that works, and people to do it with.</Label>
      </View>
      <Button label="Continue with Google" errorMessage="Couldn’t sign in with Google. Try again."
        onPress={async () => { await signInWithGoogle(); }} />
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', gap: space.xl },
  intro: { alignItems: 'center', gap: space.lg, paddingHorizontal: space.sm },
  tagline: { ...type.body, color: color.textSecondary, textAlign: 'center' },
});
