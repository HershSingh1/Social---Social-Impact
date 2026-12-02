import { expect, test } from '@jest/globals';
import { Stack } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

// app/src/app/plan holds the plans list (index) next to new, again and [id]. This mirrors those file names.
const show = (initialUrl: string) => renderRouter({
  'plan/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
  'plan/index': () => <Text>Plans list</Text>,
  'plan/new': () => <Text>New plan screen</Text>,
  'plan/again': () => <Text>Plan again screen</Text>,
  'plan/[id]': () => <Text>Plan detail screen</Text>,
}, { initialUrl });

test('/plan opens the plans list without shadowing the other plan routes', async () => {
  await show('/plan');
  expect(screen.getByText('Plans list')).toBeTruthy();
});

test.each([['/plan/new', 'New plan screen'], ['/plan/again', 'Plan again screen'], ['/plan/6f1c2a40', 'Plan detail screen']])(
  '%s still opens its own screen', async (url, text) => {
    await show(url);
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText('Plans list')).toBeNull();
  });
