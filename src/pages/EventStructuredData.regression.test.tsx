import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import RegionPage from './RegionPage';
import CityPage from './CityPage';
import EventDetail from './EventDetail';
import Index from './Index';
import { EventCard } from '@/components/EventCard';
import type { PaintballEvent } from '@/types/events';

const fixtures = vi.hoisted(() => ({
  venue: {
    id: 'venue-npf',
    name: 'NPF Bassetts Pole',
    location: 'Bassetts Pole, Sutton Coldfield B75 5SA',
    region: 'West Midlands',
    slug: 'npf-bassetts-pole',
    website: 'https://www.npfbassettspole.co.uk',
    latitude: 52.6,
    longitude: -1.8,
  },
  mayhem: {
    id: 'venue-mayhem',
    name: 'Mayhem Paintball',
    location: 'Abridge, Romford RM4 1AA',
    slug: 'mayhem-paintball',
    website: 'https://www.mayhempaintball.co.uk',
    latitude: null,
    longitude: null,
  },
  february: {
    id: '37ed2287-1fd7-47df-83b2-afde9f78b4d4',
    title: 'February Walkon',
    event_date: '2027-02-21',
    venue_name: 'Mayhem Paintball',
    venue_location: null,
    booking_url: null,
    source_url: 'https://www.mayhempaintball.co.uk/book/category/51',
    event_type: 'walk_on', start_time: null, end_time: null,
    is_verified: true, verification_status: 'source_confirmed',
  },
  events: [
    {
      id: '7779166d-a039-4635-94fa-41fdffbd513f',
      title: 'Diamond Wars special &quot;Christmas in the Corimbe&quot;',
      event_date: '2026-12-28',
      venue_name: 'NPF Bassetts Pole',
      venue_location: null,
      booking_url: 'https://www.npfbassettspole.com/paintballing/walk-on-paintball',
      event_type: 'scenario', start_time: null, end_time: null,
      is_verified: true, verification_status: 'source_confirmed',
      source_url: 'https://www.npfbassettspole.com/paintballing/walk-on-paintball',
    },
    {
      id: '5771f1f1-1ff8-449d-804e-2ff3ef074850',
      title: 'Red V Blues',
      event_date: '2027-07-23',
      venue_name: 'NPF Bassetts Pole',
      venue_location: 'Birmingham, B78 2BU',
      booking_url: 'https://www.tickettailor.com/events/goingpostalpaintball/2349416',
      event_type: 'scenario', start_time: '14:00', end_time: null,
      is_verified: true, verification_status: 'source_confirmed',
      source_url: 'https://www.tickettailor.com/events/goingpostalpaintball/2349416',
    },
  ],
  useDirectory: true,
  eventFetchFails: false,
  refetch: vi.fn(),
}));

