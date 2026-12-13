// Tests for slugOf: the slug that names export directories and identifies canvases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugOf } from '../lib/slug.js';

for (const [title, slug] of [
  ['Sproutz Books', 'sproutz-books'],
  ['Welcome to Nextcloud Deck!', 'welcome-to-nextcloud-deck'],
  ['P1 · Asset Report', 'p1-asset-report'],
  ["Raison d'Être", 'raison-d-etre'],
  ['Fractional CTO', 'fractional-cto'],
]) {
  test(`slugOf("${title}") -> ${slug}`, () => assert.equal(slugOf(title), slug));
}
