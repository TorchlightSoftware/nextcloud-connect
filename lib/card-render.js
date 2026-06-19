// Shared helpers for rendering a staged record into a Deck card's markdown body.
// Used by every record type (prospect.js, event.js) so the on-card format —
// visible placeholders for missing data, the Maps link convention, the
// "**Heading:** value" field layout — stays consistent across boards.

export const isNonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;

// A field's display value, or a visible placeholder when absent — a gap on a
// sales/research call should read as "not found yet", never vanish silently.
export const show = (v) => (isNonEmpty(v) || typeof v === 'number' ? String(v) : '_unknown_');

// A Google Maps link for a place we verified is findable on Maps, or null when
// the lookup came up empty (`mapsQuery` left blank) — a missing pin reads as
// "not on Maps", never a wrong location. The verified query is encoded into
// Google's documented Maps search URL, which opens the place's listing.
export const mapsBlock = (mapsQuery) =>
  isNonEmpty(mapsQuery)
    ? `**Map:** [Google Maps](https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)})`
    : null;

// Render an ordered [recordKey, heading] list into "**Heading:** value" blocks,
// each on its own line via the blank-line join the callers use.
export const fieldBlocks = (record, fields) =>
  fields.map(([key, heading]) => `**${heading}:** ${show(record[key])}`);
