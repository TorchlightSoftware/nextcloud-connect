// Canvas I/O: reading the PPTX template, rendering a canvas, and Publish — the
// last step of promotion (see lib/canvas.js for the steps and the rules).
//
// Publish puts a canvas revision into its series folder in Files, then adds or
// replaces its card on Business Model Vetting by slug. The PPTX links to the
// card, the card links to its sources, the latest file and the series folder,
// and the latest file is the card's one attachment: shared to the card, so
// NextCloud holds a single copy.
import { url } from './config.js';
import { deck, findBoard } from './deck-api.js';
import { files, putFile, namesIn, fileIdOf, fileUrl, shareWith, sharesInside, unshare, SHARE_TYPE } from './files-api.js';
import { fillPptx, templateFields } from './pptx.js';
import {
  HEADER, NEW_CANVAS_STACK, cardUrl, canvasFileName, findCanvasCard, missingTemplateFields,
  nextRevision, renderCanvasCard, slideValues,
} from './canvas.js';

// Where canvases live: the vetting board, the Files folder holding one series
// folder per canvas, and the template inside it.
export const canvasHome = ({ boardName, folder }) => ({ boardName, folder, template: `${folder}/DE Canvas.pptx` });

// The template's bytes, refused if it lacks a shape for any canvas field.
export const readTemplate = async (templatePath) => {
  const bytes = await files.getFileContents(templatePath);
  const missing = missingTemplateFields(templateFields(bytes));
  if (missing.length) throw new Error(`${templatePath} has no shape for: ${missing.join(', ')}`);
  return bytes;
};

// A canvas as a PPTX, its product name linked to its card when it has one.
export const renderCanvas = (templateBytes, canvas, cardLink) =>
  fillPptx(templateBytes, slideValues(canvas), cardLink && { field: HEADER.product, url: cardLink });

// Deck answers a card it just created with its owner as a uid, and a card it
// lists with its owner as a user object.
const ownerUid = (card) => (typeof card.owner === 'string' ? card.owner : card.owner.uid);

// The canvas's card, created empty in the starting stack if it has none yet.
const canvasCard = async (boardId, canvas) => {
  const stacks = await deck('GET', `/boards/${boardId}/stacks`);
  const found = findCanvasCard(stacks, canvas.slug);
  if (found) return found;
  const stack = stacks.find((s) => s.title === NEW_CANVAS_STACK);
  if (!stack) throw new Error(`board ${boardId} has no "${NEW_CANVAS_STACK}" stack`);
  const card = await deck('POST', `/boards/${boardId}/stacks/${stack.id}/cards`, { title: canvas.title, type: 'plain', order: 0 });
  return { stack, card };
};

// Attach the latest revision to the card by sharing it there, then drop the
// card's shares of earlier revisions, so the card always has exactly one.
const attachLatest = async (cardId, seriesFolder, filePath) => {
  await shareWith(filePath, SHARE_TYPE.deckCard, cardId);
  const earlier = (await sharesInside(seriesFolder)).filter(
    (s) => s.share_type === SHARE_TYPE.deckCard && s.share_with === String(cardId) && s.path !== filePath
  );
  for (const share of earlier) await unshare(share.id);
};

// Publish one canvas revision; returns where it went. Refuses a revision that
// isn't the next in its series, so a published revision is never overwritten.
export const publishCanvas = async (canvas, home) => {
  const series = `${home.folder}/${canvas.slug}`;
  const expected = nextRevision(await namesIn(series), canvas.slug);
  if (canvas.revision !== expected) {
    throw new Error(`${canvas.slug} is at r${expected - 1}; publish it as revision ${expected}`);
  }
  const template = await readTemplate(home.template);

  const board = await findBoard(home.boardName);
  const { stack, card } = await canvasCard(board.id, canvas);
  const cardLink = cardUrl(url, board.id, card.id);

  const filePath = `${series}/${canvasFileName(canvas)}`;
  await putFile(filePath, renderCanvas(template, canvas, cardLink));
  const [fileId, folderId] = await Promise.all([fileIdOf(filePath), fileIdOf(series)]);

  await deck('PUT', `/boards/${board.id}/stacks/${stack.id}/cards/${card.id}`, {
    title: canvas.title,
    type: card.type,
    owner: ownerUid(card),
    order: card.order,
    duedate: card.duedate,
    description: renderCanvasCard(canvas, {
      fileUrl: fileUrl(fileId),
      folderUrl: fileUrl(folderId),
      folderPath: series.replace(/^\//, ''),
    }),
  });
  await attachLatest(card.id, series, filePath);
  return { boardId: board.id, stackId: stack.id, cardId: card.id, cardLink, filePath };
};
