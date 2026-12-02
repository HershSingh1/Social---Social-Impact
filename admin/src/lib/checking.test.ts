import { describe, expect, it } from 'vitest';
import { isPlaceholder, needsChecking } from './checking';

const ok = { source: 'https://a.test', checked_on: '2026-11-01', lat: 30.2, lng: -97.7, image_url: 'https://i.test/a.jpg' };

describe('needsChecking', () => {
  it('is empty for a complete row', () => expect(needsChecking(ok)).toEqual([]));
  it('flags placeholder sources by prefix only', () => {
    expect(isPlaceholder({ source: 'PLACEHOLDER: seed' })).toBe(true);
    expect(isPlaceholder({ source: 'https://x/PLACEHOLDER:' })).toBe(false);
  });
  it('lists every gap', () => {
    expect(needsChecking({ source: 'PLACEHOLDER: x', checked_on: null, lat: null, lng: 1, image_url: null }))
      .toEqual(['Placeholder source', 'Never checked', 'No coordinates', 'No image']);
  });
  it('treats lat 0 as present', () => expect(needsChecking({ ...ok, lat: 0, lng: 0 })).toEqual([]));
});
