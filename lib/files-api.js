// In-process Files client for the service account: WebDAV for file contents and
// metadata, OCS for sharing. The `dav` and `shares` CLIs cover the shell case.
import { dirname } from 'node:path/posix';
import { createClient } from 'webdav';
import { url, davBase, user, pass, basicAuth } from './config.js';

// WebDAV client over the account's home; paths are relative to it.
export const files = createClient(davBase, { username: user, password: pass });

// Upload bytes (any Uint8Array; webdav takes them as a Buffer), creating the
// parent directory first: plain WebDAV answers 409 when the parent is missing.
export const putFile = async (remotePath, bytes) => {
  const parent = dirname(remotePath);
  if (parent && parent !== '/' && parent !== '.') await files.createDirectory(parent, { recursive: true });
  await files.putFileContents(remotePath, Buffer.from(bytes));
};

// The names in a directory, or none when it doesn't exist yet.
export const namesIn = async (remotePath) =>
  (await files.exists(remotePath)) ? (await files.getDirectoryContents(remotePath)).map((f) => f.basename) : [];

const FILE_ID_PROPFIND =
  '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>';

// A file's or folder's id, which never changes as it moves or is shared.
export const fileIdOf = async (remotePath) =>
  (await files.stat(remotePath, { details: true, data: FILE_ID_PROPFIND })).data.props.fileid;

// A link that opens a file or folder for anyone who can see it, wherever it
// sits in their own Files.
export const fileUrl = (fileId) => `${url}/f/${fileId}`;

// --- Sharing (OCS) ---------------------------------------------------------

const sharesBase = `${url}/ocs/v2.php/apps/files_sharing/api/v1`;

// Who a share goes to; a Deck card share attaches the file to the card.
export const SHARE_TYPE = { user: 0, group: 1, link: 3, deckCard: 12 };

// Permission sums: read 1, update 2, create 4, delete 8, share 16.
export const PERMISSIONS = { read: 1, edit: 15, all: 31 };

// Issue a sharing request; returns the OCS `data` payload, throws on HTTP >= 400.
export const shares = async (method, path, body) => {
  const res = await fetch(sharesBase + path, {
    method,
    headers: {
      Authorization: basicAuth,
      'OCS-APIRequest': 'true',
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Shares ${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text).ocs.data;
};

// Share a path with a user, a group or a Deck card.
export const shareWith = (path, shareType, recipient, permissions) =>
  shares('POST', '/shares', { path, shareType, shareWith: String(recipient), ...(permissions ? { permissions } : {}) });

// The account's shares of the files inside a folder.
export const sharesInside = (folder) => shares('GET', `/shares?path=${encodeURIComponent(folder)}&subfiles=true`);

export const unshare = (shareId) => shares('DELETE', `/shares/${shareId}`);
