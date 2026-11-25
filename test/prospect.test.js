// Tests for the prospect domain rules — locks the existing behavior in place
// across the deck-staging refactor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateProspect, renderDescription, statusOf, tagsOf, labelsOf, DEFAULT_STATUS,
} from '../lib/prospect.js';

test('validateProspect requires a name and a known category', () => {
  assert.equal(validateProspect({ name: 'Lazy J', category: 'coffee' }).ok, true);
  assert.equal(validateProspect({ category: 'coffee' }).ok, false);
  assert.equal(validateProspect({ name: 'X', category: 'florist' }).ok, false);
});

test('validateProspect rejects an unknown status', () => {
  assert.equal(validateProspect({ name: 'X', category: 'coffee', status: 'Warm' }).ok, false);
  assert.equal(validateProspect({ name: 'X', category: 'coffee', status: 'Current' }).ok, true);
});

test('validateProspect accepts known tags and a list, rejects unknown tags', () => {
  assert.equal(validateProspect({ name: 'X', category: 'grocery', tags: ['FR', 'alcohol'] }).ok, true);
  assert.equal(validateProspect({ name: 'X', category: 'grocery', tags: ['FR', 'florist'] }).ok, false);
  assert.equal(validateProspect({ name: 'X', category: 'grocery', list: 'Relationships' }).ok, true);
  assert.equal(validateProspect({ name: 'X', category: 'grocery', list: '' }).ok, false);
});

test('statusOf defaults to Potential', () => {
  assert.equal(statusOf({}), DEFAULT_STATUS);
  assert.equal(statusOf({ status: 'Urgent' }), 'Urgent');
});

test('tagsOf returns known tags in canonical order, ignoring junk', () => {
  assert.deepEqual(tagsOf({ tags: ['alcohol', 'FR', 'florist'] }), ['alcohol', 'FR']);
  assert.deepEqual(tagsOf({}), []);
});

test('labelsOf is status + category + tags, de-duplicated', () => {
  assert.deepEqual(
    labelsOf({ category: 'grocery', tags: ['FR', 'alcohol'] }),
    ['Potential', 'grocery', 'alcohol', 'FR']
  );
  // a tag repeating the primary category collapses rather than double-labeling
  assert.deepEqual(labelsOf({ category: 'grocery', tags: ['grocery', 'FR'] }), ['Potential', 'grocery', 'FR']);
});

test('renderDescription shows category, a blank slot for absent fields, and a maps link when present', () => {
  const body = renderDescription({ category: 'bnb', town: 'Paonia', mapsQuery: 'Example Inn Paonia CO' });
  assert.match(body, /\*\*Category:\*\* bnb/);
  assert.match(body, /\*\*Town:\*\* Paonia/);
  // an absent field keeps its heading but renders no value (a slot to fill in),
  // never the old "_unknown_" placeholder
  assert.match(body, /\*\*Phone:\*\* *\n/);
  assert.doesNotMatch(body, /\*\*Phone:\*\* _unknown_/);
  assert.match(body, /\*\*Map:\*\* \[Google Maps\]\(https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
});

test('renderDescription shows the wholesale-fit fields, filled or left blank', () => {
  const body = renderDescription({ category: 'grocery', freezer: 'Yes — open reach-in freezer up front' });
  assert.match(body, /\*\*Retail freezer:\*\* Yes — open reach-in freezer up front/);
  assert.match(body, /\*\*Commercial kitchen:\*\* *\n/);
  assert.match(body, /\*\*Customer volume:\*\* *\n/);
  assert.doesNotMatch(body, /\*\*Commercial kitchen:\*\* _unknown_/);
});

test('renderDescription omits the maps block when no query is given', () => {
  assert.doesNotMatch(renderDescription({ category: 'coffee' }), /Google Maps/);
});
