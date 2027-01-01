/**
 * Official venue addresses that have been independently checked against the
 * venue's own website. Every entry must carry its provenance (`sourceUrl`,
 * `verifiedOn`). Never add an address from memory, a map search or a guess.
 *
 * Intentionally empty until the owner supplies checked addresses: an event
 * whose address cannot be confirmed gets no Event structured data at all.
 */
export interface VerifiedVenueAddress {
  /** Exact venue name as used on listings. */
  venueName: string;
  /** Other spellings of the same venue used on listings. */
  aliases?: string[];
  streetAddress?: string;
  addressLocality: string;
  addressRegion?: string;
  /** Full UK postcode. */
  postalCode: string;
  /** Official venue/organiser page the address was read from. */
  sourceUrl: string;
  /** Date checked, YYYY-MM-DD. */
  verifiedOn: string;
}

export const VERIFIED_VENUE_ADDRESSES: VerifiedVenueAddress[] = [];
