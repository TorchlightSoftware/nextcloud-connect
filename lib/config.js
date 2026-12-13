// NextCloud connection settings for the `claude` service account, selected per
// instance: NC_INSTANCE names a directory under instances/ whose .env holds the
// credentials (e.g. `NC_INSTANCE=sproutz scripts/deck GET /boards`). Shared by
// the `deck` (Deck REST/JSON), `forms` (Forms OCS/JSON) and `dav` (Files/WebDAV)
// client tools.
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';

const root = resolve(import.meta.dirname, '..');

export const instance = process.env.NC_INSTANCE;
if (!instance) {
  console.error(
    'NC_INSTANCE is not set — name an instance from instances/ (e.g. NC_INSTANCE=sproutz).'
  );
  process.exit(1);
}

const envPath = resolve(root, 'instances', instance, '.env');
if (!existsSync(envPath)) {
  console.error(`No config for instance "${instance}" (expected ${envPath}).`);
  process.exit(1);
}
process.loadEnvFile(envPath);

const { NEXTCLOUD_URL, NEXTCLOUD_USER, NEXTCLOUD_APP_PASSWORD } = process.env;

if (!NEXTCLOUD_URL || !NEXTCLOUD_USER || !NEXTCLOUD_APP_PASSWORD) {
  console.error(
    `Missing credentials in ${envPath} ` +
      '(need NEXTCLOUD_URL, NEXTCLOUD_USER, NEXTCLOUD_APP_PASSWORD).'
  );
  process.exit(1);
}

export const url = NEXTCLOUD_URL.replace(/\/+$/, '');
export const user = NEXTCLOUD_USER;
export const pass = NEXTCLOUD_APP_PASSWORD;

// The NextCloud surfaces we talk to: Deck planning, Forms surveys, and the
// user's Files home.
// Deck API by version: v1.1 is the first to list file attachments.
export const deckApi = (version) => `${url}/index.php/apps/deck/api/${version}`;
export const deckBase = deckApi('v1.0');
export const formsBase = `${url}/ocs/v2.php/apps/forms/api/v3`;
export const davBase = `${url}/remote.php/dav/files/${user}`;

// Instance-scoped scratch space — staged records and working files live under
// scratch/<instance>/ so instances never mix.
export const scratchDir = resolve(root, 'scratch', instance);

// Pre-encoded HTTP Basic auth header value, shared by the Deck and Forms clients.
export const basicAuth = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
