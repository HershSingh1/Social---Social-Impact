import { expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Empty, ErrorState, Loading, Overline, RefreshNotice, TextField } from '..';
import { inset, minTap, opacity, radius, size } from '../theme';

type Node = { props: { style?: unknown }; children: unknown[] };
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const visible = (button: Node) => button.children[0] as Node;

test('cards keep the original padding unless a variant is named', async () => {
  await render(<>
    <Card><Text>legacy</Text></Card>
    <Card variant="default"><Text>default</Text></Card>
    <Card variant="dense"><Text>dense</Text></Card>
  </>);
  const card = (label: string) => flat(screen.getByText(label).parent as never);
  expect(card('legacy')).toMatchObject({ paddingHorizontal: inset.cardX, paddingVertical: inset.cardY });
  expect(card('default').padding).toBe(16);
  expect(card('dense').padding).toBe(12);
});

test('a compact button is 28 pt to look at, 44 pt to tap, with 12 pt corners', async () => {
  await render(<Button label="Vote" size="compact" onPress={() => {}} />);
  const button = screen.getByRole('button', { name: 'Vote' }) as unknown as Node;
  expect(flat(button).minHeight).toBeGreaterThanOrEqual(minTap);
  expect(flat(button).minWidth).toBeGreaterThanOrEqual(minTap);
  expect(flat(visible(button))).toMatchObject({ minHeight: size.buttonCompact, borderRadius: radius.md });
});

test('the revised corner is opt-in for small buttons and fields', async () => {
  await render(<>
    <Button label="Old" size="small" onPress={() => {}} />
    <Button label="New" size="small" revised onPress={() => {}} />
    <TextField label="Name" value="" onChangeText={() => {}} revised />
  </>);
  expect(flat(visible(screen.getByRole('button', { name: 'Old' }) as unknown as Node)).borderRadius).toBe(radius.sm);
  expect(flat(visible(screen.getByRole('button', { name: 'New' }) as unknown as Node)).borderRadius).toBe(radius.md);
  expect(flat(screen.getByLabelText('Name')).borderRadius).toBe(radius.md);
});

test('disabled is 40% opacity, announced, and ignores taps', async () => {
  const onPress = jest.fn<() => void>();
  await render(<Button label="Continue" size="compact" disabled onPress={onPress} />);
  const button = screen.getByRole('button', { name: 'Continue' });
  expect(button.props.accessibilityState.disabled).toBe(true);
  expect(flat(visible(button as unknown as Node)).opacity).toBe(opacity.disabled);
  await fireEvent.press(button);
  expect(onPress).not.toHaveBeenCalled();
});

test('a busy compact button blocks a second submit', async () => {
  let finish!: () => void;
  const onPress = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  await render(<Button label="Vote" size="compact" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Vote' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Vote' }));
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Vote' }).props.accessibilityState.busy).toBe(true);
  await act(async () => finish());
});

test('a compact button inside a tappable card does not open the card', async () => {
  const openCard = jest.fn<() => void>();
  const vote = jest.fn<() => void>();
  await render(<Pressable accessibilityRole="button" accessibilityLabel="Open plan" onPress={openCard}>
    <View><Text>Saturday plans</Text><Button label="Vote" size="compact" onPress={vote} /></View>
  </Pressable>);
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Vote' })));
  expect(vote).toHaveBeenCalledTimes(1);
  expect(openCard).not.toHaveBeenCalled();
});

test('the four shared states render differently', async () => {
  const { unmount } = await render(<Loading variant="skeleton" label="Loading Discover" />);
  expect(screen.getByLabelText('Loading Discover').props.accessibilityState.busy).toBe(true);
  expect(screen.queryByText('Loading Discover')).toBeNull(); // skeleton, no spinner text
  await unmount();

  await render(<Empty icon="bell" title="No activity yet" description="Invites, votes and reminders show up here." />);
  expect(screen.getByRole('header', { name: 'No activity yet' })).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

test('first-load error offers a full retry; a failed refresh keeps content with a compact retry', async () => {
  const retry = jest.fn<() => void>();
  await render(<>
    <ErrorState title="Couldn’t load plans" message="Check your connection and try again." onRetry={retry} />
    <RefreshNotice onRetry={retry} />
    <Text>Comedy Night at Cap City</Text>
  </>);
  expect(screen.getByRole('alert', { name: 'Couldn’t refresh. Showing what was here before.' })).toBeTruthy();
  expect(screen.getByText('Couldn’t load plans')).toBeTruthy();
  expect(screen.getByText('Comedy Night at Cap City')).toBeTruthy();
  const keep = screen.getByRole('button', { name: 'Try again: couldn’t refresh' }) as unknown as Node;
  expect(flat(visible(keep)).minHeight).toBe(size.buttonCompact);
  await act(async () => fireEvent.press(keep as never));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
  expect(retry).toHaveBeenCalledTimes(2);
});

test('existing ErrorState and Empty calls render as before', async () => {
  await render(<><ErrorState message="Couldn’t load this activity." onRetry={() => {}} /><Empty title="Nothing" description="Yet" /></>);
  expect(screen.getByRole('alert').props.children).toBe('Couldn’t load this activity.');
  expect(screen.queryByRole('header')).toBeNull();
});

test('overline text is stored in normal case and uppercased by the style', async () => {
  await render(<Overline>Sat, Nov 15 · 6 PM</Overline>);
  const node = screen.getByText('Sat, Nov 15 · 6 PM');
  expect(flat(node).textTransform).toBe('uppercase');
});

test('state text has no fixed height, so it can grow at 200% text', async () => {
  await render(<RefreshNotice onRetry={() => {}} />);
  expect(flat(screen.getByText('Couldn’t refresh')).height).toBeUndefined();
});
