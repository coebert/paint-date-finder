import type { PaintballEvent } from '@/types/events';
import { EVENT_TYPE_LABELS } from '@/types/events';
import type { ResolvedEventAddress } from './eventAddress';

interface VenueInfo {
  website?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

/**
 * Event structured data for an event page, or null when there is no verified
 * address: an Event without a valid location.address is never emitted.
 */
export function buildEventJsonLd(
  event: PaintballEvent,
  venue: VenueInfo | null,
  address: ResolvedEventAddress | null,
  canonicalUrl: string,
): Record<string, unknown> | null {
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
