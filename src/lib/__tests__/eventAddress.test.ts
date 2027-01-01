import { describe, it, expect } from 'vitest';
import { resolveEventAddress, formatEventAddress, extractPostcodes } from '../eventAddress';
import { buildEventJsonLd, buildEventLinkListJsonLd } from '../eventJsonLd';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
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
  { venueName: 'Test Woods Paintball', aliases: ['Test Woods'], streetAddress: '9 Forest Road', addressLocality: 'Sampleton', postalCode: 'ZZ9 9ZZ', sourceUrl: 'https://testwoods.example/find-us', verifiedOn: '2026-12-30', officialHosts: ['testwoods.example'] },
];
const ev = (over: Record<string, unknown> = {}) =>
  ({ id: 'e1', title: 'Test Day', event_type: 'walk_on', event_date: '2027-03-07', venue_name: 'Test Woods Paintball', venue_location: null, evidence: {}, verification_status: 'human_reviewed', source_url: 'https://www.testwoods.example/events/test-day', ...over }) as unknown as PaintballEvent;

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

describe('corroboration of venue addresses', () => {
  it('needs the event to be sourced from the venue’s official site', () => {
    expect(resolveEventAddress(ev({ source_url: null }), registry)).toBeNull();
    expect(resolveEventAddress(ev({ source_url: 'https://tickets.example/test-day' }), registry)).toBeNull();
    expect(resolveEventAddress(ev({ source_url: 'https://nottestwoods.example/x' }), registry)).toBeNull();
    expect(resolveEventAddress(ev({ source_url: 'https://book.testwoods.example/x' }), registry)).not.toBeNull();
  });
});

describe('checked venue addresses (owner-verified 01/01/2027)', () => {
  const real = (over: Record<string, unknown>) => resolveEventAddress(ev({ venue_location: '', ...over }));

  it('Mayhem Paintball resolves to its official address', () => {
    const a = real({ venue_name: 'Mayhem Paintball', title: 'Walk-On', source_url: 'https://www.mayhempaintball.co.uk/book/category/51' });
    expect(a && formatEventAddress(a)).toBe('Pryors Farm, Patch Park, Abridge, Essex, RM4 1AA');
    expect(a?.sourceUrl).toBe('https://www.mayhempaintball.co.uk/paintballing-essex');
  });

  it('Warped Paintball Club, Cosford resolves from the organiser event page', () => {
    const a = real({ venue_name: 'Warped Paintball Club, Cosford', title: 'Warped North v South Festival 2027', source_url: 'https://www.warpedgear.com/event-details/warped-north-v-south-festival-2027' });
    expect(a && formatEventAddress(a)).toBe('Castle Wood, Newport Road, Cosford, Shifnal, TF11 8PN');
  });

  it('NPF Bassetts Pole resolves for an event on the venue’s own site', () => {
    const a = real({ venue_name: 'NPF Bassetts Pole', title: 'Diamond Wars', source_url: 'https://www.npfbassettspole.com/paintballing/diamond-wars-scenario-paintball' });
    expect(a && formatEventAddress(a)).toBe('Trickley Coppice, London Road, Bassetts Pole, Sutton Coldfield, B75 5SA');
  });

  it('Going Postal’s Red V Blues at NPF is suppressed whatever its source link', () => {
    for (const source_url of [
      'https://www.tickettailor.com/events/goingpostalpaintball',
      'https://www.tickettailor.com/events/goingpostalpaintball/123456',
      'https://www.npfbassettspole.com/events',
      null,
    ]) {
      expect(real({ venue_name: 'NPF Bassetts Pole', title: "Going Postal's Red V Blues", source_url })).toBeNull();
      expect(real({ venue_name: 'NPF Bassetts Pole', title: 'Red vs Blue 2027', source_url })).toBeNull();
    }
  });

  it('does not match similarly named but different venues', () => {
    for (const venue_name of ['Mayhem Paintball Office', 'Mayhem Airsoft', 'Mayhem', 'Warped Sports', 'NPF', 'Bassetts Pole Paintball']) {
      expect(real({ venue_name, source_url: 'https://www.mayhempaintball.co.uk/x' })).toBeNull();
    }
  });

  it('does not borrow one venue’s address via another venue’s source', () => {
    expect(real({ venue_name: 'Mayhem Paintball', source_url: 'https://www.npfbassettspole.com/contact' })).toBeNull();
  });

  it('every shipped entry has a full address, provenance and a unique name', () => {
    const names = VERIFIED_VENUE_ADDRESSES.flatMap((v) => [v.venueName, ...(v.aliases ?? [])].map((n) => n.toLowerCase().replace(/[^a-z0-9]/g, '')));
    expect(new Set(names).size).toBe(names.length);
    for (const v of VERIFIED_VENUE_ADDRESSES) {
      expect(v.streetAddress.trim()).not.toBe('');
      expect(v.officialHosts.length).toBeGreaterThan(0);
    }
  });
});