vi.mock('@/hooks/useEvents', () => ({
  useEvents: (filters?: { regionVenues?: string[] }) => ({
    data: filters?.regionVenues ? fixtures.events : [...fixtures.events, fixtures.february],
    isLoading: false, isError: false,
  }),
  useVenues: () => ({ data: [fixtures.venue.name, fixtures.mayhem.name] }),
  useEventById: (id: string) => ({
    data: fixtures.eventFetchFails ? undefined : [...fixtures.events, fixtures.february].find(e => e.id === id),
    isLoading: false, isError: fixtures.eventFetchFails, refetch: fixtures.refetch,
  }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === 'venues-by-region' || queryKey[0] === 'venues-by-city' ? [fixtures.venue] : undefined,
    isLoading: false, isError: false,
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useVenueDetails', () => ({
  useVenueDetails: () => ({
    data: fixtures.useDirectory ? new Map<string, unknown>([[fixtures.venue.name, fixtures.venue],[fixtures.mayhem.name, fixtures.mayhem]]) : undefined,
  }),
}));
vi.mock('@/hooks/useRegionOverride', () => ({ useRegionOverride: () => ({ data: null }) }));
vi.mock('@/hooks/useAuth', () => ({ useIsAdmin: () => ({ data: false }) }));
vi.mock('@/hooks/useEventFlags', () => ({
  useFlaggedEventIds: () => ({ data: new Set() }),
  useWithdrawFlag: () => ({ mutate: vi.fn() }),
  getStoredFlagForEvent: () => null,
}));
// Isolate the route's actual head and cards from map, tracking, auth, and mutating UI.
vi.mock('@/hooks/useRegions', () => ({ useRegions: () => ({ data: undefined }) }));
vi.mock('@/hooks/useVisitTracking', () => ({ useVisitTracking: () => {} }));
vi.mock('@/hooks/useUserLocation', () => ({ useUserLocation: () => ({ coords: null, radiusMiles: 25 }) }));
vi.mock('@/hooks/useVenueGeo', () => ({ useVenueGeo: () => () => null }));
vi.mock('@/hooks/useEventFiltersUrl', () => ({ useEventFiltersUrl: () => ({ view: 'list' }) }));
vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/FilterBar', () => ({ FilterBar: () => null }));
vi.mock('@/components/WeekendStrip', () => ({ WeekendStrip: () => null }));
vi.mock('@/components/EventCalendar', () => ({ EventCalendar: () => null }));
vi.mock('@/components/EventMap', () => ({ EventMap: () => null }));
vi.mock('@/components/EventList', () => ({
  EventList: ({ events }: { events: PaintballEvent[] }) => <>{events.map(e => <EventCard key={e.id} event={e} />)}</>,
}));
vi.mock('@/components/EventEditDialog', () => ({ EventEditDialog: () => null }));
vi.mock('@/components/AddEventDialog', () => ({ AddEventDialog: () => null }));
vi.mock('@/components/SubmitEventDialog', () => ({ SubmitEventDialog: () => null }));
vi.mock('@/components/Hero', () => ({ Hero: () => null }));
vi.mock('@/components/HeroBackground', () => ({ HeroBackground: () => null, heroPreload: {} }));
vi.mock('@/components/FlagEventDialog', () => ({ FlagEventDialog: () => null }));
vi.mock('@/components/CppsRoundStandings', () => ({ CppsRoundStandings: () => null }));
vi.mock('@/components/RecapGallery', () => ({ RecapGallery: () => null }));

const schemas = () => Array.from(document.head.querySelectorAll('script[type="application/ld+json"]')).map(s => JSON.parse(s.textContent!));
function page(url: string) {
  return render(<HelmetProvider><MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/" element={<Index />} />
    <Route path="/paintball/:slug" element={<RegionPage />} />
    <Route path="/paintball/city/:slug" element={<CityPage />} />
    <Route path="/events/:id" element={<EventDetail />} />
  </Routes></MemoryRouter></HelmetProvider>);
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T12:00:00Z'));
  fixtures.useDirectory = true;
  fixtures.eventFetchFails = false;
  fixtures.refetch.mockClear();
});
afterEach(() => {
  cleanup();
  document.head.querySelectorAll('[data-rh="true"]').forEach(el => el.remove());
  vi.useRealTimers();
});

