// Tests for the canvas domain: the box vocabulary, Select, the Canvas record,
// revisions, finding a canvas's card, and the card's description. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOXES, FIELD_NAMES, STACK_BOXES, cardUrl, parseCardLink, selectSources, parseCanvas,
  canvasId, canvasFileName, revisionsIn, nextRevision, slideValues, findCanvasCard, renderCanvasCard,
  HEADER, missingTemplateFields,
} from '../lib/canvas.js';

const BASE = 'https://nc.example';

// A Product Market Fit snapshot in the shape lib/board-snapshot.js produces,
// trimmed to what Select reads.
const card = (id, title, extra = {}) => ({
  title, description: `about ${title}`, labels: [], archived: false, provenance: { sourceId: id }, ...extra,
});
const snapshot = {
  source: { url: BASE, boardId: 2 },
  board: { title: 'Product Market Fit' },
  stacks: [
    { title: 'Market Segments', cards: [card(8, 'HVAC'), card(10, 'Plumbing')] },
    { title: 'What is our Product?', cards: [card(14, 'Bookkeeping')] },
    { title: 'Our Values', cards: [card(18, 'Success'), card(19, 'Lifestyle', { archived: true })] },
    { title: 'Ideas', cards: [card(90, 'Unsorted')] },
  ],
};

const canvas = {
  title: 'Bookkeeping',
  slug: 'bookkeeping',
  revision: 2,
  date: '2026-12-12',
  sources: [
    { cardId: 18, title: 'Success', stack: 'Our Values', box: 1, url: cardUrl(BASE, 2, 18) },
    { cardId: 14, title: 'Bookkeeping', stack: 'What is our Product?', box: 3, url: cardUrl(BASE, 2, 14) },
  ],
  fields: { Beachhead: 'HVAC firms, 10-50 staff', 'Estimated R&D Expenses': 'low' },
};

test('every box has a question and a phase: 1-5 forming, 6-9 vetting, 10 pursuing', () => {
  assert.deepEqual(BOXES.map((b) => b.phase), [...Array(5).fill('forming'), ...Array(4).fill('vetting'), 'pursuing']);
  assert.equal(BOXES[5].question, 'Does your product make money?');
  assert.equal(BOXES[7].question, 'Does your company make money?');
});

test('field names are unique across the canvas', () => {
  assert.equal(new Set(FIELD_NAMES).size, FIELD_NAMES.length);
});

test('every mapped stack feeds a box that exists', () => {
  for (const box of Object.values(STACK_BOXES)) assert.ok(BOXES.some((b) => b.box === box));
});

for (const [link, id] of [
  ['https://nc.example/apps/deck/board/2/card/14', 14],
  ['https://nc.example/index.php/apps/deck/#/board/2/card/67', 67],
  ['14', 14],
]) {
  test(`parseCardLink("${link}") -> ${id}`, () => assert.equal(parseCardLink(link), id));
}

test('parseCardLink refuses a link that names no card', () => {
  assert.throws(() => parseCardLink('https://nc.example/apps/deck/board/2'), /not a Deck card link/);
});

test('Select returns the linked cards plus the live shared-stack cards, ordered by box', () => {
  const sources = selectSources(snapshot, [`${BASE}/apps/deck/board/2/card/14`, '8']);
  assert.deepEqual(sources.map((s) => [s.box, s.cardId]), [[1, 18], [2, 8], [3, 14]]);
  assert.deepEqual(sources[2], {
    cardId: 14, title: 'Bookkeeping', stack: 'What is our Product?', box: 3,
    url: `${BASE}/apps/deck/board/2/card/14`, labels: [], description: 'about Bookkeeping',
  });
});

test('Select names a shared card once, even when it is also linked', () => {
  assert.deepEqual(selectSources(snapshot, ['18']).map((s) => s.cardId), [18]);
});

test('Select refuses a card the snapshot does not hold', () => {
  assert.throws(() => selectSources(snapshot, ['999']), /no card 999 on "Product Market Fit"/);
});

test('Select refuses a card in a stack with no canvas box', () => {
  assert.throws(() => selectSources(snapshot, ['90']), /"Unsorted" \(Ideas\)/);
});

