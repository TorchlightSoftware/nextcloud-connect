// In-process Deck API client shared by the higher-level tools (staging, export,
// import); the `deck` CLI covers the shell case. JSON for most calls; multipart
// for native attachment uploads; OCS for comments.
import { url, deckApi, deckBase, basicAuth } from './config.js';

const ocsHeaders = { Authorization: basicAuth, 'OCS-APIRequest': 'true' };

// Comments live under the OCS API path, not the index.php Deck path.
const commentsBase = `${url}/ocs/v2.php/apps/deck/api/v1.0`;
const COMMENT_MAX = 1000;

// Issue a JSON Deck request; returns the parsed body, throws on HTTP >= 400.
export const deck = async (method, path, body) => {
  const res = await fetch(deckBase + path, {
    method,
    headers: { ...ocsHeaders, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Deck ${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
};

// Boards and stacks are addressed by title so a tool survives an id change; a
// stack comes back with its cards.
export const findBoard = async (title) => {
  const board = (await deck('GET', '/boards')).find((b) => b.title === title);
  if (!board) throw new Error(`board "${title}" not found`);
  return board;
};

export const findStack = async (boardId, title) => {
  const stack = (await deck('GET', `/boards/${boardId}/stacks`)).find((s) => s.title === title);
  if (!stack) throw new Error(`stack "${title}" not found on board ${boardId}`);
  return stack;
};

// Native card attachment (type=file -> stored in the user's Files). Multipart;
// fetch sets the boundary, so we must NOT add a Content-Type header here.
export const uploadAttachment = async (boardId, stackId, cardId, bytes, filename) => {
  const form = new FormData();
  form.append('type', 'file');
  form.append('file', new Blob([bytes]), filename);
  const res = await fetch(
    `${deckBase}/boards/${boardId}/stacks/${stackId}/cards/${cardId}/attachments`,
    { method: 'POST', headers: ocsHeaders, body: form }
  );
  const text = await res.text();
  if (!res.ok) throw new Error(`attachment ${filename} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
};

// A card's attachments, including files shared to it from Files (API v1.1).
export const getAttachments = async (boardId, stackId, cardId) => {
  const res = await fetch(`${deckApi('v1.1')}/boards/${boardId}/stacks/${stackId}/cards/${cardId}/attachments`, {
    headers: ocsHeaders,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`attachments of card ${cardId} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
};

// Split an over-long message into <= COMMENT_MAX chunks, preferring word breaks.
// Continuation chunks are marked so they read as one thread.
const splitComment = (message) => {
  if (message.length <= COMMENT_MAX) return [message];
  const parts = [];
  let rest = message;
  while (rest.length > COMMENT_MAX) {
    const limit = COMMENT_MAX - 16; // room for the continuation marker
    let cut = rest.lastIndexOf(' ', limit);
    if (cut < limit * 0.6) cut = limit;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  parts.push(rest);
  return parts.map((p, i) => (i === 0 ? p : `*(continued)* ${p}`));
};

// Post a comment to a card (OCS endpoint), auto-splitting past the 1000-char cap.
export const postComment = async (cardId, message) => {
  for (const part of splitComment(message)) {
    const res = await fetch(`${commentsBase}/cards/${cardId}/comments`, {
      method: 'POST',
      headers: { ...ocsHeaders, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ message: part, parentId: null }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`comment on card ${cardId} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
};

// One page of a card's comments (the OCS endpoint pages with limit/offset).
const COMMENT_PAGE = 50;
const getCommentPage = async (cardId, offset) => {
  const res = await fetch(`${commentsBase}/cards/${cardId}/comments?limit=${COMMENT_PAGE}&offset=${offset}`, {
    headers: { ...ocsHeaders, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`get comments card ${cardId} -> HTTP ${res.status}`);
  return JSON.parse(await res.text()).ocs.data;
};

// All comments on a card, every page (used for idempotency checks and export).
export const getComments = async (cardId) => {
  const all = [];
  for (let page; (page = await getCommentPage(cardId, all.length)).length; ) {
    all.push(...page);
    if (page.length < COMMENT_PAGE) break;
  }
  return all;
};
