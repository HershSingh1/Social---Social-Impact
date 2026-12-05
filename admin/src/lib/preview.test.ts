import { describe, expect, it } from 'vitest';
import { EMPTY_FORM } from './listingForm';
import { buildPreview, previewDuration, previewPrice } from './preview';

const base = { ...EMPTY_FORM, name: ' Barton Springs swim ', category: 'Outdoors' };

describe('previewPrice', () => {
  it('words each price kind like the app', () => {
    expect(previewPrice({ price_kind: 'free', price_min: '', price_max: '' }).card).toBe('Free');
    expect(previewPrice({ price_kind: 'exact', price_min: '18', price_max: '' })).toEqual({ card: '$18', tag: '$18', row: '$18 per person' });
    expect(previewPrice({ price_kind: 'estimated', price_min: '5', price_max: '9' })).toEqual({ card: 'About $5–9', tag: 'Estimated', row: 'About $5–9 per person' });
    expect(previewPrice({ price_kind: 'unknown', price_min: '5', price_max: '' }).row).toBe('Price unknown. Check the source.');
  });
  it('never shows $0 for a priced listing without a price', () => {
    expect(previewPrice({ price_kind: 'exact', price_min: '', price_max: '' }).card).toBe('Price unknown');
  });
});

describe('previewDuration', () => {
  it('formats minutes and hours', () => {
    expect(previewDuration('')).toBe('Duration varies');
    expect(previewDuration('45')).toBe('45 min');
    expect(previewDuration('90')).toBe('1 hr 30 min');
    expect(previewDuration('120')).toBe('2 hr');
  });
});

describe('buildPreview', () => {
  it('writes unknowns out instead of dropping them', () => {
    const p = buildPreview(base);
    expect(p.name).toBe('Barton Springs swim');
    expect(p.overline).toBe('Place');
    expect(p.meta).toBe('Price unknown · Distance unknown · Outdoors');
    expect(p.locationTitle).toBe('Location being checked');
    expect(p.checked).toBe('Not yet checked');
    expect(p.about).toBe('Description being checked.');
    expect(p.durationLine).toBe('Duration: Duration varies');
    expect(buildPreview({ ...base, timing_kind: 'fixed' }).overline).toBe('Date to be announced');
    expect(previewPrice({ price_kind: 'exact', price_min: '', price_max: '' }).row).toBe('Price unavailable. Check the source.');
    expect(buildPreview({ ...base, duration_min: '90' }).durationLine).toBe('Duration: 1 hr 30 min');
  });
  it('shows an event by its first session in Austin wall time', () => {
    const p = buildPreview({ ...base, timing_kind: 'fixed', sessions: [{ start_local: '2026-12-12T19:00', end_local: '2026-12-12T21:00' }] });
    expect(p.overline).toBe('Sat, Dec 12 · 7 PM');
    expect(p.sessions).toEqual(['Sat 7:00 PM']);
    expect(p.timingTitle).toBe('Fixed sessions');
  });
  it('adds area and address, distance and the booking tag', () => {
    const p = buildPreview({ ...base, area: 'Zilker', address: '2201 Barton Springs Rd', lat: '30.264', lng: '-97.771', booking_required: 'yes', price_kind: 'free' });
    expect(p.locationTitle).toBe('Zilker · 2201 Barton Springs Rd');
    expect(p.locationDetail).toBe('Meeting point: 2201 Barton Springs Rd');
    expect(p.meta).toMatch(/^Free · \d+\.\d mi · Outdoors$/);
    expect(p.booking).toBe(true);
  });
});
