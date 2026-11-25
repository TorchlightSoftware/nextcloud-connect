// Prospect — a wholesale sales lead staged for the Deck "Prospects" list.
//
// Pure helpers: validate one staged record and render its Deck card
// description. `category` doubles as a board label (coffee/alcohol/…); `status`
// maps onto the board's existing pipeline labels. The `scripts/add-prospect`
// CLI owns all I/O — this file stays side-effect free so the field rules and
// the on-card format live in one obvious place.

import { isNonEmpty, mapsBlock, fieldBlocks } from './card-render.js';

// The category labels we tag with (and create on the board if missing), each
// with a distinct color so the Prospects list scans at a glance. `category` is
// the lead's PRIMARY classification (exactly one, required).
export const CATEGORIES = ['coffee', 'alcohol', 'restaurant', 'bnb', 'grocery'];

export const CATEGORY_COLORS = {
  coffee: '8b5a2b', alcohol: '9b59b6', restaurant: 'e67e22', bnb: '3498db', grocery: '2ecc71',
};

// Extra labels a lead may wear ALONGSIDE its primary category (the optional
// `tags` field): distributor-network membership (FR = handed to us by Farm
// Runners) and a community flag. A lead can also carry a second category here
// (e.g. a grocery that also sells liquor → tags: ['alcohol']). Colors match the
// labels already on the Wholesale board.
export const NETWORK_TAGS = ['FR', 'community'];
export const NETWORK_TAG_COLORS = { FR: 'FF7A66', community: '45e1d5' };

// The full vocabulary the `tags` field is validated against: any category can
// be added as a secondary label, plus the network/community tags.
export const TAGS = [...CATEGORIES, ...NETWORK_TAGS];

// The pipeline-status labels already living on the Wholesale board.
export const STATUSES = ['Potential', 'Current', 'Not Interested', 'Urgent'];

export const DEFAULT_STATUS = 'Potential';

// Rendered fields, in display order: [recordKey, markdown heading]. The trailing
// block is the wholesale-fit read-out authored during research — a retail
// freezer is a fit for reselling our pies frozen, an on-site kitchen a fit for
// fresh-baked; staff/volume/facilities size the account.
const FIELDS = [
  ['town', 'Town'],
  ['address', 'Address'],
  ['phone', 'Phone'],
  ['email', 'Email'],
  ['contact', 'Contact'],
  ['bestTimeToCall', 'Best time to call'],
  ['rooms', 'Rooms'],
  ['breakfast', 'Breakfast / kitchen on-site'],
  ['website', 'Website'],
  ['facilities', 'Facilities'],
  ['kitchen', 'Commercial kitchen'],
  ['freezer', 'Retail freezer'],
  ['staff', 'Staff'],
  ['volume', 'Customer volume'],
];

const isTagList = (v) => Array.isArray(v) && v.every((t) => TAGS.includes(t));

// Validate one staged record. Required: name (the card title) and a known
// primary category. `tags`, if given, must be drawn from the known vocabulary;
// `status`, if given, must be a real pipeline label; `list` (the stack to route
// into, overriding the batch default) must be a non-empty string when present.
// Returns the collected reasons so a batch can report every bad file at once.
export const validateProspect = (r) => {
  if (!r || typeof r !== 'object') return { ok: false, errors: ['record is not a JSON object'] };
  const errors = [];
  if (!isNonEmpty(r.name)) errors.push('name is required');
  if (!CATEGORIES.includes(r.category)) errors.push(`category must be one of: ${CATEGORIES.join(', ')}`);
  if (r.tags != null && !isTagList(r.tags)) errors.push(`tags must be drawn from: ${TAGS.join(', ')}`);
  if (r.status != null && !STATUSES.includes(r.status)) errors.push(`status must be one of: ${STATUSES.join(', ')}`);
  if (r.list != null && !isNonEmpty(r.list)) errors.push('list must be a non-empty string when given');
  return { ok: errors.length === 0, errors };
};

// The structured markdown body of a prospect's card. Blocks are blank-line
// separated so each field renders on its own line — a single newline collapses
// into the previous line in Markdown. Empty blocks (e.g. no maps link) drop out.
export const renderDescription = (r) => {
  const checked = isNonEmpty(r.dateChecked) ? ` (checked ${r.dateChecked})` : '';
  const blocks = [
    `**Category:** ${r.category}`,
    ...fieldBlocks(r, FIELDS),
    mapsBlock(r.mapsQuery),
    `**Source:** ${isNonEmpty(r.source) ? r.source + checked : '_unknown_'}`,
  ];
  if (isNonEmpty(r.notes)) blocks.push(`**Notes:** ${r.notes}`);
  return blocks.filter(Boolean).join('\n\n');
};

// The pipeline status to apply, defaulting to Potential for a fresh lead.
export const statusOf = (r) => r.status ?? DEFAULT_STATUS;

// The extra labels a lead wears beyond its primary category, in canonical order
// (junk ignored), e.g. its distributor network and any secondary category.
export const tagsOf = (r) => TAGS.filter((t) => (r.tags ?? []).includes(t));

// The full label set for a card: pipeline status, primary category, then any
// extra tags — de-duplicated so a tag repeating the primary category collapses.
export const labelsOf = (r) => [...new Set([statusOf(r), r.category, ...tagsOf(r)])];
