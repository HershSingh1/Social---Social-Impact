import { describe, expect, it } from 'vitest';
import { extras, n, pick, s, when } from './json';

describe('loose json readers', () => {
  it('falls back across alternative keys and tolerates missing ones', () => {
    expect(s({ name: 'A' }, 'display_name', 'name')).toBe('A');
    expect(s({}, 'x')).toBe('');
    expect(n({ c: '3' }, 'c')).toBe(3);
    expect(pick({ a: null, b: 1 }, 'a', 'b')).toBe(1);
  });
  it('lists only unshown, non-empty extras', () => {
    expect(extras({ a: 1, b: null, c: 'x' }, ['a'])).toEqual([['c', 'x']]);
  });
  it('leaves unparseable dates as given', () => {
    expect(when('nope')).toBe('nope');
  });
});