describe('buildEventJsonLd', () => {
  const url = 'https://findawalkon.com/events/e1';
  const venue = { website: 'https://testwoods.example', latitude: 52, longitude: -1 };

  it('emits nothing without a verified address', () => {
    expect(buildEventJsonLd(ev({ venue_name: 'Unknown Site', venue_location: 'Sampleton' }), venue, url, registry)).toBeNull();
  });

  it('puts the address only on location, never nested under performer', () => {
    const s = buildEventJsonLd(ev(), venue, url, registry) as any;
    expect(s.location.address).toEqual({ '@type': 'PostalAddress', streetAddress: '9 Forest Road', addressLocality: 'Sampleton', postalCode: 'ZZ9 9ZZ', addressCountry: 'GB' });
    expect(s.performer.location).toBeUndefined();
    expect(s.organizer.location).toBeUndefined();
    expect(JSON.stringify(s).match(/PostalAddress/g)).toHaveLength(1);
    expect(JSON.stringify(s).match(/"@type":"Event"/g)).toHaveLength(1);
  });

  it.each(['quarantined', 'contradicted', 'stale', 'unavailable'])('withholds schema for a %s event even with a verified address', (verification_status) => {
    expect(buildEventJsonLd(ev({ verification_status }), venue, url, registry)).toBeNull();
  });

  it.each(['source_confirmed', 'human_reviewed', 'needs_evidence'])('does not withhold valid markup for a %s event', (verification_status) => {
    expect(buildEventJsonLd(ev({ verification_status }), venue, url, registry)).not.toBeNull();
  });

  it('refuses an impossible date', () => {
    expect(buildEventJsonLd(ev({ event_date: 'next Sunday' }), venue, url, registry)).toBeNull();
  });

  it('emits real markup for a real checked venue', () => {
    const s = buildEventJsonLd(ev({ venue_name: 'Mayhem Paintball', source_url: 'https://www.mayhempaintball.co.uk/book/category/51' }), null, url) as any;
    expect(s.location.address.postalCode).toBe('RM4 1AA');
  });
});

describe('Event markup is emitted from one place only', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return f === '__tests__' || f === 'integrations' ? [] : walk(p);
      return /\.(ts|tsx)$/.test(p) && !/\.test\./.test(p) ? [p] : [];
    });

  it('no file other than eventJsonLd.ts declares an Event type', () => {
    const offenders = walk('src').filter((p) => /['"]@type['"]\s*:\s*['"](Event|SportsEvent)['"]/.test(readFileSync(p, 'utf-8')));
    expect(offenders.map((p) => p.replace(/\\/g, '/'))).toEqual(['src/lib/eventJsonLd.ts']);
  });

  it('the event pop-up emits no structured data', () => {
    expect(readFileSync('src/components/EventDetailDialog.tsx', 'utf-8')).not.toMatch(/ld\+json|Helmet/);
  });

  it('listing pages link to event pages without embedding Event objects', () => {
    const list = buildEventLinkListJsonLd([{ id: 'a', title: 'One' }, { id: 'b', title: 'Two' }], 'https://findawalkon.com') as any;
    expect(list['@type']).toBe('ItemList');
    expect(list.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, url: 'https://findawalkon.com/events/a', name: 'One' },
      { '@type': 'ListItem', position: 2, url: 'https://findawalkon.com/events/b', name: 'Two' },
    ]);
    expect(JSON.stringify(list)).not.toMatch(/"Event"|location|startDate/);
    expect(buildEventLinkListJsonLd([], 'https://findawalkon.com')).toBeNull();
    expect(readFileSync('src/pages/Index.tsx', 'utf-8')).toMatch(/buildEventLinkListJsonLd/);
  });
});
