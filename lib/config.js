// NextCloud connection settings for the `claude` service account.
// Loaded once from .nextcloud.env at the project root and shared by the
// `deck` (Deck REST/JSON) and `dav` (Files/WebDAV) client tools.
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
process.loadEnvFile(resolve(root, '.nextcloud.env'));

const { NEXTCLOUD_URL, NEXTCLOUD_USER, NEXTCLOUD_APP_PASSWORD } = process.env;

if (!NEXTCLOUD_URL || !NEXTCLOUD_USER || !NEXTCLOUD_APP_PASSWORD) {
  console.error(
    'Missing credentials in .nextcloud.env ' +
      '(need NEXTCLOUD_URL, NEXTCLOUD_USER, NEXTCLOUD_APP_PASSWORD).'
  );
  process.exit(1);
}

export const url = NEXTCLOUD_URL.replace(/\/+$/, '');
export const user = NEXTCLOUD_USER;
export const pass = NEXTCLOUD_APP_PASSWORD;

// The two NextCloud surfaces we talk to: Deck planning, and the user's Files home.
export const deckBase = `${url}/index.php/apps/deck/api/v1.0`;
export const davBase = `${url}/remote.php/dav/files/${user}`;

// Pre-encoded HTTP Basic auth header value, shared by the Deck clients.
export const basicAuth = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