describe('regional event structured data regression (real route components)', () => {
  it('homepage no longer nests malformed Event items for either affected listing', async () => {
    page('/');
    const events = [...fixtures.events, fixtures.february];
    for (const e of events) {
      expect(screen.getByRole('link', { name: e.title })).toHaveAttribute('href', '/events/' + e.id);
    }
    expect(screen.getAllByRole('link', { name: /Book Now/ }).map(a => a.getAttribute('href'))).toEqual(fixtures.events.map(e => e.booking_url));
    await waitFor(() => {
      const list = schemas().find(s => s['@type'] === 'ItemList');
      expect(list?.itemListElement.map((item: {url:string}) => item.url)).toEqual(events.map(e => 'https://findawalkon.com/events/' + e.id));
    });
    expect(JSON.stringify(schemas())).not.toMatch(/"@type":"Event"/);
    expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://findawalkon.com/');
  });

  it.each(['/paintball/west-midlands','/paintball/city/birmingham'])('%s retains both listings and booking links, but only link-list JSON-LD', async url => {
    page(url);
    for (const e of fixtures.events) {
      expect(screen.getByRole('link', { name: e.title })).toHaveAttribute('href', '/events/' + e.id);
    }
    expect(screen.getAllByRole('link', { name: /Book Now/ }).map(a => a.getAttribute('href'))).toEqual(fixtures.events.map(e => e.booking_url));
    await waitFor(() => {
      const list = schemas().find(s => s['@type'] === 'ItemList');
      expect(list?.itemListElement.map((item: {url:string}) => item.url)).toEqual(fixtures.events.map(e => 'https://findawalkon.com/events/' + e.id));
    });
    expect(JSON.stringify(schemas())).not.toMatch(/"@type":"Event"/);
    expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://findawalkon.com' + url);
  });

  it.each([
    [0, 'B75 5SA'],
    [1, 'B78 2BU'],
  ])('event %s emits one addressed Event with the original booking URL', async (i, postcode) => {
    const event = fixtures.events[i as number];
    page('/events/' + event.id);
    expect(screen.getByRole('heading', { name: event.title })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Book Now/ })).toHaveAttribute('href', event.booking_url);
    await waitFor(() => {
      const entries = schemas().filter(s => s['@type'] === 'Event');
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        url: 'https://findawalkon.com/events/' + event.id,
        name: event.title,
        location: { '@type': 'Place', name: event.venue_name, address: { '@type': 'PostalAddress', postalCode: postcode, addressCountry: 'GB' } },
        offers: { url: event.booking_url },
      });
      if (postcode === 'B78 2BU') expect(entries[0].location).not.toHaveProperty('geo');
    });
    expect(screen.getAllByText(new RegExp(postcode as string)).length).toBeGreaterThan(0);
  });

  it('February Walkon renders its real venue postcode without adding an event booking link', async () => {
    const e = fixtures.february;
    page('/events/' + e.id);
    expect(screen.getByRole('heading', { name: e.title })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Book Now/ })).toBeNull();
    await waitFor(() => expect(schemas().filter(s => s['@type'] === 'Event')).toHaveLength(1));
    expect(schemas().find(s => s['@type'] === 'Event').location.address.postalCode).toBe('RM4 1AA');
    expect(screen.getAllByText(/RM4 1AA/).length).toBeGreaterThan(0);
  });

  it('keeps an addressless event indexable and bookable while withholding malformed Event metadata', async () => {
    fixtures.useDirectory = false;
    const e = fixtures.events[0];
    page('/events/' + e.id);
    expect(screen.getByRole('heading', { name: e.title })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Book Now/ })).toHaveAttribute('href', e.booking_url);
    await waitFor(() => expect(schemas().some(s => s['@type'] === 'BreadcrumbList')).toBe(true));
    expect(schemas().filter(s => s['@type'] === 'Event')).toHaveLength(0);
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'index,follow');
  });

  it('does not mark an existing event noindex on a transient data failure', async () => {
    fixtures.eventFetchFails = true;
    const id = fixtures.events[0].id;
    page('/events/' + id);
    expect(screen.getByRole('heading', { name: 'Event temporarily unavailable' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Event not found' })).toBeNull();
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'index,follow'));
    expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://findawalkon.com/events/' + id);
    expect(schemas().filter(s => s['@type'] === 'Event')).toHaveLength(0);
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(fixtures.refetch).toHaveBeenCalledOnce();
  });

  it('keeps genuinely missing events noindex', async () => {
    page('/events/missing-event');
    expect(screen.getByRole('heading', { name: 'Event not found' })).toBeInTheDocument();
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex,follow'));
  });

});
