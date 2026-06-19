// Pure transforms from a Trello board JSON export to Deck-shaped data.
// No I/O — these only reshape data so the importer can act on it.

// Trello positions are floats; sort ascending to preserve the visible order.
const byPos = (a, b) => (a.pos ?? 0) - (b.pos ?? 0);
const byDate = (a, b) => new Date(a.date) - new Date(b.date);

// Open (non-archived) lists, in board order.
export const openStacks = (board) =>
  board.lists.filter((l) => !l.closed).sort(byPos);

// Open cards within a given list, in list order.
export const openCards = (board, listId) =>
  board.cards.filter((c) => !c.closed && c.idList === listId).sort(byPos);

// Named labels only — Trello's unnamed default palette is skipped.
export const namedLabels = (board) =>
  board.labels.filter((l) => (l.name ?? '') !== '');

// The Trello label ids applied to a card (export carries both forms).
export const cardLabelIds = (card) =>
  card.idLabels?.length ? card.idLabels : (card.labels ?? []).map((l) => l.id);

const trelloColorHex = {
  green: '61bd4f', yellow: 'f2d600', orange: 'ff9f1a', red: 'eb5a46',
  purple: 'c377e0', blue: '0079bf', sky: '00c2e0', lime: '51e898',
  pink: 'ff78cb', black: '344563',
};
export const labelColor = (trelloLabel) => trelloColorHex[trelloLabel.color] ?? '999999';

const checklistMarkdown = (checklist) => {
  const items = (checklist.checkItems ?? [])
    .slice()
    .sort(byPos)
    .map((i) => `- [${i.state === 'complete' ? 'x' : ' '}] ${i.name}`)
    .join('\n');
  return `\n\n## ${checklist.name}\n${items}`;
};

// Compose a card's Deck description: original text + checklists.
// Comments are migrated to native Deck comments; attachments are uploaded.
export const cardDescription = (board, card) => {
  const checklists = (card.idChecklists ?? [])
    .map((id) => board.checklists.find((cl) => cl.id === id))
    .filter(Boolean);
  return (card.desc ?? '') + checklists.map(checklistMarkdown).join('');
};

// A card's comments, oldest first, as {date, author, text}.
export const cardComments = (board, card) =>
  board.actions
    .filter((a) => a.type === 'commentCard' && a.data?.card?.id === card.id)
    .sort(byDate)
    .map((a) => ({
      date: (a.date ?? '').slice(0, 10),
      author: a.memberCreator?.fullName ?? a.memberCreator?.username ?? 'unknown',
      text: a.data.text,
    }));

// Render a comment as a Deck comment message with date/author prepended.
export const commentMessage = ({ date, author, text }) => `**${date} — ${author}:** ${text}`;

// Uploaded file attachments on a card (the only kind present in these exports).
export const fileAttachments = (card) =>
  (card.attachments ?? []).filter((a) => a.isUpload);
