import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ErrorState, Loading, Screen } from '../../ui';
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

  if (status === 'loading') return <Loading label="Loading your account…" />;
  if (status === 'error') {
    return <Screen><ErrorState message="Couldn’t load your account. Check your connection and try again." onRetry={refresh} /></Screen>;
  }
  return children(status);
}
