import { expect, jest, test } from '@jest/globals';
import { labelledPins } from '../MapControls';

jest.mock('react-native-maps', () => ({ __esModule: true, default: () => null, Marker: () => null }));

test('a pin far from the others keeps its label', () => {
  expect(labelledPins([{ id: 'a', x: 40, y: 100 }, { id: 'b', x: 40, y: 300 }])).toEqual(new Set(['a', 'b']));
});

test('a photo inside the label band hides the label, but not the photo to its left', () => {
  const shown = labelledPins([{ id: 'left', x: 40, y: 100 }, { id: 'right', x: 120, y: 104 }]);
  expect(shown.has('left')).toBe(false);
  expect(shown.has('right')).toBe(true);
});

test('the first pin in a stack keeps the label and the selected pin goes first', () => {
  const stack = [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 102, y: 102 }];
  expect(labelledPins(stack)).toEqual(new Set(['a']));
  expect(labelledPins(stack, 'b')).toEqual(new Set(['b']));
});
