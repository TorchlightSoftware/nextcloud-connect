// End-to-end test of canvas Publish against a live instance, on a throwaway
// board and folder: the first revision creates the card and attaches its PPTX
// by sharing it to the card; a stale revision is refused; the next revision,
// published after the card moved stacks, replaces the card in place and leaves
// only the latest PPTX attached. Network; skipped unless NC_E2E is set (run it
// with `NC_INSTANCE=<name> npm run test:e2e`).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { templateOf } from './helpers/pptx-template.js';
import { FIELD_NAMES, HEADER, parseCanvas } from '../lib/canvas.js';

const stamp = Date.now();
const BOARD = `canvas e2e ${stamp} (safe to delete)`;
const FOLDER = `/canvas-e2e-${stamp}`;

const canvasAt = (revision, notes) =>
  parseCanvas({
    title: 'Test Offering',
    slug: 'test-offering',
    revision,
    date: '2026-12-12',
    sources: [{ cardId: 14, title: 'Bookkeeping', stack: 'What is our Product?', box: 3, url: 'https://nc.example/apps/deck/board/2/card/14' }],
    fields: { Beachhead: 'HVAC firms' },
    notes,
  });

describe('canvas Publish', { skip: !process.env.NC_E2E && 'set NC_E2E=1 to run against a live instance' }, () => {
  let api, board, stacks, home, first;

  // The card's live attachments (API v1.1 lists files shared to the card).
  const attachmentNames = async ({ stackId, cardId }) =>
    (await api.deck.getAttachments(board.id, stackId, cardId)).map((a) => a.data);

  before(async () => {
    // Loaded here, not at the top: lib/config.js exits without NC_INSTANCE.
    api = {
      deck: await import('../lib/deck-api.js'),
      files: await import('../lib/files-api.js'),
      publish: await import('../lib/canvas-publish.js'),
    };
    board = await api.deck.deck('POST', '/boards', { title: BOARD, color: '0082c9' });
    stacks = {};
    for (const [order, title] of ['Forming', 'Vetting'].entries()) {
      stacks[title] = await api.deck.deck('POST', `/boards/${board.id}/stacks`, { title, order });
    }
    home = api.publish.canvasHome({ boardName: BOARD, folder: FOLDER });
    const shapes = [...Object.values(HEADER), ...FIELD_NAMES].map((f) => `Fill ${f}`);
    await api.files.putFile(home.template, templateOf(shapes));
    first = await api.publish.publishCanvas(canvasAt(1, 'First cut.'), home);
  });

  after(async () => {
    if (board) await api.deck.deck('DELETE', `/boards/${board.id}`);
    if (api) await api.files.files.deleteFile(FOLDER);
  });

  it('creates the card in Forming, describing the revision and linking the series', async () => {
    assert.equal(first.stackId, stacks.Forming.id);
    const card = await api.deck.deck('GET', `/boards/${board.id}/stacks/${first.stackId}/cards/${first.cardId}`);
    assert.equal(card.title, 'Test Offering');
    assert.match(card.description, /^\*\*Canvas:\*\* test-offering r1 · 2026-12-12/);
    assert.match(card.description, /\[test-offering r1\.pptx\]\(https:\/\/.+\/f\/\d+\) · \*\*Series:\*\* \[canvas-e2e-\d+\/test-offering\]/);
    assert.match(card.description, /First cut\./);
  });

  it('attaches the PPTX by sharing it, so Files holds the only copy', async () => {
    assert.deepEqual(await attachmentNames(first), ['test-offering r1.pptx']);
    assert.deepEqual(await api.files.namesIn(`${FOLDER}/test-offering`), ['test-offering r1.pptx']);
  });

  it('links the PPTX to its card', async () => {
    const bytes = await api.files.files.getFileContents(first.filePath);
    const rels = strFromU8(unzipSync(bytes)['ppt/slides/_rels/slide1.xml.rels']);
    assert.ok(rels.includes(`Target="${first.cardLink}"`));
  });

  it('refuses a revision that is not next in the series', async () => {
    await assert.rejects(api.publish.publishCanvas(canvasAt(1), home), /test-offering is at r1; publish it as revision 2/);
  });

  it('replaces the card in place, wherever it moved, and attaches only the latest revision', async () => {
    await api.deck.deck('PUT', `/boards/${board.id}/stacks/${first.stackId}/cards/${first.cardId}/reorder`, {
      order: 0, stackId: stacks.Vetting.id,
    });
    const second = await api.publish.publishCanvas(canvasAt(2, 'Second cut.'), home);
    assert.equal(second.cardId, first.cardId);
    assert.equal(second.stackId, stacks.Vetting.id);
    assert.deepEqual(await attachmentNames(second), ['test-offering r2.pptx']);
    assert.deepEqual((await api.files.namesIn(`${FOLDER}/test-offering`)).sort(), ['test-offering r1.pptx', 'test-offering r2.pptx']);
    const card = await api.deck.deck('GET', `/boards/${board.id}/stacks/${second.stackId}/cards/${second.cardId}`);
    assert.match(card.description, /test-offering r2 · 2026-12-12[\s\S]*Second cut\./);
  });
});
