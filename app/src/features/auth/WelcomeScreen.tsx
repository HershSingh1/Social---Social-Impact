import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Image, StyleSheet, View } from 'react-native';
import { Button, Label, Screen } from '../../ui';
import { color, radius, size, space, type } from '../../ui/theme';
import { signInWithGoogle } from './api';

// Figma: 4223:5156 1.1 Welcome (splash 4223:5138; file 2kbelG2zUMSgjLrSy0YLUF). Google is the only way in (handoff
// "Design and access"): no email code, and joining with a code is the last onboarding step instead of a button here.
// The Figo wordmark and the hero-less layout of the frame are not ported yet (no wordmark asset in the app).
// A cancelled Google sheet stays here quietly; an error shows under the button (4191:1656).
export function WelcomeScreen() {
  return <Screen tinted>
    <Image source={require('../../../assets/welcome.jpg')} style={styles.hero} accessible={false} />
    <View style={styles.intro}>
      <View style={styles.logo} accessible={false} importantForAccessibility="no-hide-descendants">
        <MaterialCommunityIcons name="star-four-points-outline" size={size.tabIcon} color={color.onPrimary} />
        <View style={styles.logoDot} />
      </View>
      <Label accessibilityRole="header" style={[type.display, styles.center]}>Sidequest</Label>
      <Label style={[styles.secondary, styles.center]}>Find something to do, a time that works, and people to do it with.</Label>
    </View>
    <View style={styles.actions}>
      <Button label="Continue with Google" errorMessage="Couldn’t sign in with Google. Try again."
        onPress={async () => { await signInWithGoogle(); }} />
      <Label style={[styles.caption, styles.center]}>By continuing you agree to the Terms and Privacy Policy.</Label>
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  hero: { width: '100%', aspectRatio: 350 / 330, borderRadius: radius.xl + 4 },
  intro: { alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm },
  logo: { width: size.avatar.md + space.sm, height: size.avatar.md + space.sm, borderRadius: radius.lg - space.xs,
    backgroundColor: color.primary, alignItems: 'center', justifyContent: 'center' },
  logoDot: { position: 'absolute', top: space.xs, right: space.xs, width: space.sm, height: space.sm,
    borderRadius: space.xs, backgroundColor: color.orange },
  center: { textAlign: 'center' },
  secondary: { color: color.textSecondary },
  actions: { gap: space.md, marginTop: 'auto' },
  caption: { ...type.caption, color: color.textSecondary },
});
