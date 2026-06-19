// Prospect — a wholesale sales lead staged for the Deck "Prospects" list.
//
// Pure helpers: validate one staged record and render its Deck card
// description. `category` doubles as a board label (coffee/alcohol/…); `status`
// maps onto the board's existing pipeline labels. The `scripts/add-prospect`
// CLI owns all I/O — this file stays side-effect free so the field rules and
// the on-card format live in one obvious place.

import { isNonEmpty, mapsBlock, fieldBlocks } from './card-render.js';

// The category labels we tag with (and create on the board if missing), each
// with a distinct color so the Prospects list scans at a glance.
export const CATEGORIES = ['coffee', 'alcohol', 'restaurant', 'bnb', 'grocery'];

export const CATEGORY_COLORS = {
  coffee: '8b5a2b', alcohol: '9b59b6', restaurant: 'e67e22', bnb: '3498db', grocery: '2ecc71',
};

// The pipeline-status labels already living on the Wholesale board.
export const STATUSES = ['Potential', 'Current', 'Not Interested', 'Urgent'];

export const DEFAULT_STATUS = 'Potential';

// Rendered fields, in display order: [recordKey, markdown heading].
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
];

// Validate one staged record. Required: name (the card title) and a known
// category; status, if given, must be a real pipeline label. Returns the
// collected reasons so a batch can report every bad file at once.
export const validateProspect = (r) => {
  if (!r || typeof r !== 'object') return { ok: false, errors: ['record is not a JSON object'] };
  const errors = [];
  if (!isNonEmpty(r.name)) errors.push('name is required');
  if (!CATEGORIES.includes(r.category)) errors.push(`category must be one of: ${CATEGORIES.join(', ')}`);
  if (r.status != null && !STATUSES.includes(r.status)) errors.push(`status must be one of: ${STATUSES.join(', ')}`);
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
