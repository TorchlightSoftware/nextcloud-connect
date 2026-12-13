// Canvas — a Disciplined Entrepreneurship canvas (Bill Aulet) promoted from the
// Product Market Fit board onto the Business Model Vetting board.
//
// Product Market Fit is the possibility space of every business we might run; a
// canvas is one snapshot of it with a specific scope. Promotion runs four steps:
//
//   Export   scripts/export-board writes the Product Market Fit snapshot
//   Select   the source cards a canvas derives from, chosen by link (selectSources)
//   Compose  Claude interprets the sources into a Canvas record, kept locally
//            as canvas.json and rendered to PPTX for review
//   Publish  the PPTX goes to the canvas's series folder in Files, and its card
//            on Business Model Vetting is added or replaced (lib/canvas-publish.js)
//
// Links run back from every canvas to its sources: the PPTX holds one link, to
// its card; the card links to the Product Market Fit cards it derives from.
//
// A canvas is identified by its slug (the slug of its card title) plus a
// revision: "bookkeeping r3". The card holds the series: it attaches only the
// latest revision and links to the folder holding them all.
//
// Pure: no I/O, so the vocabulary, selection and card format are unit-tested.
import { z } from 'zod';
import { slugOf } from './slug.js';

// The canvas's ten boxes and the fields each holds, named as the PPTX template
// names its shapes ("Fill Beachhead"). Boxes 1-5 form a business (what it is),
// 6-9 vet it (is it good for us), 10 is for pursuing it. Box 6 asks about the
// product and box 8 about the company.
export const BOXES = [
  { box: 1, title: "Raison d'Être", question: 'Why are you in business?', phase: 'forming',
    fields: ['Mission', 'Passion', 'Values', 'Initial Assets', 'Initial Idea'] },
  { box: 2, title: 'Initial Market', question: 'Who is your customer?', phase: 'forming',
    fields: ['Beachhead', 'End User Profile', 'TAM', 'Persona', 'First 10 Customers'] },
  { box: 3, title: 'Value Creation', question: 'What can you do for your customer?', phase: 'forming',
    fields: ['Use Case', 'Product Description', 'Problem Being Solved', 'Quantified Value Proposition'] },
  { box: 4, title: 'Competitive Advantage', question: 'Why you?', phase: 'forming',
    fields: ['Moats', 'Core', 'Competitive Positioning'] },
  { box: 5, title: 'Customer Acquisition', question: 'How does your customer acquire your product?', phase: 'forming',
    fields: ['DMU', 'Process to Acquire Customer', 'Windows of Opportunity', 'Possible Triggers'] },
  { box: 6, title: 'Product Unit Economics', question: 'Does your product make money?', phase: 'vetting',
    fields: ['Business Model', 'Estimated Pricing', 'Short Term LTV', 'Short Term COCA', 'Medium Term LTV',
      'Medium Term COCA', 'Long Term LTV', 'Long Term COCA'] },
  { box: 7, title: 'Sales', question: 'How do you sell your product?', phase: 'vetting',
    fields: ['Preferred Sales Channel', 'Sales Funnel', 'Short Term Mix', 'Medium Term Mix', 'Long Term Mix'] },
  { box: 8, title: 'Overall Economics', question: 'Does your company make money?', phase: 'vetting',
    fields: ['Estimated R&D Expenses', 'Estimated G&A Expenses', 'LTV/COCA Ratio High Enough'] },
  { box: 9, title: 'Design & Build', question: 'How do you produce the product?', phase: 'vetting',
    fields: ['Identify Key Assumptions', 'Test Key Assumptions', 'MVBP', 'Tracking Metrics'] },
  { box: 10, title: 'Scaling', question: 'How do you scale your business?', phase: 'pursuing',
    fields: ['Product Plan for Beachhead', 'Next Market', 'Product Plan beyond Beachhead', 'Follow-on TAM'] },
];

export const FIELD_NAMES = BOXES.flatMap((b) => b.fields);

// The template's header shapes, above the boxes.
export const HEADER = { product: 'PRODUCT', revision: 'REVISION', date: 'DATE' };

// Which canvas box each Product Market Fit stack feeds. The board keeps its own
// names; this is the mapping between them. Partnerships mostly inform box 5.
export const STACK_BOXES = {
  'Our Values': 1,
  'Market Segments': 2,
  'What is our Product?': 3,
  'Position (Messaging)': 4,
  Competitors: 4,
  'Customer Acquisition': 5,
  Partnerships: 5,
  Pricing: 6,
};

// Box 1 is shared by every canvas: Select always includes this stack's cards.
export const SHARED_STACK = 'Our Values';

// A Deck card's address in the web UI.
export const cardUrl = (baseUrl, boardId, cardId) => `${baseUrl}/apps/deck/board/${boardId}/card/${cardId}`;

// The card id a link names: a Deck card URL (…/board/2/card/14) or a bare id.
export const parseCardLink = (link) => {
  const match = String(link).trim().match(/\/card\/(\d+)|^(\d+)$/);
  if (!match) throw new Error(`not a Deck card link: ${link}`);
  return Number(match[1] ?? match[2]);
};

// A source card as a canvas records it: where it came from and which box it feeds.
const sourceOf = (snapshot, stack, card) => ({
  cardId: card.provenance.sourceId,
  title: card.title,
  stack: stack.title,
  box: STACK_BOXES[stack.title],
  url: cardUrl(snapshot.source.url, snapshot.source.boardId, card.provenance.sourceId),
  labels: card.labels,
  description: card.description,
});

