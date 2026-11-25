// Trello API credentials for the attachment migration.
// Loaded from .trello.env at the trello-connect root.
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
process.loadEnvFile(resolve(root, '.trello.env'));

const { KEY, TOKEN } = process.env;

if (!KEY || !TOKEN) {
  console.error('Missing KEY or TOKEN in .trello.env (run the authorize flow to get a TOKEN).');
  process.exit(1);
}

export const key = KEY;
export const token = TOKEN;

// Trello requires OAuth1 credentials in an Authorization header to download
// uploaded attachment files (query-string auth is rejected for downloads).
export const authHeader = `OAuth oauth_consumer_key="${KEY}", oauth_token="${TOKEN}"`;
