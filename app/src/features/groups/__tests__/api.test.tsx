import { expect, jest, test } from '@jest/globals';
import { formatCode, shareText, spokenCode, validateGroupName } from '../api';
jest.mock('expo-linking', () => ({ createURL: (path: string) => `sidequest://${path.replace(/^\//, '')}` }));

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

test('group names must be 1 to 50 characters after trimming', () => {
  expect(validateGroupName('   ')).not.toBeNull();
  expect(validateGroupName(' a ')).toBeNull();
  expect(validateGroupName('x'.repeat(50))).toBeNull();
  expect(validateGroupName('x'.repeat(51))).not.toBeNull();
});

test('the share text and code formats match the spec', () => {
  const text = shareText('Friday Crew', 'K7Q2MX');
  expect(text).toMatch(/^Join Friday Crew on Figo: \S*join\/K7Q2MX\n/);
  expect(text).toContain('enter K7Q2MX');
  expect(formatCode('K7Q2MX')).toBe('K7Q 2MX');
  expect(spokenCode('K7Q2MX')).toBe('K 7 Q 2 M X');
});
