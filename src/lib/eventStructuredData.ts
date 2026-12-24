import type { PaintballEvent } from '@/types/events';
import type { VenueDetails } from '@/hooks/useVenueDetails';

const SITE_ORIGIN = 'https://findawalkon.com';
const UK_POSTCODE = /\b(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})\b/gi;
type LocationEvent = Pick<PaintballEvent, 'venue_name' | 'venue_location'>;
type LocationVenue = Pick<VenueDetails, 'name' | 'location' | 'latitude' | 'longitude'>;

function normalized(value: string | null | undefined) {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Keep the source's address intact; only extract fields we can identify.
 * A UK postcode is necessary here: a town/region alone isn't a venue address. */
function postalAddress(raw: string | null | undefined) {
  const text = raw?.trim();
  if (!text) return null;
  const matches = [...text.matchAll(UK_POSTCODE)];
  if (matches.length !== 1) return null;
  const match = matches[0];
  const before = text.slice(0, match.index).replace(/[\s,;-]+$/, '').trim();
  const after = text.slice(match.index! + match[0].length).replace(/^[\s,;-]+/, '').trim();
  // Do not guess when a source describes two possible locations or gives no locality.
  if (!before || (after && !/^(?:UK|United Kingdom|Great Britain|England|Scotland|Wales|Northern Ireland)$/i.test(after))) return null;
  if (/\b(?:tbc|tbd|unknown|to be confirmed|not confirmed)\b/i.test(text)) return null;
  const postcode = match[0].replace(/\s/g, '').toUpperCase();
  const parts = before.split(',').map(x => x.trim()).filter(Boolean);
  const locality = parts[parts.length - 1];
  if (!locality) return null;
  // Preserve the complete text rather than guessing which preceding components are street/region.
  return {
    text,
    schema: {
      '@type': 'PostalAddress',
      name: text,
      addressLocality: locality,
      postalCode: postcode.slice(0, -3) + ' ' + postcode.slice(-3),
      addressCountry: 'GB',
    },
  };
}

/** Event-specific postcode takes priority (some venues have different entrances).
 * A directory address may fill a blank or compatible locality on an exact venue match.
 * Unresolved addresses suppress only rich-result markup, never the listing itself. */
export function resolveEventLocation(event: LocationEvent, venue?: LocationVenue | null) {
  const name = event.venue_name?.trim();
  if (!name) return null;
  const eventText = event.venue_location?.trim() || '';
  const specific = postalAddress(eventText);
  const matchingVenue = venue?.name === event.venue_name ? venue : null;
  const directory = postalAddress(matchingVenue?.location);
  const compatible = !eventText || (
    [...eventText.matchAll(UK_POSTCODE)].length === 0 &&
    !/\b(?:tbc|tbd|unknown|to be confirmed|not confirmed)\b/i.test(eventText) &&
    normalized(eventText) !== '' &&
    (' ' + normalized(matchingVenue?.location) + ' ').includes(' ' + normalized(eventText) + ' ')
  );
  const selected = specific || (compatible ? directory : null);
  if (!selected) return null;
  // Directory coordinates need not identify the same entrance as an event-specific postcode.
  const useGeo = directory?.schema.postalCode === selected.schema.postalCode &&
    matchingVenue?.latitude != null && matchingVenue?.longitude != null &&
    Number.isFinite(matchingVenue.latitude) && Number.isFinite(matchingVenue.longitude) &&
    Math.abs(matchingVenue.latitude) <= 90 && Math.abs(matchingVenue.longitude) <= 180;
  return {
    addressText: selected.text,
    schema: {
      '@type': 'Place',
      name,
      address: selected.schema,
      ...(useGeo ? { geo: {
        '@type': 'GeoCoordinates',
        latitude: matchingVenue!.latitude,
        longitude: matchingVenue!.longitude,
      } } : {}),
    },
  };
}

/** Collection pages link to event leaf pages; never embed Event objects. */
export function buildEventItemList(events: readonly Pick<PaintballEvent, 'id'>[], name?: string) {
  const ids = [...new Set(events.map(event => event.id).filter(Boolean))];
  if (!ids.length) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    ...(name ? { name } : {}),
    itemListElement: ids.map((id, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: SITE_ORIGIN + '/events/' + encodeURIComponent(id),
    })),
  };
}

export function serializeJsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}