const byBoxThenStack = (stacks) => (a, b) =>
  a.box - b.box || stacks.indexOf(a.stack) - stacks.indexOf(b.stack);

// Select: the source cards for one canvas, from a Product Market Fit snapshot
// and the links naming the chosen cards. Every live card of the shared stack
// comes along, since box 1 is the same for every canvas. Refuses a link to a
// card the snapshot doesn't hold, or a card in a stack with no box.
export const selectSources = (snapshot, links) => {
  const located = snapshot.stacks.flatMap((stack) => stack.cards.map((card) => ({ stack, card })));
  const byId = new Map(located.map((l) => [l.card.provenance.sourceId, l]));
  const wanted = links.map(parseCardLink);

  const missing = wanted.filter((id) => !byId.has(id));
  if (missing.length) throw new Error(`no card ${missing.join(', ')} on "${snapshot.board.title}"`);

  const shared = located.filter((l) => l.stack.title === SHARED_STACK && !l.card.archived);
  const chosen = [...new Set([...shared.map((l) => l.card.provenance.sourceId), ...wanted])].map((id) => byId.get(id));

  const unmapped = chosen.filter((l) => STACK_BOXES[l.stack.title] == null);
  if (unmapped.length) {
    const names = unmapped.map((l) => `"${l.card.title}" (${l.stack.title})`).join(', ');
    throw new Error(`no canvas box for the stacks of ${names}; add them to STACK_BOXES`);
  }

  const stackOrder = snapshot.stacks.map((s) => s.title);
  return chosen.map((l) => sourceOf(snapshot, l.stack, l.card)).sort(byBoxThenStack(stackOrder));
};

// --- The Canvas record ------------------------------------------------------

const Source = z.object({
  cardId: z.number(),
  title: z.string().min(1),
  stack: z.string().min(1),
  box: z.number().int().min(1).max(10),
  url: z.string().url(),
});

// Every field optional: a canvas fills what its phase has reached.
const Fields = z.object(Object.fromEntries(FIELD_NAMES.map((f) => [f, z.string().min(1).optional()]))).strict();

// The record Compose writes and Publish reads: the canvas's identity, its
// sources, its field values, and notes for the card (why it is scoped this way).
export const Canvas = z
  .object({
    title: z.string().min(1),
    slug: z.string().min(1),
    revision: z.number().int().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date is YYYY-MM-DD'),
    sources: z.array(Source).min(1),
    fields: Fields,
    notes: z.string().default(''),
  })
  .strict()
  .refine((c) => c.slug === slugOf(c.title), { message: 'slug must be the slug of the title', path: ['slug'] });

export const parseCanvas = (raw) => Canvas.parse(raw);

// "bookkeeping r3": how people and files name one revision of a canvas.
export const canvasId = ({ slug, revision }) => `${slug} r${revision}`;
export const canvasFileName = (canvas) => `${canvasId(canvas)}.pptx`;

// The revisions of a canvas already in its series folder, from the file names.
export const revisionsIn = (fileNames, slug) =>
  fileNames
    .map((name) => name.match(new RegExp(`^${slug} r(\\d+)\\.pptx$`)))
    .filter(Boolean)
    .map((m) => Number(m[1]));

export const nextRevision = (fileNames, slug) => Math.max(0, ...revisionsIn(fileNames, slug)) + 1;

// The canvas fields a PPTX template has no shape for, header first. A
// template may carry more shapes than the canvas fills.
export const missingTemplateFields = (templateFieldNames) =>
  [...Object.values(HEADER), ...FIELD_NAMES].filter((f) => !templateFieldNames.includes(f));

// The stack a new canvas card starts in.
export const NEW_CANVAS_STACK = 'Forming';

// The values the PPTX template's shapes are filled with, by shape name.
export const slideValues = (canvas) => ({
  [HEADER.product]: canvas.title,
  [HEADER.revision]: `r${canvas.revision}`,
  [HEADER.date]: canvas.date,
  ...canvas.fields,
});

// The canvas's card on Business Model Vetting, found by slug in whatever stack
// it has moved to. Two cards with one slug is a conflict for a person to settle.
export const findCanvasCard = (stacks, slug) => {
  const found = stacks.flatMap((stack) =>
    (stack.cards ?? []).filter((card) => slugOf(card.title) === slug).map((card) => ({ stack, card }))
  );
  if (found.length > 1) throw new Error(`${found.length} cards have the slug "${slug}"; keep one`);
  return found[0];
};

const sourceLines = (sources) =>
  BOXES.filter((b) => sources.some((s) => s.box === b.box)).flatMap((b) => [
    `**${b.box}. ${b.title}**`,
    '',
    ...sources.filter((s) => s.box === b.box).map((s) => `- [${s.title}](${s.url})`),
    '',
  ]);

// The card's description: the canvas's identity and links (latest revision,
// series folder), Compose's notes, and the source cards grouped by box. The
// field values live in the PPTX, not here.
export const renderCanvasCard = (canvas, { fileUrl, folderUrl, folderPath }) =>
  [
    `**Canvas:** ${canvasId(canvas)} · ${canvas.date}`,
    '',
    `**Latest:** [${canvasFileName(canvas)}](${fileUrl}) · **Series:** [${folderPath}](${folderUrl})`,
    '',
    ...(canvas.notes ? [canvas.notes.trim(), ''] : []),
    '## Sources (Product Market Fit)',
    '',
    ...sourceLines(canvas.sources),
  ]
    .join('\n')
    .trimEnd() + '\n';
