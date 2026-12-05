import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthGate, linkToPath } from '../AuthGate';
import { AuthProvider } from '../AuthProvider';
import { ProfileSetupScreen } from '../ProfileSetupScreen';
import { UsernamePromptScreen } from '../UsernamePromptScreen';
import { SettingsScreen } from '../SettingsScreen';
import { WelcomeScreen } from '../WelcomeScreen';
import SignInRoute from '../../../app/sign-in';

type Result = { data?: unknown; error: { message: string; status?: number } | null };
type AuthListener = (event: string, session: unknown) => void;
const mockAuth = {
  getSession: jest.fn<() => Promise<{ data: { session: unknown } }>>(),
  getUser: jest.fn<() => Promise<{ data: { user: { id: string } | null }; error: Error | null }>>(),
  onAuthStateChange: jest.fn((listener: AuthListener) => { mockListener = listener; return { data: { subscription: { unsubscribe: () => {} } } }; }),
  signInWithOtp: jest.fn<(args: unknown) => Promise<Result>>(),
  verifyOtp: jest.fn<(args: unknown) => Promise<Result>>(),
  signOut: jest.fn<(args: unknown) => Promise<Result>>(),
};
let mockListener: AuthListener = () => {};
const mockProfile = jest.fn<() => Promise<Result>>();
const mockRpc = jest.fn<(fn: string, args: unknown) => Promise<Result>>();
jest.mock('../../../lib/supabase', () => ({ supabase: {
  get auth() { return mockAuth; },
  rpc: (fn: string, args: unknown) => mockRpc(fn, args),
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mockProfile(), single: () => mockProfile() }) }) }),
} }));
// eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use import
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
const mockPush = jest.fn();
const mockRedirect = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (path: string) => mockPush(path), back: jest.fn() },
  Redirect: ({ href }: { href: string }) => { mockRedirect(href); return null; },
}));
const mockCalendarRequest = jest.fn<() => Promise<{ granted: boolean }>>();
jest.mock('expo-calendar', () => ({ requestCalendarPermissions: () => mockCalendarRequest() }));
const mockHasAccess = jest.fn<(kind: string) => Promise<boolean>>();
const mockRequestAccess = jest.fn<(kind: string) => Promise<boolean>>();
jest.mock('../deviceAccess', () => ({
  hasDeviceAccess: (kind: string) => mockHasAccess(kind),
  requestDeviceAccess: (kind: string) => mockRequestAccess(kind),
}));
let mockUrl: string | null = null;
jest.mock('expo-linking', () => ({
  useLinkingURL: () => mockUrl,
  parse: (url: string) => {
    const parsed = new URL(url.replace('sidequest://', 'https://x/'));
    return { path: parsed.pathname.slice(1), queryParams: Object.fromEntries(parsed.searchParams) };
  },
}));

const session = { user: { id: 'u1' } };
const gate = () => render(<AuthProvider><AuthGate>{status => <Text>{status}</Text>}</AuthGate></AuthProvider>);

beforeEach(async () => {
  jest.clearAllMocks();
  mockUrl = null;
  mockHasAccess.mockResolvedValue(false);
  await AsyncStorage.clear();
  mockAuth.getSession.mockResolvedValue({ data: { session: null } });
  mockAuth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
});

const settings = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  <SettingsScreen />
</QueryClientProvider>);

test('no session → signed out, so only the welcome and sign-in screens are open', async () => {
  await gate();
  expect(await screen.findByText('signed-out')).toBeTruthy();
});

test('a session without a name → profile setup; with a name → the app', async () => {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  mockProfile.mockResolvedValueOnce({ data: { display_name: null }, error: null });
  await gate();
  expect(await screen.findByText('needs-profile')).toBeTruthy();

  mockProfile.mockResolvedValueOnce({ data: { display_name: 'Maya' }, error: null });
  await gate();
  expect(await screen.findByText('ready')).toBeTruthy();
});

