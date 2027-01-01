import type { PaintballEvent } from '@/types/events';
import { EVENT_TYPE_LABELS } from '@/types/events';
import { resolveEventAddress } from './eventAddress';
import { VERIFIED_VENUE_ADDRESSES, type VerifiedVenueAddress } from './verifiedVenueAddresses';

interface VenueInfo {
  website?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

/** Evidence states in which an event must not be advertised to search engines. */
const WITHHELD_STATUSES = new Set(['quarantined', 'contradicted', 'stale', 'unavailable']);

/**
 * The ONLY place Event structured data is built. It resolves the address
 * itself, so a caller cannot pass in an unverified one. Returns null when the
 * event has no verified address, its evidence is stale/contradicted/hidden,
 * or its date is not a real date.
 */
export function buildEventJsonLd(
  event: PaintballEvent,
  venue: VenueInfo | null,
  canonicalUrl: string,
  registry: VerifiedVenueAddress[] = VERIFIED_VENUE_ADDRESSES,
): Record<string, unknown> | null {
  if (WITHHELD_STATUSES.has(event.verification_status)) return null;
  if (!event.title?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(event.event_date ?? '') || Number.isNaN(Date.parse(event.event_date))) return null;
  const address = resolveEventAddress(event, registry);
  if (!address) return null;
  const website = venue?.website ?? null;

  const location: Record<string, unknown> = {
    '@type': 'Place',
    name: event.venue_name,
    address: {
      '@type': 'PostalAddress',
      ...(address.streetAddress ? { streetAddress: address.streetAddress } : {}),
      ...(address.addressLocality ? { addressLocality: address.addressLocality } : {}),
      ...(address.addressRegion ? { addressRegion: address.addressRegion } : {}),
      postalCode: address.postalCode,
      addressCountry: 'GB',
    },
  };
  if (venue?.latitude != null && venue?.longitude != null) {
    location.geo = { '@type': 'GeoCoordinates', latitude: venue.latitude, longitude: venue.longitude };
  }

  const host = { '@type': 'Organization', name: event.venue_name, ...(website ? { url: website } : {}) };

  const priceMatch = event.price_info?.match(/£\s*(\d+(?:\.\d+)?)/);
  const price = priceMatch?.[1];
  const isFree = /\bfree\b/i.test(event.price_info ?? '') || (price !== undefined && Number(price) === 0);

  const offers = event.price_info || event.booking_url || website
    ? {
        '@type': 'Offer',
        availability: 'https://schema.org/InStock',
        url: event.booking_url || website || canonicalUrl,
        ...(event.price_info ? { description: event.price_info } : {}),
        ...(price ? { price, priceCurrency: 'GBP' } : {}),
        ...(website ? { seller: { '@type': 'Organization', name: event.venue_name, url: website } } : {}),
      }
    : undefined;

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    description: event.description ?? `${EVENT_TYPE_LABELS[event.event_type]} paintball event at ${event.venue_name}.`,
    image: event.image_url ?? undefined,
    startDate: event.start_time ? `${event.event_date}T${event.start_time}` : event.event_date,
    endDate: event.end_time ? `${event.event_date}T${event.end_time}` : undefined,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    inLanguage: 'en-GB',
    isAccessibleForFree: isFree,
    url: canonicalUrl,
    location,
    organizer: host,
    // The host venue, with no location of its own: the only place is `location` above.
    performer: host,
    about: { '@type': 'Thing', name: 'Paintball' },
    ...(offers ? { offers } : {}),
  };
}

/**
 * Listing pages (home, regions) link to event pages with a plain ItemList.
 * Full Event objects live only on each event's own page.
 */
export function buildEventLinkListJsonLd(
  events: Array<Pick<PaintballEvent, 'id' | 'title'>>,
  siteOrigin: string,
  name?: string,
): Record<string, unknown> | null {
  if (events.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    ...(name ? { name } : {}),
    itemListElement: events.map((e, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: `${siteOrigin}/events/${e.id}`,
      name: e.title,
    })),
  };
}
