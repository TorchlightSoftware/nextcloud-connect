// Board snapshot — the portable, instance-independent record of one Deck board.
//
// A snapshot is what we carry between NextCloud instances: export-board reads a
// board through the Deck API and writes its snapshot to disk; a later import
// recreates the board from it on another instance. It is plain JSON, addressed
// by *names* rather than Deck ids (ids are per-instance and meaningless once the
// board moves), so labels are referenced by title and users by uid.
//
// Fields Deck will not let an importer set — who owned a card, when it was
// created or last edited, its source id — are kept under `provenance` as a
// historical record, separate from the content an import recreates.
//
// This module is pure (no I/O); the Deck calls live in scripts/export-board.
import { z } from 'zod';

// --- Schema (the canonical shape of a snapshot) ------------------------------

const Comment = z.object({
  sourceId: z.number(),
  author: z.string(),
  createdAt: z.string(),
  message: z.string(),
  replyTo: z.number().nullable(), // sourceId of the comment this replies to
});

const Card = z.object({
  title: z.string().min(1),
  description: z.string(),
  type: z.string(),
  order: z.number(),
  archived: z.boolean(),
  done: z.string().nullable(),
  duedate: z.string().nullable(),
  labels: z.array(z.string()), // board label titles
  assignedUsers: z.array(z.string()), // user uids
  comments: z.array(Comment),
  provenance: z.object({
    sourceId: z.number(),
    owner: z.string(),
    createdAt: z.string(),
    lastModified: z.string(),
  }),
});

const Stack = z.object({
  title: z.string().min(1),
  order: z.number(),
  cards: z.array(Card),
});

export const BoardSnapshot = z.object({
  source: z.object({
    instance: z.string(),
    url: z.string(),
    boardId: z.number(),
    exportedAt: z.string(),
  }),
  board: z.object({
    title: z.string().min(1),
    color: z.string(),
    archived: z.boolean(),
    owner: z.string(),
    labels: z.array(z.object({ title: z.string(), color: z.string() })),
    // Who the board was shared with on the source instance — a reference for
    // re-sharing by hand, since those users may not exist on the target.
    sharing: z.array(
      z.object({ participant: z.string(), type: z.number(), edit: z.boolean(), share: z.boolean(), manage: z.boolean() })
    ),
  }),
  stacks: z.array(Stack),
});

// --- Transform (Deck API responses -> snapshot) -----------------------------

const byOrder = (a, b) => a.order - b.order;
const isoFromUnix = (seconds) => new Date(seconds * 1000).toISOString();

const commentOf = (c) => ({
  sourceId: c.id,
  author: c.actorId,
  createdAt: c.creationDateTime,
  message: c.message,
  replyTo: c.replyTo?.id ?? null,
});

const cardOf = (c, comments = []) => ({
  title: c.title,
  description: c.description ?? '',
  type: c.type,
  order: c.order,
  archived: c.archived,
  done: c.done,
  duedate: c.duedate,
  labels: (c.labels ?? []).map((l) => l.title),
  assignedUsers: (c.assignedUsers ?? []).map((a) => a.participant.uid),
  comments: comments.map(commentOf).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  provenance: {
    sourceId: c.id,
    owner: c.owner?.uid,
    createdAt: isoFromUnix(c.createdAt),
    lastModified: isoFromUnix(c.lastModified),
  },
});

// Deck serves a stack's live and archived cards from two endpoints; a snapshot
// holds them together, each card flagged by its own `archived`.
const cardsByStack = (stacks, archivedStacks) => {
  const cards = new Map();
  for (const s of [...stacks, ...archivedStacks]) cards.set(s.id, [...(cards.get(s.id) ?? []), ...(s.cards ?? [])]);
  return cards;
};

const sharingOf = (acl = []) =>
  acl.map((a) => ({
    participant: a.participant.uid,
    type: a.type,
    edit: a.permissionEdit,
    share: a.permissionShare,
    manage: a.permissionManage,
  }));

// Build a validated BoardSnapshot from the raw Deck responses for one board:
// GET /boards/:id, GET …/stacks, GET …/stacks/archived, and each card's comments
// keyed by card id. Throws if the result does not match the schema.
export const toSnapshot = ({ source, board, stacks, archivedStacks, commentsByCard }) => {
  const cards = cardsByStack(stacks, archivedStacks);
  return BoardSnapshot.parse({
    source: { ...source, boardId: board.id },
    board: {
      title: board.title,
      color: board.color,
      archived: board.archived,
      owner: board.owner?.uid,
      labels: (board.labels ?? []).map(({ title, color }) => ({ title, color })),
      sharing: sharingOf(board.acl),
    },
    stacks: [...stacks].sort(byOrder).map((s) => ({
      title: s.title,
      order: s.order,
      cards: cards.get(s.id).sort(byOrder).map((c) => cardOf(c, commentsByCard[c.id])),
    })),
  });
};

// Cards carrying attachments. A snapshot holds no file bytes, so the exporter
// refuses a board that has any rather than silently dropping them.
export const cardsWithAttachments = (stacks) =>
  stacks
    .flatMap((s) => s.cards ?? [])
    .filter((c) => c.attachmentCount > 0)
    .map(({ id, title, attachmentCount }) => ({ id, title, attachmentCount }));

// A filesystem-safe name for a board's export directory.
export const boardSlug = (title) =>
  title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
