/**
 * Official venue addresses that have been independently checked against the
 * venue's or organiser's own pages. Every entry carries its provenance
 * (`sourceUrl`, `verifiedOn`). Never add an address from memory, a map search
 * or a guess, and never add a town-only location.
 *
 * An entry is only used for an event when:
 *  - the listing's venue name matches exactly one entry (name or alias),
 *  - the event's own source link is on one of the entry's `officialHosts`
 *    (so the event is corroborated as being at this venue), and
 *  - nothing contradicts it (see `conflicts` and the listing's own postcode).
 */
export interface VenueAddressConflict {
  /** Matches the event title of the contradicted event(s). */
  titlePattern: RegExp;
  /** Source host (and optional path prefix) of the contradicting organiser page. */
  sourceMatch: string;
  /** The different postcode that source gives. */
  postalCode: string;
  sourceUrl: string;
  note: string;
}

export interface VerifiedVenueAddress {
  /** Exact venue name as used on listings. */
  venueName: string;
  /** Other spellings of the same venue used on listings. */
  aliases?: string[];
  streetAddress: string;
  addressLocality: string;
  addressRegion?: string;
  /** Full UK postcode. */
  postalCode: string;
  /** Official venue/organiser page the address was read from. */
  sourceUrl: string;
  /** Further official pages confirming the same address. */
  alsoConfirmedBy?: string[];
  /** Date checked, YYYY-MM-DD. */
  verifiedOn: string;
  /** Hosts whose event pages corroborate "this event is at this venue". */
  officialHosts: string[];
  /** Known events at this venue whose organiser gives a different address. */
  conflicts?: VenueAddressConflict[];
}

// Checked by the owner on 01/01/2027 against the pages listed.
export const VERIFIED_VENUE_ADDRESSES: VerifiedVenueAddress[] = [
  {
    venueName: 'Mayhem Paintball',
    streetAddress: 'Pryors Farm, Patch Park',
    addressLocality: 'Abridge',
    addressRegion: 'Essex',
    postalCode: 'RM4 1AA',
    sourceUrl: 'https://www.mayhempaintball.co.uk/paintballing-essex',
    verifiedOn: '2027-01-01',
    officialHosts: ['mayhempaintball.co.uk'],
  },
  {
    venueName: 'Warped Paintball Club',
    aliases: ['Warped Paintball Club, Cosford'],
    streetAddress: 'Castle Wood, Newport Road, Cosford',
    addressLocality: 'Shifnal',
    postalCode: 'TF11 8PN',
    sourceUrl: 'https://www.warpedgear.com/event-details/warped-north-v-south-festival-2027',
    verifiedOn: '2027-01-01',
    officialHosts: ['warpedgear.com'],
  },
  {
    venueName: 'NPF Bassetts Pole',
    aliases: ['NPF Bassetts Pole Adventure Park'],
    streetAddress: 'Trickley Coppice, London Road, Bassetts Pole',
    addressLocality: 'Sutton Coldfield',
    postalCode: 'B75 5SA',
    sourceUrl: 'https://www.npfbassettspole.com/contact',
    alsoConfirmedBy: ['https://www.npfbassettspole.co.uk/'],
    verifiedOn: '2027-01-01',
    officialHosts: ['npfbassettspole.com', 'npfbassettspole.co.uk'],
    conflicts: [
      {
        titlePattern: /going\s*postal|red\s*(v|vs|versus)\.?\s*blues?/i,
        sourceMatch: 'tickettailor.com/events/goingpostalpaintball',
        postalCode: 'B78 2BU',
        sourceUrl: 'https://www.tickettailor.com/events/goingpostalpaintball',
        note: "Going Postal's Red V Blues (23-25 July 2027): the organiser's page gives B78 2BU, not the venue's B75 5SA. No Event schema until the exact location is reconciled.",
      },
    ],
  },
];
