import { VERIFIED_VENUE_ADDRESSES, type VerifiedVenueAddress } from './verifiedVenueAddresses';

export interface ResolvedEventAddress {
  streetAddress?: string;
  addressLocality?: string;
  addressRegion?: string;
  postalCode: string;
  /** Where the address came from. */
  basis: 'event_structured' | 'official_venue';
  sourceUrl: string;
}

interface AddressSource {
  venue_name: string;
  venue_location?: string | null;
  evidence?: unknown;
  title?: string | null;
  source_url?: string | null;
}

const POSTCODE_RE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/gi;

/** Normalised full UK postcodes found in free text ("b755sa" -> "B75 5SA"). */
export function extractPostcodes(text: string | null | undefined): string[] {
  if (!text) return [];
  const out = new Set<string>();
  for (const m of text.matchAll(POSTCODE_RE)) out.add(`${m[1]} ${m[2]}`.toUpperCase());
  return [...out];
}

function normalisePostcode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const found = extractPostcodes(value);
  // The whole value must be one postcode, not a sentence containing one.
  return found.length === 1 && value.replace(/\s+/g, '').length === found[0].length - 1 ? found[0] : null;
}

const text = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;

const isHttpUrl = (v: unknown): v is string => {
  if (typeof v !== 'string') return false;
  try {
    return ['http:', 'https:'].includes(new URL(v).protocol);
  } catch {
    return false;
  }
};

const nameKey = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');

/** A verified structured address stored with the event's own evidence. */
function fromEventEvidence(evidence: unknown): ResolvedEventAddress | null {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return null;
  const a = (evidence as Record<string, unknown>).address;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const r = a as Record<string, unknown>;
  if (r.verified !== true || !isHttpUrl(r.sourceUrl)) return null;
  const postalCode = normalisePostcode(r.postalCode);
  const streetAddress = text(r.streetAddress);
  const addressLocality = text(r.addressLocality);
  if (!postalCode || (!streetAddress && !addressLocality)) return null;
  return {
    streetAddress,
    addressLocality,
    addressRegion: text(r.addressRegion),
    postalCode,
    basis: 'event_structured',
    sourceUrl: r.sourceUrl,
  };
}

/** "www.Example.co.uk/Events/x" style key for a link: host without www, plus path. */
function linkKey(url: string | null | undefined): { host: string; full: string } | null {
  if (!isHttpUrl(url)) return null;
  const u = new URL(url);
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  return { host, full: `${host}${u.pathname}`.toLowerCase().replace(/\/+$/, '') };
}

const hostMatches = (host: string, official: string) => {
  const o = official.toLowerCase().replace(/^www\./, '');
  return host === o || host.endsWith(`.${o}`);
};

/**
 * Exactly one checked venue entry with provenance, corroborated by the event's
 * own source link and not contradicted by a known organiser address — or nothing.
 */
function fromVenueRegistry(event: AddressSource, registry: VerifiedVenueAddress[]): ResolvedEventAddress | null {
  const key = nameKey(event.venue_name ?? '');
  if (!key) return null;
  const matches = registry.filter((v) => [v.venueName, ...(v.aliases ?? [])].some((n) => nameKey(n) === key));
  if (matches.length !== 1) return null;
  const v = matches[0];
  const postalCode = normalisePostcode(v.postalCode);
  const addressLocality = text(v.addressLocality);
  const streetAddress = text(v.streetAddress);
  if (!postalCode || !addressLocality || !streetAddress || !isHttpUrl(v.sourceUrl) || !/^\d{4}-\d{2}-\d{2}$/.test(v.verifiedOn ?? '')) return null;

  // The event itself must be sourced from the venue/organiser's official site.
  const source = linkKey(event.source_url);
  if (!source || !(v.officialHosts ?? []).some((h) => hostMatches(source.host, h))) return null;

  // A known organiser page gives a different address for this event: do not choose between them.
  const contradicted = (v.conflicts ?? []).some(
    (c) => c.titlePattern.test(event.title ?? '') || source.full.startsWith(c.sourceMatch.toLowerCase()),
  );
  if (contradicted) return null;

  return {
    streetAddress,
    addressLocality,
    addressRegion: text(v.addressRegion),
    postalCode,
    basis: 'official_venue',
    sourceUrl: v.sourceUrl,
  };
}

/**
 * The one address used for both the visible event page and its structured
 * data. Returns null when nothing verified is available or when the listing's
 * own location text names a different postcode — never a guess.
 */
export function resolveEventAddress(
  event: AddressSource,
  registry: VerifiedVenueAddress[] = VERIFIED_VENUE_ADDRESSES,
): ResolvedEventAddress | null {
  const resolved = fromEventEvidence(event.evidence) ?? fromVenueRegistry(event, registry);
  if (!resolved) return null;
  const listed = extractPostcodes(event.venue_location);
  if (listed.length > 0 && !listed.every((p) => p === resolved.postalCode)) return null;
  return resolved;
}

export function formatEventAddress(a: ResolvedEventAddress): string {
  return [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode].filter(Boolean).join(', ');
}
