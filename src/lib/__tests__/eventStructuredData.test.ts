import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildEventItemList, resolveEventLocation, serializeJsonLd } from '../eventStructuredData';

// Public listing snapshots: the production West Midlands/Birmingham search
// results (18–20 Dec 2026) and the imported Base44 catalogue, checked 24 Dec.
// The different postcode for Red V Blues is independently confirmed on its
// organiser's box office; it must not be replaced by the venue's main address.
const diamond = {
  id: '7779166d-a039-4635-94fa-41fdffbd513f',
  title: 'Diamond Wars special &quot;Christmas in the Corimbe&quot;',
  event_date: '2026-12-28',
  venue_name: 'NPF Bassetts Pole',
  venue_location: null,
  booking_url: 'https://www.npfbassettspole.com/paintballing/walk-on-paintball',
};
const red = {
  id: '5771f1f1-1ff8-449d-804e-2ff3ef074850',
  title: 'Red V Blues',
  event_date: '2027-07-23',
  venue_name: 'NPF Bassetts Pole',
  venue_location: 'Birmingham, B78 2BU',
  booking_url: 'https://www.tickettailor.com/events/goingpostalpaintball/2349416',
};
const february = {
  id: '37ed2287-1fd7-47df-83b2-afde9f78b4d4',
  title: 'February Walkon',
  event_date: '2027-02-21',
  venue_name: 'Mayhem Paintball',
  venue_location: null,
  booking_url: null,
};
const mayhem = {
  name: 'Mayhem Paintball',
  location: 'Abridge, Romford RM4 1AA',
  latitude: null,
  longitude: null,
};
const venue = {
  name: 'NPF Bassetts Pole',
  location: 'Bassetts Pole, Sutton Coldfield B75 5SA',
  // Synthetic coordinates, used solely to test entrance mismatch handling.
  latitude: 52.6,
  longitude: -1.8,
};

describe('physical event address regression', () => {
  it('reproduces the missing field from the original Diamond Wars builder', () => {
    const old = JSON.parse(JSON.stringify({ '@type': 'Event', location: {
      '@type': 'Place', name: diamond.venue_name, address: diamond.venue_location ?? undefined,
    } }));
    expect(old.location).not.toHaveProperty('address');
  });

  it('fills Diamond Wars from the exact matching directory venue', () => {
    const resolved = resolveEventLocation(diamond, venue);
    expect(resolved?.schema).toMatchObject({
      '@type': 'Place', name: diamond.venue_name,
      address: { '@type': 'PostalAddress', addressLocality: 'Sutton Coldfield', postalCode: 'B75 5SA', addressCountry: 'GB' },
    });
    expect(resolved?.addressText).toBe(venue.location);
    expect(resolved?.schema.geo).toBeDefined();
    expect(diamond.venue_location).toBeNull();
  });

  it('addresses the second exact Search Console item, February Walkon', () => {
    // Google’s crawled homepage object contained Place.name only.
    expect(resolveEventLocation(february, mayhem)?.schema.address).toMatchObject({
      '@type': 'PostalAddress', postalCode: 'RM4 1AA', addressLocality: 'Romford', addressCountry: 'GB',
    });
    expect(february.booking_url).toBeNull();
    expect(resolveEventLocation(february, venue)).toBeNull();
  });

  it('honours the organiser’s Red V Blues postcode and excludes conflicting venue geo', () => {
    const resolved = resolveEventLocation(red, venue);
    expect(resolved?.schema.address).toMatchObject({ postalCode: 'B78 2BU', addressLocality: 'Birmingham', addressCountry: 'GB' });
    expect(resolved?.addressText).toBe(red.venue_location);
    expect(resolved?.schema).not.toHaveProperty('geo');
  });

  it('can resolve an event-specific postal address before any venue request completes', () => {
    expect(resolveEventLocation(red)?.schema.address.postalCode).toBe('B78 2BU');
    expect(resolveEventLocation(diamond)).toBeNull();
  });

  it.each([null, '', '  ', 'West Midlands', 'Birmingham', 'Unknown', 'B75 5SA', 'Sutton Coldfield B75 5SA or B78 2BU', 'Sutton Coldfield B75 5SA TBC'])(
    'does not emit a misleading postal address for %s without directory evidence', (value) => {
      expect(resolveEventLocation({ ...diamond, venue_location: value })).toBeNull();
    },
  );

  it('uses a compatible locality but does not borrow a different venue or contradictory address', () => {
    expect(resolveEventLocation({ ...diamond, venue_location: 'Sutton Coldfield' }, venue)?.schema.address.postalCode).toBe('B75 5SA');
    expect(resolveEventLocation({ ...diamond, venue_location: 'London' }, venue)).toBeNull();
    expect(resolveEventLocation(diamond, { ...venue, name: 'Another venue' })).toBeNull();
    expect(resolveEventLocation(diamond, { ...venue, location: 'West Midlands' })).toBeNull();
    expect(resolveEventLocation({ ...diamond, venue_location: 'Sutton Coldfield B75 5SA or B78 2BU' }, venue)).toBeNull();
  });

  it('normalizes a lowercase unspaced UK postcode without inventing a street', () => {
    const resolved = resolveEventLocation({ ...red, venue_location: 'Birmingham b782bu, UK' });
    expect(resolved?.schema.address.postalCode).toBe('B78 2BU');
    expect(resolved?.schema.address).not.toHaveProperty('streetAddress');
  });
});

describe('event collections', () => {
  it('contains only leaf links, stable positions, and both unchanged event IDs', () => {
    const list = buildEventItemList([diamond, red, february, diamond], 'Upcoming events');
    expect(list?.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, url: 'https://findawalkon.com/events/' + diamond.id },
      { '@type': 'ListItem', position: 2, url: 'https://findawalkon.com/events/' + red.id },
      { '@type': 'ListItem', position: 3, url: 'https://findawalkon.com/events/' + february.id },
    ]);
    expect(JSON.stringify(list)).not.toMatch(/"@type":"Event"/);
    expect(buildEventItemList([])).toBeNull();
  });

  it('escapes data that could close a JSON-LD script without losing the original value', () => {
    const value = { name: '</script><script>alert(1)</script>&' };
    expect(serializeJsonLd(value)).not.toContain('<');
    expect(JSON.parse(serializeJsonLd(value))).toEqual(value);
  });

  it.each(['src/pages/Index.tsx','src/pages/RegionPage.tsx','src/pages/CityPage.tsx'])(
    '%s uses link-only collection markup', path => {
      const code = readFileSync(path, 'utf8');
      expect(code).toContain('buildEventItemList(');
      expect(code).not.toMatch(/['"]@type['"]\s*:\s*['"]Event['"]/);
    },
  );

  it('quick-view dialogs do not emit Event markup or Helmet scripts', () => {
    const code = readFileSync('src/components/EventDetailDialog.tsx', 'utf8');
    expect(code).not.toContain('application/ld+json');
    expect(code).toContain('/events/${event.id}');
  });
});
