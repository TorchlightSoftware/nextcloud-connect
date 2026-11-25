// Tests for the pure board-snapshot transform: Deck API responses in, a
// portable BoardSnapshot out. Fixtures mirror the real Deck 1.17 response shapes
// (trimmed to the fields that matter). No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toSnapshot, cardsWithAttachments, boardSlug } from '../lib/board-snapshot.js';

const user = (uid) => ({ primaryKey: uid, uid, displayname: uid, type: 0 });
const label = (id, title, color) => ({ id, title, color, boardId: 2 });

// A Deck card as GET /boards/:id/stacks returns it.
const card = (id, title, extra = {}) => ({
  id,
  title,
  description: `body of ${title}`,
  type: 'plain',
  order: 0,
  archived: false,
  done: null,
  duedate: null,
  labels: [],
  assignedUsers: [],
  attachmentCount: 0,
  owner: user('claude'),
  createdAt: 1789937430,
  lastModified: 1790030736,
  ...extra,
});

const board = {
  id: 2,
  title: 'Sproutz Books',
  color: '77a348',
  archived: false,
  owner: user('admin'),
  labels: [label(15, '2 pts', '31cc7c'), label(20, 'P1 · Asset Report', '9A5FBF')],
  acl: [{ participant: user('tipishaman'), type: 0, permissionEdit: true, permissionShare: false, permissionManage: false }],
};

const source = { instance: 'sproutz', url: 'https://example.test', exportedAt: '2026-11-06T00:00:00.000Z' };

const snapshotOf = ({ stacks = [], archivedStacks = [], commentsByCard = {} } = {}) =>
  toSnapshot({ source, board, stacks, archivedStacks, commentsByCard });

test('board identity, labels and sharing carry over; source records where it came from', () => {
  const snap = snapshotOf();
  assert.deepEqual(snap.source, { ...source, boardId: 2 });
  assert.deepEqual(snap.board, {
    title: 'Sproutz Books',
    color: '77a348',
    archived: false,
    owner: 'admin',
    labels: [
      { title: '2 pts', color: '31cc7c' },
      { title: 'P1 · Asset Report', color: '9A5FBF' },
    ],
    sharing: [{ participant: 'tipishaman', type: 0, edit: true, share: false, manage: false }],
  });
});

test('stacks come out in Deck order, each with its cards in order', () => {
  const snap = snapshotOf({
    stacks: [
      { id: 9, title: 'Backlog', order: 1, cards: [card(2, 'second', { order: 2 }), card(1, 'first', { order: 1 })] },
      { id: 13, title: 'Discussion', order: 0 }, // Deck omits `cards` on an empty stack
    ],
  });
  assert.deepEqual(snap.stacks.map((s) => s.title), ['Discussion', 'Backlog']);
  assert.deepEqual(snap.stacks[1].cards.map((c) => c.title), ['first', 'second']);
  assert.deepEqual(snap.stacks[0].cards, []);
});

test('archived cards merge into their stack, flagged archived', () => {
  const snap = snapshotOf({
    stacks: [{ id: 9, title: 'Backlog', order: 0, cards: [card(1, 'live', { order: 1 })] }],
    archivedStacks: [{ id: 9, title: 'Backlog', order: 0, cards: [card(5, 'old', { order: 0, archived: true })] }],
  });
  assert.deepEqual(
    snap.stacks[0].cards.map((c) => [c.title, c.archived]),
    [['old', true], ['live', false]]
  );
});

test('a card keeps its content; labels and assignees reduce to names; timestamps become ISO', () => {
  const raw = card(7, 'story', {
    labels: [label(15, '2 pts', '31cc7c')],
    assignedUsers: [{ participant: user('tipishaman'), type: 0 }],
    duedate: '2026-12-01T00:00:00+00:00',
  });
  const [snapCard] = snapshotOf({ stacks: [{ id: 9, title: 'Backlog', order: 0, cards: [raw] }] }).stacks[0].cards;
  assert.deepEqual(snapCard, {
    title: 'story',
    description: 'body of story',
    type: 'plain',
    order: 0,
    archived: false,
    done: null,
    duedate: '2026-12-01T00:00:00+00:00',
    labels: ['2 pts'],
    assignedUsers: ['tipishaman'],
    comments: [],
    provenance: {
      sourceId: 7,
      owner: 'claude',
      createdAt: '2026-09-20T20:50:30.000Z',
      lastModified: '2026-09-21T22:45:36.000Z',
    },
  });
});

test('comments attach to their card, oldest first, keeping reply links', () => {
  const commentsByCard = {
    7: [
      { id: 101, message: 'reply', actorId: 'admin', creationDateTime: '2026-10-02T00:00:00+00:00', replyTo: { id: 100 } },
      { id: 100, message: 'first', actorId: 'claude', creationDateTime: '2026-10-01T00:00:00+00:00' },
    ],
  };
  const [snapCard] = snapshotOf({
    stacks: [{ id: 9, title: 'Backlog', order: 0, cards: [card(7, 'story')] }],
    commentsByCard,
  }).stacks[0].cards;
  assert.deepEqual(snapCard.comments, [
    { sourceId: 100, author: 'claude', createdAt: '2026-10-01T00:00:00+00:00', message: 'first', replyTo: null },
    { sourceId: 101, author: 'admin', createdAt: '2026-10-02T00:00:00+00:00', message: 'reply', replyTo: 100 },
  ]);
});

test('a malformed Deck response fails schema validation rather than producing a partial snapshot', () => {
  assert.throws(() =>
    snapshotOf({ stacks: [{ id: 9, title: 'Backlog', order: 0, cards: [card(1, undefined)] }] })
  );
});

test('cardsWithAttachments names the cards whose attachments the snapshot cannot carry', () => {
  const stacks = [
    { id: 9, title: 'Backlog', order: 0, cards: [card(1, 'plain'), card(2, 'has file', { attachmentCount: 2 })] },
    { id: 13, title: 'Discussion', order: 1 },
  ];
  assert.deepEqual(cardsWithAttachments(stacks), [{ id: 2, title: 'has file', attachmentCount: 2 }]);
});

for (const [title, slug] of [
  ['Sproutz Books', 'sproutz-books'],
  ['Welcome to Nextcloud Deck!', 'welcome-to-nextcloud-deck'],
  ['P1 · Asset Report', 'p1-asset-report'],
]) {
  test(`boardSlug("${title}") -> ${slug}`, () => assert.equal(boardSlug(title), slug));
}
