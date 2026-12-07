import { describe, expect, it } from 'vitest';
import { EMPTY_FORM, buildPayload, validateForm, type ListingForm } from './listingForm';

const base: ListingForm = { ...EMPTY_FORM, name: '  Barton Springs  ', category: 'Outdoors', source: ' https://x.test ', description: 'A spring-fed pool in Zilker Park.', address: '2131 William Barton Dr', hours_text: '5am to 10pm' };

describe('buildPayload', () => {
  it('trims text and turns empty strings into null', () => {
    const p = buildPayload({ ...base, area: '   ', address: ' 2131 William Barton Dr ' });
    expect(p.name).toBe('Barton Springs');
    expect(p.source).toBe('https://x.test');
    expect(p.area).toBeNull();
    expect(p.address).toBe('2131 William Barton Dr');
    expect(p.lat).toBeNull();
    expect(p.checked_on).toBeNull();
  });
  it('drops prices for free and unknown even if stale values remain in the form', () => {
    for (const kind of ['free', 'unknown'] as const) {
      const p = buildPayload({ ...base, price_kind: kind, price_min: '10', price_max: '20' });
      expect(p.price_min).toBeNull();
      expect(p.price_max).toBeNull();
    }
  });
  it('keeps numeric prices for exact and estimated', () => {
    const p = buildPayload({ ...base, price_kind: 'estimated', price_min: '10', price_max: '' });
    expect(p.price_min).toBe(10);
    expect(p.price_max).toBeNull();
  });
  it('sends sessions only for fixed timing and skips blank rows', () => {
    const sessions = [{ start_local: '2026-12-05T10:00', end_local: '2026-12-05T11:00' }, { start_local: '', end_local: '' }];
    const fixed = buildPayload({ ...base, timing_kind: 'fixed', sessions, hours_text: 'ignored' });
    expect(fixed.sessions).toEqual([sessions[0]]);
    expect(fixed.hours_text).toBeNull();
  });
  it('sends hours only for flexible timing', () => {
    const p = buildPayload({ ...base, timing_kind: 'flexible', hours_text: ' 9-5 ', sessions: [{ start_local: 'a', end_local: 'b' }] });
    expect(p.hours_text).toBe('9-5');
    expect(p.sessions).toBeNull();
  });
  it('maps booking_required to a nullable boolean', () => {
    expect(buildPayload({ ...base, booking_required: 'unknown' }).booking_required).toBeNull();
    expect(buildPayload({ ...base, booking_required: 'yes' }).booking_required).toBe(true);
    expect(buildPayload({ ...base, booking_required: 'no' }).booking_required).toBe(false);
  });
});

describe('validateForm', () => {
  it('requires the fields the server requires', () => {
    expect(Object.keys(validateForm(EMPTY_FORM)).sort()).toEqual(['address', 'category', 'description', 'hours_text', 'name', 'source']);
  });
  it('accepts PLACEHOLDER: sources but not bare text', () => {
    expect(validateForm({ ...base, source: 'PLACEHOLDER: seed' }).source).toBeUndefined();
    expect(validateForm({ ...base, source: 'somewhere' }).source).toBeDefined();
  });
  it('needs both coordinates or neither, and an https image', () => {
    expect(validateForm({ ...base, lat: '30.2' }).lat).toBeDefined();
    expect(validateForm({ ...base, image_url: 'http://x.test/a.jpg' }).image_url).toBeDefined();
  });
  it('rejects non-numeric numbers and bad fixed sessions', () => {
    const e = validateForm({ ...base, lat: 'abc', timing_kind: 'fixed', sessions: [{ start_local: '2026-12-05T11:00', end_local: '2026-12-05T10:00' }] });
    expect(e.lat).toBeDefined();
    expect(e.sessions).toBeDefined();
  });
  it('accepts a complete form', () => {
    expect(validateForm(base)).toEqual({});
  });
});
