// Tests for the prospect domain rules — locks the existing behavior in place
// across the deck-staging refactor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProspect, renderDescription, statusOf, DEFAULT_STATUS } from '../lib/prospect.js';

test('validateProspect requires a name and a known category', () => {
  assert.equal(validateProspect({ name: 'Lazy J', category: 'coffee' }).ok, true);
  assert.equal(validateProspect({ category: 'coffee' }).ok, false);
  assert.equal(validateProspect({ name: 'X', category: 'florist' }).ok, false);
});

test('validateProspect rejects an unknown status', () => {
  assert.equal(validateProspect({ name: 'X', category: 'coffee', status: 'Warm' }).ok, false);
  assert.equal(validateProspect({ name: 'X', category: 'coffee', status: 'Current' }).ok, true);
});

test('statusOf defaults to Potential', () => {
  assert.equal(statusOf({}), DEFAULT_STATUS);
  assert.equal(statusOf({ status: 'Urgent' }), 'Urgent');
});

test('renderDescription shows category, placeholders, and a maps link when present', () => {
  const body = renderDescription({ category: 'bnb', town: 'Paonia', mapsQuery: 'Example Inn Paonia CO' });
  assert.match(body, /\*\*Category:\*\* bnb/);
  assert.match(body, /\*\*Town:\*\* Paonia/);
  assert.match(body, /\*\*Phone:\*\* _unknown_/);
  assert.match(body, /\*\*Map:\*\* \[Google Maps\]\(https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
});

test('renderDescription omits the maps block when no query is given', () => {
  assert.doesNotMatch(renderDescription({ category: 'coffee' }), /Google Maps/);
});
