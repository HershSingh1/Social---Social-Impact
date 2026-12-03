import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Toggle } from '..';
import { color } from '../theme';

test('exposes a switch with its checked state and flips it on press', async () => {
  const onValueChange = jest.fn();
  await render(<Toggle accessibilityLabel="Quiet hours" value={false} onValueChange={onValueChange} testID="quiet" />);
  const toggle = screen.getByRole('switch', { name: 'Quiet hours' });
  expect(toggle.props.accessibilityState).toEqual({ checked: false, disabled: false });
  await fireEvent.press(screen.getByTestId('quiet'));
  expect(onValueChange).toHaveBeenCalledWith(true);
});

test('on turns the track to the primary fill and a press turns it off', async () => {
  const onValueChange = jest.fn();
  await render(<Toggle accessibilityLabel="Share" value onValueChange={onValueChange} />);
  const toggle = screen.getByRole('switch', { name: 'Share' });
  expect(toggle.props.accessibilityState.checked).toBe(true);
  expect(StyleSheet.flatten(toggle.props.style).backgroundColor).toBe(color.primary);
  await fireEvent.press(toggle);
  expect(onValueChange).toHaveBeenCalledWith(false);
});

test('off uses the strong fill, 51 x 31 with a 16 pt corner', async () => {
  await render(<Toggle accessibilityLabel="Share" value={false} onValueChange={jest.fn()} />);
  const style = StyleSheet.flatten(screen.getByRole('switch', { name: 'Share' }).props.style);
  expect(style).toMatchObject({ backgroundColor: color.strong, width: 51, height: 31, borderRadius: 16 });
});

test('disabled ignores presses, reports it, and dims', async () => {
  const onValueChange = jest.fn();
  await render(<Toggle accessibilityLabel="Share" value disabled onValueChange={onValueChange} />);
  const toggle = screen.getByRole('switch', { name: 'Share' });
  expect(toggle.props.accessibilityState).toEqual({ checked: true, disabled: true });
  expect(StyleSheet.flatten(toggle.props.style).opacity).toBe(0.4);
  await fireEvent.press(toggle);
  expect(onValueChange).not.toHaveBeenCalled();
});
