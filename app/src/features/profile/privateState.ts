// What leaves this phone when someone signs out or deletes their account: the query cache, and everything this app
// keeps in AsyncStorage under its own prefixes (plan, round and pick drafts, saved calendar event ids, nudge and
// "updated" markers, a link waiting for sign-in). Clearing by prefix means a draft key added later is cleared too.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { QueryClient } from '@tanstack/react-query';
import { deleteAccount, signOut } from '../auth/api';

// Per-account flags that hold no private content ("already asked", "onboarding step"). They stay on sign-out so the
// same person is not asked again; deleting the account clears them too.
const FLAGS = ['sidequest.onboarding.', 'sidequest.usernameAsked.', 'sidequest.quizOffered.', 'sidequest.notifications.offered.'];
const isOurs = (key: string) => key.startsWith('sidequest.') || key.startsWith('sidequest:');

export async function clearPrivateState(client: QueryClient, { everything = false } = {}): Promise<void> {
  client.clear();
  try {
    const doomed = (await AsyncStorage.getAllKeys()).filter(key => isOurs(key) && (everything || !FLAGS.some(flag => key.startsWith(flag))));
    if (doomed.length > 0) await AsyncStorage.multiRemove(doomed);
  } catch { /* the next sign-in scopes every read to its own account anyway */ }
}

/** Signs out first; nothing is cleared if that fails, so a retry still has the screen's data. */
export async function signOutAndClear(client: QueryClient): Promise<void> {
  await signOut();
  await clearPrivateState(client);
}

export async function deleteAccountAndClear(client: QueryClient): Promise<void> {
  await deleteAccount();
  await clearPrivateState(client, { everything: true });
}
