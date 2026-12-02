import { beforeEach, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import { clearPrivateState, deleteAccountAndClear, signOutAndClear } from '../privateState';

const mockSignOut = jest.fn<() => Promise<void>>();
const mockDelete = jest.fn<() => Promise<void>>();
jest.mock('../../auth/api', () => ({ signOut: () => mockSignOut(), deleteAccount: () => mockDelete() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use import
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const DRAFTS = ['sidequest.planDraft:g:e:-', 'sidequest.roundDraft:u1:g', 'sidequest:pick-draft:v1', 'sidequest.calendarEvent.u1.p1',
  'sidequest.pendingLink'];
const FLAGS = ['sidequest.onboarding.u1', 'sidequest.usernameAsked.u1', 'sidequest.quizOffered.u1'];
const keys = async () => [...await AsyncStorage.getAllKeys()].sort();

let client: QueryClient;
beforeEach(async () => {
  jest.clearAllMocks();
  mockSignOut.mockResolvedValue(); mockDelete.mockResolvedValue();
  await AsyncStorage.clear();
  for (const key of [...DRAFTS, ...FLAGS, 'someone-elses-key']) await AsyncStorage.setItem(key, '1');
  client = new QueryClient();
  client.setQueryData(['profile-summary', 'u1'], { plansDone: 3 });
  client.setQueryData(['own-profile'], { name: 'Maya' });
});

test('sign-out empties the query cache and every draft, and leaves the already-asked flags and other apps alone', async () => {
  await signOutAndClear(client);
  expect(mockSignOut).toHaveBeenCalledTimes(1);
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(await keys()).toEqual([...FLAGS, 'someone-elses-key'].sort());
});

test('if sign-out fails nothing is cleared, so the retry still has the screen’s data', async () => {
  mockSignOut.mockRejectedValue(new Error('offline'));
  await expect(signOutAndClear(client)).rejects.toThrow('offline');
  expect(client.getQueryCache().getAll()).toHaveLength(2);
  expect(await keys()).toHaveLength(DRAFTS.length + FLAGS.length + 1);
});

test('deleting the account clears the flags too', async () => {
  await deleteAccountAndClear(client);
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(await keys()).toEqual(['someone-elses-key']);
});

test('a storage failure does not stop the cache from being cleared', async () => {
  jest.spyOn(AsyncStorage, 'getAllKeys').mockRejectedValueOnce(new Error('disk'));
  await clearPrivateState(client);
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});
