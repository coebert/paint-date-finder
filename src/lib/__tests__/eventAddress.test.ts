import { describe, it, expect } from 'vitest';
import { resolveEventAddress, formatEventAddress, extractPostcodes } from '../eventAddress';
import { buildEventJsonLd } from '../eventJsonLd';
import { VERIFIED_VENUE_ADDRESSES, type VerifiedVenueAddress } from '../verifiedVenueAddresses';
import type { PaintballEvent } from '@/types/events';

// Synthetic fixtures only — not real venue data.
const structured = {
  address: {
    verified: true,
    sourceUrl: 'https://venue.example/contact',
    streetAddress: '1 Test Lane',
    addressLocality: 'Testford',
    postalCode: 'ab1 2cd',
  },
};
const registry: VerifiedVenueAddress[] = [
  { venueName: 'Test Woods Paintball', aliases: ['Test Woods'], streetAddress: '9 Forest Road', addressLocality: 'Sampleton', postalCode: 'ZZ9 9ZZ', sourceUrl: 'https://testwoods.example/find-us', verifiedOn: '2026-12-30' },
];
const ev = (over: Record<string, unknown> = {}) =>
  ({ id: 'e1', title: 'Test Day', event_type: 'walk_on', event_date: '2027-03-07', venue_name: 'Test Woods Paintball', venue_location: null, evidence: {}, ...over }) as unknown as PaintballEvent;

describe('resolveEventAddress', () => {
  it('uses a verified structured event address even when venue_location is blank', () => {
    const a = resolveEventAddress(ev({ venue_name: 'Unknown Site', venue_location: '', evidence: structured }), []);
    expect(a).toMatchObject({ basis: 'event_structured', postalCode: 'AB1 2CD', streetAddress: '1 Test Lane', sourceUrl: 'https://venue.example/contact' });
    expect(formatEventAddress(a!)).toBe('1 Test Lane, Testford, AB1 2CD');
  });

  it('returns nothing when no address is available', () => {
    expect(resolveEventAddress(ev({ venue_name: 'Unknown Site' }), registry)).toBeNull();
  });

  it('does not treat free-text venue_location as a verified address', () => {
    expect(resolveEventAddress(ev({ venue_name: 'Unknown Site', venue_location: '1 Test Lane, Testford, AB1 2CD' }), registry)).toBeNull();
  });

  it('rejects structured addresses that are unverified, unsourced or have no valid postcode', () => {
    const bad = [
      { ...structured.address, verified: false },
      { ...structured.address, verified: 'true' },
      { ...structured.address, sourceUrl: undefined },
      { ...structured.address, sourceUrl: 'javascript:alert(1)' },
      { ...structured.address, postalCode: 'somewhere near AB1 2CD' },
      { ...structured.address, postalCode: '' },
      { verified: true, sourceUrl: 'https://venue.example', postalCode: 'AB1 2CD' },
    ];
    for (const address of bad) {
      expect(resolveEventAddress(ev({ venue_name: 'Unknown Site', evidence: { address } }), [])).toBeNull();
    }
  });

  it('falls back to a uniquely matched official venue address with provenance', () => {
    const a = resolveEventAddress(ev({ venue_name: 'test woods' }), registry);
    expect(a).toMatchObject({ basis: 'official_venue', postalCode: 'ZZ9 9ZZ', sourceUrl: 'https://testwoods.example/find-us' });
  });

  it('refuses an ambiguous venue match', () => {
    const two = [...registry, { ...registry[0], venueName: 'Test Woods', aliases: [], postalCode: 'ZZ8 8ZZ' }];
    expect(resolveEventAddress(ev({ venue_name: 'Test Woods' }), two)).toBeNull();
  });

  it('refuses a venue entry without provenance', () => {
    expect(resolveEventAddress(ev(), [{ ...registry[0], sourceUrl: '' }])).toBeNull();
    expect(resolveEventAddress(ev(), [{ ...registry[0], verifiedOn: '' }])).toBeNull();
  });

  it('refuses when the listing names a conflicting postcode', () => {
    expect(resolveEventAddress(ev({ venue_location: 'Sampleton ZZ1 1AA' }), registry)).toBeNull();
    expect(resolveEventAddress(ev({ venue_location: 'Testford, XX1 1XX', evidence: structured }), [])).toBeNull();
  });

  it('accepts a listing location that agrees or names no postcode', () => {
    expect(resolveEventAddress(ev({ venue_location: 'Sampleton, zz99zz' }), registry)).not.toBeNull();
    expect(resolveEventAddress(ev({ venue_location: 'Sampleton' }), registry)).not.toBeNull();
  });

  it('ships no unverified venue addresses', () => {
    for (const v of VERIFIED_VENUE_ADDRESSES) {
      expect(v.sourceUrl).toMatch(/^https?:\/\//);
      expect(v.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(extractPostcodes(v.postalCode)).toHaveLength(1);
    }
  });
});

describe('buildEventJsonLd', () => {
  const url = 'https://findawalkon.com/events/e1';
  it('emits nothing without a verified address', () => {
    expect(buildEventJsonLd(ev({ venue_location: 'Sampleton' }), { latitude: 52, longitude: -1 }, null, url)).toBeNull();
  });

  it('puts the address only on location, never nested under performer', () => {
    const a = resolveEventAddress(ev(), registry);
    const s = buildEventJsonLd(ev(), { website: 'https://testwoods.example', latitude: 52, longitude: -1 }, a, url) as any;
    expect(s.location.address).toEqual({ '@type': 'PostalAddress', streetAddress: '9 Forest Road', addressLocality: 'Sampleton', postalCode: 'ZZ9 9ZZ', addressCountry: 'GB' });
    expect(s.performer.location).toBeUndefined();
    expect(s.organizer.location).toBeUndefined();
    expect(JSON.stringify(s).match(/PostalAddress/g)).toHaveLength(1);
  });
});
