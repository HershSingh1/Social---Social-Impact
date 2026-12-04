import { expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NavBar, NavIconButton, Segmented, Sheet, Tag, Toast } from '..';

test('a segmented control reports a change to another item and ignores the selected one', async () => {
  const onChange = jest.fn();
  await render(<Segmented options={[{ key: 'a', label: 'One' }, { key: 'b', label: 'Two' }]} value="a" onChange={onChange} />);
  expect(screen.getByRole('tab', { name: 'One' }).props.accessibilityState.selected).toBe(true);
  await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'One' })));
  expect(onChange).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'Two' })));
  expect(onChange).toHaveBeenCalledWith('b');
});

test('the nav bar shows the title and subtitle and its button presses', async () => {
  const onBack = jest.fn();
  await render(<NavBar title="Vote" subtitle="Friday Crew" left={<NavIconButton label="Back" icon={null} onPress={onBack} />} />);
  expect(screen.getByRole('header', { name: 'Vote' })).toBeTruthy();
  expect(screen.getByText('Friday Crew')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Back' })));
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('a toast is announced as an alert and renders nothing without a message', async () => {
  const view = await render(<Toast message="Vote sent" />);
  expect(screen.getByRole('alert', { name: 'Vote sent' })).toBeTruthy();
  await act(async () => view.rerender(<Toast message={null} />));
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a sheet has no visible Close button but its grabber closes it for screen readers', async () => {
  const onClose = jest.fn();
  await render(<Sheet title="Example" visible onClose={onClose}><Tag label="Inside" /></Sheet>);
  expect(screen.queryByText('Close')).toBeNull();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Close Example' })));
  expect(onClose).toHaveBeenCalledTimes(1);
});
