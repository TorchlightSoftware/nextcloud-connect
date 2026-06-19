// Event — a festival, market, or community draw staged onto the Deck "Events"
// board as a possible sales opportunity.
//
// Pure helpers: validate one staged record, render its card body, and say which
// stack / labels / due-date it maps to. The `scripts/add-event` CLI owns all
// I/O; this file stays side-effect free so the field rules and the on-card
// format live in one obvious place (mirrors prospect.js).
//
// Two label dimensions, both assigned to every card:
//   • town    — also the board column the card lands in (Paonia/Hotchkiss/Crawford)
//   • tag(s)  — the *opportunity type*, our analysis of how to play the event:
//       retail  — hand out cards driving foot traffic to the Paonia shop
//                 (Paonia events falling on our open days, Wed–Fri)
//       booth   — set up and sell on site (events outside our open days)
//       partner — lean on a retail partner near the event (refer customers to,
//                 or simply notify, a partner like Drive Brew in Hotchkiss)
//   • status  — a light workflow pipeline; fresh finds default to Lead.
//
// Tags are authored into the record during research (from town + dates + our
// hours), not computed here — the analysis is a human judgement, the code just
// applies it. An event may wear more than one tag.

import { isNonEmpty, mapsBlock, fieldBlocks } from './card-render.js';

// The board columns. A record's town is also the stack its card routes into.
export const TOWNS = ['Paonia', 'Hotchkiss', 'Crawford'];

// The opportunity-type labels (created on the board if missing), each colored.
export const TAGS = ['retail', 'booth', 'partner'];
export const TAG_COLORS = { retail: '61bd4f', booth: 'e67e22', partner: '3498db' };

// A light workflow pipeline, replacing the generic Deck defaults. A fresh find
// is a Lead; we move it on as we decide to chase, commit to, or drop it.
export const STATUSES = ['Lead', 'Pursuing', 'Booked', 'Passed'];
export const STATUS_COLORS = {
  Lead: '0079bf', Pursuing: 'f2d600', Booked: '61bd4f', Passed: 'c4c9cc',
};
export const DEFAULT_STATUS = 'Lead';

// Rendered fields, in display order: [recordKey, markdown heading].
const FIELDS = [
  ['town', 'Town'],
  ['venue', 'Venue / location'],
  ['dates', 'When'],
  ['deadline', 'Vendor deadline'],
  ['fee', 'Booth fee'],
  ['attendance', 'Est. attendance'],
  ['organizer', 'Organizer'],
  ['contact', 'Contact'],
  ['phone', 'Phone'],
  ['email', 'Email'],
  ['website', 'Website'],
];

// The card's due date is the event's first day (a plain YYYY-MM-DD).
const isIsoDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

const isTagList = (v) => Array.isArray(v) && v.every((t) => TAGS.includes(t));

// Validate one staged event. Required: name (card title), a known town (which
// routes the card to its column), and a first `date` we can put on the card.
// `tags` must be drawn from the known opportunity types; `status`, if given,
// must be a real pipeline label. Returns every reason so a batch reports all
// bad files at once.
export const validateEvent = (r) => {
  if (!r || typeof r !== 'object') return { ok: false, errors: ['record is not a JSON object'] };
  const errors = [];
  if (!isNonEmpty(r.name)) errors.push('name is required');
  if (!TOWNS.includes(r.town)) errors.push(`town must be one of: ${TOWNS.join(', ')}`);
  if (!isIsoDate(r.date)) errors.push('date is required as YYYY-MM-DD (the event\'s first day)');
  if (r.tags != null && !isTagList(r.tags)) errors.push(`tags must be drawn from: ${TAGS.join(', ')}`);
  if (r.status != null && !STATUSES.includes(r.status)) errors.push(`status must be one of: ${STATUSES.join(', ')}`);
  return { ok: errors.length === 0, errors };
};

// The opportunity tags to apply (the analysis), in canonical order.
export const tagsOf = (r) => TAGS.filter((t) => (r.tags ?? []).includes(t));

// The workflow status to apply, defaulting to Lead for a fresh find.
export const statusOf = (r) => r.status ?? DEFAULT_STATUS;

// The labels for a card: its opportunity tags, then its status. (Town is the
// board column the card lives in, not a label.)
export const labelsOf = (r) => [...tagsOf(r), statusOf(r)];

// Deck wants an ISO 8601 timestamp; anchor at noon UTC so the date never slips
// across a timezone boundary when Deck renders it.
export const dueDateOf = (r) => (isIsoDate(r.date) ? `${r.date}T12:00:00+00:00` : undefined);

// The structured markdown body of an event card. Leads with the opportunity
// read-out (the tags in plain words), then the logistics fields, map, source,
// and any notes. Blank-line separated so each renders on its own line; empty
// blocks (e.g. no map link) drop out.
export const renderDescription = (r) => {
  const tags = tagsOf(r);
  const checked = isNonEmpty(r.dateChecked) ? ` (checked ${r.dateChecked})` : '';
  const blocks = [
    `**Opportunity:** ${tags.length ? tags.join(', ') : '_to assess_'}`,
    // A standing schedule (weekly market, art walk) is headline info — show it
    // only when the event actually recurs, never as "_unknown_" on a one-off.
    isNonEmpty(r.recurring) ? `**Recurring:** ${r.recurring}` : null,
    ...fieldBlocks(r, FIELDS),
    mapsBlock(r.mapsQuery),
    `**Source:** ${isNonEmpty(r.source) ? r.source + checked : '_unknown_'}`,
  ];
  if (isNonEmpty(r.notes)) blocks.push(`**Notes:** ${r.notes}`);
  return blocks.filter(Boolean).join('\n\n');
};
