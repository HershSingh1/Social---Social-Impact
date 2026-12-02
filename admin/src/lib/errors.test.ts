import { describe, expect, it } from 'vitest';
import { fieldMessages, parseFieldErrors } from './errors';

describe('parseFieldErrors', () => {
  it('parses a JSON string field map', () => {
    expect(parseFieldErrors('{"name":"required","price":"invalid"}')).toEqual({ name: 'required', price: 'invalid' });
  });
  it('accepts an already-parsed object and drops non-string codes', () => {
    expect(parseFieldErrors({ name: 'required', x: 3 })).toEqual({ name: 'required' });
  });
  it('returns an empty map for junk', () => {
    for (const v of [null, undefined, '', 'not json', '[1]', '"x"', 5]) expect(parseFieldErrors(v)).toEqual({});
  });
});

describe('fieldMessages', () => {
  it('maps codes to text and server aliases to form fields', () => {
    const m = fieldMessages({ price: 'invalid', name: 'required', weird: 'new_code' });
    expect(m.price_min).toBe('Check this value.');
    expect(m.name).toBe('This field is required.');
    expect(m.weird).toBe('Check this value.');
  });
});