test('a failed profile check shows Try again, and retrying recovers', async () => {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  mockProfile.mockResolvedValueOnce({ data: null, error: { message: 'offline' } })
    .mockResolvedValueOnce({ data: { display_name: 'Maya' }, error: null });
  await gate();
  expect(await screen.findByText(/Couldn’t load your account/)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
  expect(await screen.findByText('ready')).toBeTruthy();
});

test('a join link opened signed out is kept and opened after sign-in', async () => {
  mockUrl = 'sidequest://join?code=K7Q2MX';
  await gate();
  await screen.findByText('signed-out');
  expect(await AsyncStorage.getItem('sidequest.pendingLink')).toBe('/join?code=K7Q2MX');

  mockProfile.mockResolvedValue({ data: { display_name: 'Jordan' }, error: null });
  await act(async () => mockListener('SIGNED_IN', session));
  expect(await screen.findByText('ready')).toBeTruthy();
  expect(mockPush).toHaveBeenCalledWith('/join?code=K7Q2MX');
  expect(await AsyncStorage.getItem('sidequest.pendingLink')).toBeNull();
});

test('links to the auth screens and the home link are not kept', () => {
  expect(linkToPath('sidequest://')).toBeNull();
  expect(linkToPath('sidequest://auth/callback?code=abc')).toBeNull();
  expect(linkToPath('sidequest://groups/g1')).toBe('/groups/g1');
});

test('a plan link opened signed out is kept, so it opens after sign-in (D1)', () => {
  expect(linkToPath('sidequest://plan-link/abc123')).toBe('/plan-link/abc123');
});

const typeInto = (label: string, text: string) => act(async () => { fireEvent.changeText(screen.getByLabelText(label), text); });
const tap = (name: string) => act(async () => fireEvent.press(screen.getByRole('button', { name })));

const fillProfile = async (over: Partial<Record<'Full name' | 'Username' | 'Age' | 'City', string>> = {}) => {
  const values = { 'Full name': 'Maya', Username: 'maya_k', Age: '', City: '', ...over };
  for (const [label, text] of Object.entries(values)) await typeInto(label, text);
};

test('profile setup: an age out of range shows under the field and nothing is cleared', async () => {
  await render(<AuthProvider><ProfileSetupScreen /></AuthProvider>);
  await fillProfile({ City: 'Austin, TX', Age: '12' });
  await tap('Continue');
  expect(screen.getByText('Enter an age from 13 to 120.')).toBeTruthy();
  expect(screen.getByLabelText('Full name').props.value).toBe('Maya');
  expect(screen.getByLabelText('City').props.value).toBe('Austin, TX');
  expect(mockRpc).not.toHaveBeenCalled();
});

test('profile setup needs a username of 3 to 20 letters, numbers or underscores', async () => {
  await render(<AuthProvider><ProfileSetupScreen /></AuthProvider>);
  await fillProfile({ Username: '' });
  await tap('Continue');
  expect(screen.getByText('Choose a username.')).toBeTruthy();
  await typeInto('Username', 'a b');
  await tap('Continue');
  expect(screen.getByText('Use 3 to 20 letters, numbers or underscores.')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalled();
});

test('profile setup saves name, username, city and age through set_profile, then shows step 2', async () => {
  mockRpc.mockResolvedValue({ error: null });
  await render(<AuthProvider><ProfileSetupScreen /></AuthProvider>);
  await fillProfile({ 'Full name': '  Maya ', Username: '@Maya_K', Age: '24' });
  await tap('Continue');
  expect(mockRpc).toHaveBeenCalledWith('set_profile', { display_name: 'Maya', avatar_path: null, city: null, age: 24, username: 'Maya_K' });
  expect(await screen.findByText('What are you into?')).toBeTruthy();
});

test('a taken username shows under the field and keeps everything typed', async () => {
  mockRpc.mockResolvedValue({ error: { message: 'username_taken' } });
  await render(<AuthProvider><ProfileSetupScreen /></AuthProvider>);
  await fillProfile({ City: 'Austin, TX', Age: '24' });
  await tap('Continue');
  expect(screen.getByText('That username is taken. Try another.')).toBeTruthy();
  expect(screen.getByLabelText('Username').props.value).toBe('maya_k');
  expect(screen.getByLabelText('City').props.value).toBe('Austin, TX');
  expect(screen.queryByText('What are you into?')).toBeNull();
});

async function reachInterests() {
  mockRpc.mockResolvedValue({ error: null });
  await render(<AuthProvider><ProfileSetupScreen /></AuthProvider>);
  await fillProfile();
  await tap('Continue');
  await screen.findByText('What are you into?');
}
const chip = (name: string) => act(async () => fireEvent.press(screen.getByRole('checkbox', { name })));

test('interests: Continue waits for 3 and says so, then saves them as yes with the spend through set_profile_defaults', async () => {
  await reachInterests();
  mockRpc.mockClear();
  await chip('Brunch');
  await chip('Hiking');
  expect(screen.getByRole('button', { name: 'Continue. Pick at least 3 interests first' }).props.accessibilityState.disabled).toBe(true);
  await chip('Film');
  await act(async () => fireEvent.press(screen.getByRole('tab', { name: '$$' })));
  await tap('Continue');
  expect(mockRpc).toHaveBeenNthCalledWith(1, 'set_interests', { answers: { brunch: 'yes', hiking: 'yes', film: 'yes' } });
  expect(mockRpc).toHaveBeenNthCalledWith(2, 'set_profile_defaults', { budget_cap: 50 });
  expect(await screen.findByText('Connect your calendar')).toBeTruthy();
});

test('interests can be skipped without saving anything', async () => {
  await reachInterests();
  mockRpc.mockClear();
  await tap('Skip');
  expect(await screen.findByText('Connect your calendar')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalled();
});

test('a failed save keeps the picks and shows Try again text under the button', async () => {
  await reachInterests();
  mockRpc.mockResolvedValue({ error: { message: 'offline' } });
  await chip('Brunch'); await chip('Hiking'); await chip('Film');
  await tap('Continue');
  expect(screen.getByText(/Couldn’t save your answers/)).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Film' }).props.accessibilityState.checked).toBe(true);
});

test('calendar step: nothing is requested until Connect is tapped, and a denial still lets setup finish', async () => {
  await reachInterests();
  await tap('Skip');
  expect(mockCalendarRequest).not.toHaveBeenCalled();
  mockCalendarRequest.mockResolvedValue({ granted: false });
  await tap('Connect Apple Calendar');
  expect(mockCalendarRequest).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Calendar access wasn’t allowed/)).toBeTruthy();
  await tap('Continue');
  expect(await AsyncStorage.getItem('sidequest.onboarding.u1')).toBeNull();
});

test('calendar step: granting shows Connected', async () => {
  await reachInterests();
  await tap('Skip');
  mockCalendarRequest.mockResolvedValue({ granted: true });
  await tap('Connect Google Calendar');
  expect(screen.getAllByText('Connected')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Connect Apple Calendar' })).toBeTruthy();
});

test('calendar step: turning a permission on asks iOS; a refusal leaves it off and points to Settings', async () => {
  await reachInterests();
  await tap('Skip');
  expect(mockRequestAccess).not.toHaveBeenCalled();
  const toggle = (name: string) => act(async () => fireEvent.press(screen.getByRole('switch', { name })));
  mockRequestAccess.mockResolvedValue(true);
  await toggle('Location');
  expect(mockRequestAccess).toHaveBeenCalledWith('location');
  expect(screen.getByRole('switch', { name: 'Location' }).props.accessibilityState.checked).toBe(true);
  mockRequestAccess.mockResolvedValue(false);
  await toggle('Contacts');
  expect(mockRequestAccess).toHaveBeenCalledWith('contacts');
  expect(screen.getByRole('switch', { name: 'Contacts' }).props.accessibilityState.checked).toBe(false);
  expect(screen.getByText('Not allowed. Turn it on in Settings.')).toBeTruthy();
});

test('calendar step: a permission iOS already allows starts on', async () => {
  mockHasAccess.mockImplementation(async kind => kind === 'notifications');
  await reachInterests();
  await tap('Skip');
  expect(screen.getByRole('switch', { name: 'Notifications' }).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole('switch', { name: 'Location' }).props.accessibilityState.checked).toBe(false);
});

test('reopening resumes at the first unfinished step; people with a name and no marker are done', async () => {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  await AsyncStorage.setItem('sidequest.onboarding.u1', '2');
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', username: 'maya_k' }, error: null });
  await gate();
  expect(await screen.findByText('needs-profile')).toBeTruthy();
  await AsyncStorage.clear();
  await gate();
  expect(await screen.findAllByText('ready')).toBeTruthy();
});

// The app as the root layout arranges it: Welcome signed out, the onboarding steps, then the app.
const app = () => render(<AuthProvider><AuthGate>{status => status === 'signed-out' ? <Text>welcome</Text>
  : status === 'ready' ? <Text>app</Text> : <ProfileSetupScreen />}</AuthGate></AuthProvider>);
const joinRpc = (join: Result = { data: { ok: true, group_id: 'g1', already_member: false }, error: null }) =>
  mockRpc.mockImplementation(async fn => fn === 'preview_group_code'
    ? { data: { ok: true, group_name: 'Friday Crew', owner_name: 'Maya', already_member: false }, error: null }
    : fn === 'join_group' ? join : { error: null });

async function reachJoinStep() {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  await AsyncStorage.setItem('sidequest.onboarding.u1', '3');
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', username: 'maya_k' }, error: null });
  await app();
  await screen.findByText('Connect your calendar');
  await tap('Continue');
  await screen.findByText('Join a group');
}

test('a new account goes profile → interests (Skip) → calendar (Continue) → the optional join step', async () => {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  mockProfile.mockResolvedValue({ data: { display_name: null }, error: null });
  mockRpc.mockResolvedValue({ error: null });
  await app();
  await screen.findByLabelText('Full name');
  await fillProfile();
  await tap('Continue');
  await screen.findByText('What are you into?');
  await tap('Skip');
  await screen.findByText('Connect your calendar');
  await tap('Continue');
  expect(await screen.findByText('Join a group')).toBeTruthy();
  expect(screen.getByText('Enter the 6-character code a friend shared.')).toBeTruthy();
  expect(await AsyncStorage.getItem('sidequest.onboarding.u1')).toBe('4');
});

test('Skip on the join step opens Home without joining anything', async () => {
  await reachJoinStep();
  await tap('Skip');
  expect(await screen.findByText('app')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalledWith('join_group', expect.anything());
  expect(await AsyncStorage.getItem('sidequest.onboarding.u1')).toBeNull();
  expect(mockPush).not.toHaveBeenCalledWith(expect.stringMatching(/^\/groups\//));
});

test('joining on the last step previews, joins, then opens that group ahead of the quiz offer', async () => {
  await reachJoinStep();
  joinRpc();
  await act(async () => { fireEvent.changeText(screen.getByLabelText('Group code'), 'k7q2mx'); });
  expect(mockRpc).toHaveBeenCalledWith('preview_group_code', { code: 'K7Q2MX' });
  await tap('Join Friday Crew');
  expect(mockRpc).toHaveBeenCalledWith('join_group', { code: 'K7Q2MX' });
  expect(await screen.findByText('app')).toBeTruthy();
  await act(async () => {});
  expect(mockPush).toHaveBeenCalledWith('/groups/g1');
  expect(mockPush).not.toHaveBeenCalledWith('/quiz');
  expect(await AsyncStorage.getItem('sidequest.pendingLink')).toBeNull();
});

test('an invalid code on the join step shows why and keeps what was typed', async () => {
  await reachJoinStep();
  mockRpc.mockResolvedValue({ data: { ok: false, error: 'wrong_code' }, error: null });
  await act(async () => { fireEvent.changeText(screen.getByLabelText('Group code'), 'K7Q2MX'); });
  expect(screen.getByText('That code doesn’t match a group.')).toBeTruthy();
  expect(screen.getByLabelText('Group code').props.value).toBe('K7Q2MX');
  expect(screen.getByText('Join a group')).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalledWith('join_group', expect.anything());
});

test('reopening during the join step lands back on it', async () => {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  await AsyncStorage.setItem('sidequest.onboarding.u1', '4');
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', username: 'maya_k' }, error: null });
  await app();
  expect(await screen.findByText('Join a group')).toBeTruthy();
});

test('a returning account with a profile goes straight to the app, never to the join step', async () => {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', username: 'maya_k' }, error: null });
  await app();
  expect(await screen.findByText('app')).toBeTruthy();
  expect(screen.queryByText('Join a group')).toBeNull();
});

test('a link opened before sign-in skips the join step and opens once after setup, ahead of the quiz offer', async () => {
  mockUrl = 'sidequest://plan-link/abc123';
  await app();
  await screen.findByText('welcome');
  expect(await AsyncStorage.getItem('sidequest.pendingLink')).toBe('/plan-link/abc123');

  await AsyncStorage.setItem('sidequest.onboarding.u1', '3');
  mockProfile.mockResolvedValue({ data: { display_name: 'Jordan', username: 'jordan' }, error: null });
  await act(async () => mockListener('SIGNED_IN', session));
  await screen.findByText('Connect your calendar');
  await tap('Continue');
  expect(await screen.findByText('app')).toBeTruthy();
  await act(async () => {});
  expect(screen.queryByText('Join a group')).toBeNull();
  expect(mockPush.mock.calls).toEqual([['/plan-link/abc123']]);

  // Opened once: the next launch has no link to resume, and the quiz offer that waited comes now.
  mockUrl = null;
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  await app();
  await screen.findAllByText('app');
  await act(async () => {});
  expect(mockPush.mock.calls.filter(([path]) => path === '/plan-link/abc123')).toHaveLength(1);
  expect(mockPush).toHaveBeenCalledWith('/quiz');
});

test('a returning account signing in with a kept link opens it before the quiz offer', async () => {
  mockUrl = 'sidequest://join?code=K7Q2MX';
  await app();
  await screen.findByText('welcome');
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', username: 'maya_k' }, error: null });
  await act(async () => mockListener('SIGNED_IN', session));
  expect(await screen.findByText('app')).toBeTruthy();
  await act(async () => {});
  expect(mockPush.mock.calls).toEqual([['/join?code=K7Q2MX']]);
});

test('/sign-in, the retired email-code screen, redirects to Welcome', async () => {
  await render(<SignInRoute />);
  expect(mockRedirect).toHaveBeenCalledWith('/welcome');
});

test('someone from before usernames is asked once with a modal, and saving keeps their city and age', async () => {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', username: null }, error: null });
  await gate();
  expect(await screen.findAllByText('ready')).toBeTruthy();
  await act(async () => {});
  expect(mockPush).toHaveBeenCalledWith('/username');
  await gate();
  await act(async () => {});
  expect(mockPush).toHaveBeenCalledTimes(1);

  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', avatar_path: null, city: 'Austin, TX', age: 30 }, error: null });
  mockRpc.mockResolvedValue({ error: null });
  await render(<AuthProvider><UsernamePromptScreen /></AuthProvider>);
  await typeInto('Username', 'maya_k');
  await tap('Save username');
  expect(mockRpc).toHaveBeenCalledWith('set_profile', { display_name: 'Maya', avatar_path: null, city: 'Austin, TX', age: 30, username: 'maya_k' });
});

test('settings opens the private preferences', async () => {
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', avatar_path: null }, error: null });
  await settings();
  await tap('Preferences');
  expect(mockPush).toHaveBeenCalledWith('/preferences');
});

test('the activity quiz is offered once after setup, never over the username prompt, and Settings opens it any time', async () => {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', username: 'maya_k' }, error: null });
  await gate();
  await screen.findAllByText('ready');
  await act(async () => {});
  expect(mockPush).toHaveBeenCalledWith('/quiz');
  await gate();
  await act(async () => {});
  expect(mockPush.mock.calls.filter(([path]) => path === '/quiz')).toHaveLength(1);

  await AsyncStorage.clear();
  mockPush.mockClear();
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', username: null }, error: null });
  await gate();
  await screen.findAllByText('ready');
  await act(async () => {});
  expect(mockPush).toHaveBeenCalledWith('/username');
  expect(mockPush).not.toHaveBeenCalledWith('/quiz');

  mockPush.mockClear();
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya', avatar_path: null }, error: null });
  await settings();
  await tap('Activity quiz');
  expect(mockPush).toHaveBeenCalledWith('/quiz');
});

test('settings signs out locally', async () => {
  mockAuth.signOut.mockResolvedValue({ error: null });
  await settings();
  await tap('Sign out');
  expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
});

test('a signed-out auth event returns the gate to welcome', async () => {
  mockAuth.getSession.mockResolvedValue({ data: { session } });
  mockProfile.mockResolvedValue({ data: { display_name: 'Maya' }, error: null });
  await gate();
  expect(await screen.findByText('ready')).toBeTruthy();
  await act(async () => mockListener('SIGNED_OUT', null));
  expect(await screen.findByText('signed-out')).toBeTruthy();
});

test('delete account names what is deleted, confirms, then clears the local session', async () => {
  mockRpc.mockResolvedValue({ error: null });
  mockAuth.signOut.mockResolvedValue({ error: null });
  await settings();
  await tap('Delete account');
  expect(screen.getByText(/Groups you own pass to their longest-standing member, or are archived if you’re the only member/)).toBeTruthy();
  expect(screen.getByText(/Plans you organized are cancelled/)).toBeTruthy();
  expect(screen.getByText(/This can’t be undone/)).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalled();
  // The row behind the sheet and the sheet's own button share a name; the sheet is the last one.
  const confirm = screen.getAllByRole('button', { name: 'Delete account' }).at(-1)!;
  await act(async () => fireEvent.press(confirm));
  expect(mockRpc).toHaveBeenCalledWith('delete_account', undefined);
  expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
});

test('delete account can be cancelled without changing anything', async () => {
  await settings();
  await tap('Delete account');
  await tap('Cancel');
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  expect(mockRpc).not.toHaveBeenCalled();
  expect(mockAuth.signOut).not.toHaveBeenCalled();
});

test('welcome offers Google only: no email code, no Apple, no join button before sign-in', async () => {
  await render(<WelcomeScreen />);
  expect(screen.getAllByRole('button').map(button => button.props.accessibilityLabel ?? '')).toEqual(['Continue with Google']);
  expect(screen.queryByText(/email/i)).toBeNull();
  expect(screen.queryByText(/Apple/)).toBeNull();
  expect(screen.queryByText(/Join a group/)).toBeNull();
});
