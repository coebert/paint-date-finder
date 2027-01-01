import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';

const ID = '11111111-2222-4333-8444-555555555555';
const state: { result: Record<string, unknown>; calledWith: unknown[] } = { result: {}, calledWith: [] };

vi.mock('@/hooks/useEvents', () => ({
  useEventById: (id: unknown) => {
    state.calledWith.push(id);
    return { data: undefined, isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), ...state.result };
  },
}));
vi.mock('@/hooks/useVenueDetails', () => ({ useVenueDetails: () => ({ data: new Map() }) }));
vi.mock('@/components/RecapGallery', () => ({ RecapGallery: () => null }));
vi.mock('@/components/CppsRoundStandings', () => ({ CppsRoundStandings: () => null }));
vi.mock('@/components/FlagEventDialog', () => ({ FlagEventDialog: () => null }));
vi.mock('@/components/EventSourceBadge', () => ({ EventSourceBadge: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import EventDetail from '../EventDetail';

const baseEvent = {
  id: ID, title: 'Synthetic Walk-On', event_type: 'walk_on', event_date: '2027-03-07',
  start_time: null, end_time: null, venue_name: 'Synthetic Site', venue_location: null,
  description: null, price_info: null, booking_url: null, image_url: null, source_url: null,
  is_verified: true, verification_status: 'human_reviewed', evidence: {},
};
const verifiedAddress = {
  verified: true, sourceUrl: 'https://venue.example/contact',
  streetAddress: '1 Test Lane', addressLocality: 'Testford', postalCode: 'AB1 2CD',
};

const show = (path = `/events/${ID}`) =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/events/:id" element={<EventDetail />} /></Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content');
const eventSchemas = () =>
  [...document.head.querySelectorAll('script[type="application/ld+json"]')]
    .map((s) => JSON.parse(s.textContent || '{}'))
    .filter((j) => j['@type'] === 'Event');

describe('EventDetail SEO', () => {
  beforeEach(() => { state.result = {}; state.calledWith = []; });
  afterEach(() => { cleanup(); document.head.innerHTML = ''; });

  it('emits one Event schema using a structured-only address, and shows the same address on the page', async () => {
    state.result = { data: { ...baseEvent, venue_location: '', evidence: { address: verifiedAddress } } };
    show();
    await waitFor(() => expect(eventSchemas()).toHaveLength(1));
    const [schema] = eventSchemas();
    expect(schema.location.address).toEqual({
      '@type': 'PostalAddress', streetAddress: '1 Test Lane', addressLocality: 'Testford', postalCode: 'AB1 2CD', addressCountry: 'GB',
    });
    expect(schema.performer.location).toBeUndefined();
    expect(screen.getByText(/1 Test Lane, Testford, AB1 2CD/)).toBeInTheDocument();
    expect(robots()).toBe('index,follow');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`https://findawalkon.com/events/${ID}`);
  });

  it.each([
    ['absent', { venue_location: null, evidence: {} }],
    ['listing text only (unverified)', { venue_location: 'Testford, AB1 2CD', evidence: {} }],
    ['structured but unverified', { evidence: { address: { ...verifiedAddress, verified: false } } }],
    ['conflicting postcode', { venue_location: 'Otherton XX1 1XX', evidence: { address: verifiedAddress } }],
  ])('emits no Event schema when the address is %s, but keeps the page indexable and unchanged', async (_label, over) => {
    state.result = { data: { ...baseEvent, ...over } };
    show();
    await waitFor(() => expect(robots()).toBe('index,follow'));
    expect(eventSchemas()).toHaveLength(0);
    expect(document.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(1); // breadcrumb only
    expect(screen.getByRole('heading', { name: 'Synthetic Walk-On' })).toBeInTheDocument();
    const listed = (over as { venue_location?: string | null }).venue_location;
    if (listed) expect(screen.getAllByText(new RegExp(listed)).length).toBeGreaterThan(0);
  });

  it('emits one Event schema for a checked venue and shows that same address', async () => {
    state.result = { data: { ...baseEvent, venue_name: 'Mayhem Paintball', venue_location: 'Essex', source_url: 'https://www.mayhempaintball.co.uk/book/category/51' } };
    show();
    await waitFor(() => expect(eventSchemas()).toHaveLength(1));
    expect(eventSchemas()[0].location.address).toMatchObject({ streetAddress: 'Pryors Farm, Patch Park', addressLocality: 'Abridge', postalCode: 'RM4 1AA' });
    expect(screen.getByText(/Pryors Farm, Patch Park, Abridge, Essex, RM4 1AA/)).toBeInTheDocument();
  });

  it.each([
    ['organiser gives a different address (Going Postal at NPF)', { title: "Going Postal's Red V Blues", venue_name: 'NPF Bassetts Pole', source_url: 'https://www.tickettailor.com/events/goingpostalpaintball' }],
    ['a similarly named but different venue', { venue_name: 'Mayhem Paintball Office', source_url: 'https://www.mayhempaintball.co.uk/x' }],
    ['a stale listing', { venue_name: 'Mayhem Paintball', source_url: 'https://www.mayhempaintball.co.uk/x', verification_status: 'stale' }],
  ])('emits no Event schema when %s', async (_label, over) => {
    state.result = { data: { ...baseEvent, ...over } };
    show();
    await waitFor(() => expect(robots()).toBe('index,follow'));
    expect(eventSchemas()).toHaveLength(0);
    expect(document.head.innerHTML).not.toMatch(/B75 5SA|B78 2BU|RM4 1AA/);
  });

  it('marks a missing event as not found with noindex,follow', async () => {
    state.result = { data: null };
    show();
    expect(screen.getByRole('heading', { name: 'Event not found' })).toBeInTheDocument();
    await waitFor(() => expect(robots()).toBe('noindex,follow'));
    expect(eventSchemas()).toHaveLength(0);
  });

  it('treats a malformed id as not found without querying', async () => {
    show('/events/not-a-real-id');
    expect(screen.getByRole('heading', { name: 'Event not found' })).toBeInTheDocument();
    await waitFor(() => expect(robots()).toBe('noindex,follow'));
    expect(state.calledWith).toEqual([undefined]);
  });

  it('shows a retryable error, not "not found" and not noindex, when the lookup fails', async () => {
    const refetch = vi.fn();
    state.result = { data: undefined, isError: true, refetch };
    show();
    expect(screen.queryByText('Event not found')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "We couldn't load this event" })).toBeInTheDocument();
    await waitFor(() => expect(robots()).toBe('index,follow'));
    expect(eventSchemas()).toHaveLength(0);
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(refetch).toHaveBeenCalled();
  });
});