test('a Canvas record parses, with notes defaulting to empty', () => {
  assert.equal(parseCanvas(canvas).notes, '');
});

for (const [why, change, message] of [
  ['its slug is not the slug of its title', { slug: 'books' }, /slug must be the slug of the title/],
  ['it names a field the canvas lacks', { fields: { Beachead: 'typo' } }, /Unrecognized key/],
  ['its date is not YYYY-MM-DD', { date: '12/12/2026' }, /date is YYYY-MM-DD/],
  ['it has no sources', { sources: [] }, /too_small|>=1/],
]) {
  test(`a Canvas record is refused when ${why}`, () => assert.throws(() => parseCanvas({ ...canvas, ...change }), message));
}

test('a canvas is named by slug and revision', () => {
  assert.equal(canvasId(canvas), 'bookkeeping r2');
  assert.equal(canvasFileName(canvas), 'bookkeeping r2.pptx');
});

test('revisions are read from the series folder, ignoring other files and slugs', () => {
  const names = ['bookkeeping r1.pptx', 'bookkeeping r3.pptx', 'bookkeeping-plus r9.pptx', 'notes.md'];
  assert.deepEqual(revisionsIn(names, 'bookkeeping'), [1, 3]);
  assert.equal(nextRevision(names, 'bookkeeping'), 4);
  assert.equal(nextRevision([], 'bookkeeping'), 1);
});

test('slide values carry the header and the fields, by shape name', () => {
  assert.deepEqual(slideValues(parseCanvas(canvas)), {
    PRODUCT: 'Bookkeeping', REVISION: 'r2', DATE: '2026-12-12',
    Beachhead: 'HVAC firms, 10-50 staff', 'Estimated R&D Expenses': 'low',
  });
});

test("a canvas's card is found by slug in whichever stack it sits", () => {
  const stacks = [
    { title: 'Forming', cards: [{ id: 1, title: 'Fractional CTO' }] },
    { title: 'Vetting', cards: [{ id: 2, title: 'Bookkeeping' }] },
    { title: 'Rejected' },
  ];
  assert.equal(findCanvasCard(stacks, 'bookkeeping').card.id, 2);
  assert.equal(findCanvasCard(stacks, 'bookkeeping').stack.title, 'Vetting');
  assert.equal(findCanvasCard(stacks, 'sms-reminders'), undefined);
});

test('two cards with one slug are a conflict', () => {
  const stacks = [{ title: 'Forming', cards: [{ id: 1, title: 'Bookkeeping' }, { id: 2, title: 'bookkeeping' }] }];
  assert.throws(() => findCanvasCard(stacks, 'bookkeeping'), /2 cards have the slug "bookkeeping"/);
});

test("the card links the latest revision, the series folder and each source, grouped by box", () => {
  const body = renderCanvasCard(parseCanvas({ ...canvas, notes: 'Scoped to trades.' }), {
    fileUrl: `${BASE}/f/501`, folderUrl: `${BASE}/f/500`, folderPath: 'Documents/Offerings/bookkeeping',
  });
  assert.equal(
    body,
    [
      '**Canvas:** bookkeeping r2 · 2026-12-12',
      '',
      `**Latest:** [bookkeeping r2.pptx](${BASE}/f/501) · **Series:** [Documents/Offerings/bookkeeping](${BASE}/f/500)`,
      '',
      'Scoped to trades.',
      '',
      '## Sources (Product Market Fit)',
      '',
      "**1. Raison d'Être**",
      '',
      `- [Success](${BASE}/apps/deck/board/2/card/18)`,
      '',
      '**3. Value Creation**',
      '',
      `- [Bookkeeping](${BASE}/apps/deck/board/2/card/14)`,
      '',
    ].join('\n')
  );
});

test('a template missing canvas fields is reported, header included; extra shapes are fine', () => {
  const complete = [...Object.values(HEADER), ...FIELD_NAMES, 'Extra'];
  assert.deepEqual(missingTemplateFields(complete), []);
  assert.deepEqual(missingTemplateFields(complete.filter((f) => f !== 'DATE' && f !== 'TAM')), ['DATE', 'TAM']);
});
