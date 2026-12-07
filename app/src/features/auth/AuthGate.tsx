import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { ErrorState, Label, Screen } from '../../ui';
import { color, screenGradient, space, type } from '../../ui/theme';
import { savePendingLink, takePendingLink, useAuth, type AuthStatus } from './AuthProvider';
import { takeQuizOffer } from '../quiz/offer';
import { takeUsernamePrompt } from './onboarding';

const AUTH_ROUTES = new Set(['welcome', 'sign-in', 'profile-setup', 'auth']);

/** Turns `sidequest://join?code=K7Q2MX` into `/join?code=K7Q2MX`; null for the auth screens and the home link. */
export function linkToPath(url: string): string | null {
  const { path, queryParams } = Linking.parse(url);
  const clean = (path ?? '').replace(/^\/+|\/+$/g, '');
  if (!clean || AUTH_ROUTES.has(clean.split('/')[0])) return null;
  const query = new URLSearchParams(
    Object.entries(queryParams ?? {}).flatMap(([key, value]) => typeof value === 'string' ? [[key, value]] : []),
  ).toString();
  return `/${clean}${query ? `?${query}` : ''}`;
}

type Props = { children: (status: Exclude<AuthStatus, 'loading' | 'error'>) => ReactNode };

export function AuthGate({ children }: Props) {
  const { status, session, onboarding, refresh } = useAuth();
  const url = Linking.useLinkingURL();

  // A link opened before sign-in is kept and opened once the profile is set up (D1).
  useEffect(() => {
    if (!url || status === 'ready' || status === 'loading') return;
    const path = linkToPath(url);
    if (path) void savePendingLink(path);
  }, [url, status]);

  // On the step into `ready` the guards have already moved off the auth screens; open the kept link, if any. Until
  // this has looked, and whenever it opened a link, the username prompt and the quiz offer wait: the link goes first,
  // and the prompts stay unused for the next launch rather than covering it.
  const userId = session?.user.id;
  const previous = useRef(status);
  const [link, setLink] = useState<{ userId: string; resumed: boolean }>();
  useEffect(() => {
    const was = previous.current;
    previous.current = status;
    if (status !== 'ready' || was === 'ready' || !userId) return;
    void (was === 'loading' ? Promise.resolve(null) : takePendingLink()).then(path => {
      if (path) router.push(path as never);
      setLink({ userId, resumed: Boolean(path) });
    });
  }, [status, userId]);
  const promptsFree = link?.userId === userId && !link?.resumed;

  // People who signed up before usernames are asked once, gently: a modal with Not now, never a block.
  const needsUsername = status === 'ready' && onboarding.needsUsername && promptsFree;
  useEffect(() => {
    if (!userId || !needsUsername) return;
    void takeUsernamePrompt(userId).then(first => { if (first) router.push('/username' as never); });
  }, [userId, needsUsername]);

  // The activity quiz is offered once, after the steps and never over the username prompt (P1-06). Skip is always there.
  const offerQuiz = status === 'ready' && onboarding.step === 'done' && !onboarding.needsUsername && promptsFree;
  useEffect(() => {
    if (!userId || !offerQuiz) return;
    void takeQuizOffer(userId).then(first => { if (first) router.push('/quiz' as never); });
  }, [userId, offerQuiz]);

  if (status === 'loading') return <Launch />;
  if (status === 'error') {
    return <Screen><ErrorState message="Couldn’t load your account. Check your connection and try again." onRetry={refresh} /></Screen>;
  }
  return children(status);
}

/** While the session loads: the Figo wordmark on the app background, not a line of status text (F37). Screen readers
 * still hear what is happening. There is no launch frame in Figma yet, so this keeps to the type and color tokens. */
function Launch() {
  return <View style={styles.launch} accessible accessibilityLabel="Loading your account" accessibilityState={{ busy: true }}>
    <Label style={styles.wordmark}>Figo</Label>
    <ActivityIndicator color={color.primary} />
  </View>;
}

const styles = StyleSheet.create({
  launch: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, backgroundColor: color.bg,
    experimental_backgroundImage: screenGradient },
  wordmark: { ...type.display, color: color.primary },
});
