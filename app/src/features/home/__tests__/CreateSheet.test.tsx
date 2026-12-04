import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { CreateSheet } from '../CreateSheet';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const mockGroups = {
  data: [{ id: 'g1', name: 'Friday Crew' }, { id: 'g2', name: 'Roommates' }],
  isPending: false, isError: false, refetch: jest.fn(async () => ({})),
};
jest.mock('@/features/groups/useMyGroups', () => ({ useMyGroups: () => mockGroups }));

const onClose = jest.fn();
const onNewGroup = jest.fn();
const onJoin = jest.fn();
const onNewPlan = jest.fn();
const show = (groupId?: string) => render(<CreateSheet userId="me" groupId={groupId} onClose={onClose}
  onNewGroup={onNewGroup} onJoin={onJoin} onNewPlan={onNewPlan} />);

beforeEach(() => { jest.clearAllMocks(); });

// Figma 4322:7458: New plan, New group, Join with code.
test('the menu lists New plan, New group and Join with code', async () => {
  await show();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Join with code' })));
  expect(onJoin).toHaveBeenCalled();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'New group' })));
  expect(onNewGroup).toHaveBeenCalled();
});

// Figma 4192:2240: radio rows, no top Close, Continue picks the first group unless another is chosen.
test('New plan asks which group; Continue uses the chosen one', async () => {
  await show();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'New plan' })));
  expect(screen.queryByRole('button', { name: 'Close Plan with which group?' })).toBeNull();
  expect(screen.getByRole('radio', { name: 'Friday Crew', checked: true })).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Roommates' })));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Continue' })));
  expect(onNewPlan).toHaveBeenCalledWith('g2');
});

test('opened inside a group, New plan starts there without asking', async () => {
  await show('g1');
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'New plan' })));
  expect(onNewPlan).toHaveBeenCalledWith('g1');
});
