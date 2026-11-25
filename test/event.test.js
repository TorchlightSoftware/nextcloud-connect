// Tests for the event domain rules: validation, tag/status selection, the
// label set, due-date derivation, and card rendering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEvent, tagsOf, statusOf, labelsOf, dueDateOf, renderDescription, DEFAULT_STATUS,
} from '../lib/event.js';

const base = { name: 'Cherry Days', town: 'Paonia', date: '2026-07-03' };

test('validateEvent accepts a minimal valid record', () => {
  assert.deepEqual(validateEvent(base), { ok: true, errors: [] });
});

test('validateEvent requires name, a known town, and an ISO first date', () => {
  const { ok, errors } = validateEvent({ name: '', town: 'Denver', date: 'July 3' });
  assert.equal(ok, false);
  assert.equal(errors.length, 3);
});

test('validateEvent rejects unknown tags and statuses', () => {
  assert.equal(validateEvent({ ...base, tags: ['booth', 'catering'] }).ok, false);
  assert.equal(validateEvent({ ...base, status: 'Maybe' }).ok, false);
  assert.equal(validateEvent({ ...base, tags: ['booth', 'partner'], status: 'Booked' }).ok, true);
});

test('tagsOf returns known tags in canonical order, ignoring junk', () => {
  assert.deepEqual(tagsOf({ tags: ['partner', 'retail'] }), ['retail', 'partner']);
  assert.deepEqual(tagsOf({}), []);
});

test('statusOf defaults a fresh find to Lead', () => {
  assert.equal(statusOf({}), DEFAULT_STATUS);
  assert.equal(statusOf({ status: 'Booked' }), 'Booked');
});

test('labelsOf assigns tags then status, and never the town (that is the column)', () => {
  assert.deepEqual(labelsOf({ town: 'Paonia', tags: ['booth'], status: 'Pursuing' }), ['booth', 'Pursuing']);
  assert.deepEqual(labelsOf(base), [DEFAULT_STATUS]);
});

test('dueDateOf anchors the first day at noon UTC', () => {
  assert.equal(dueDateOf(base), '2026-07-03T12:00:00+00:00');
  assert.equal(dueDateOf({ date: 'soon' }), undefined);
});

test('renderDescription leads with the opportunity read-out and shows placeholders', () => {
  const body = renderDescription({ ...base, tags: ['booth', 'partner'], venue: 'Town Park' });
  assert.match(body, /\*\*Opportunity:\*\* booth, partner/);
  assert.match(body, /\*\*Venue \/ location:\*\* Town Park/);
  // an absent field keeps its heading but renders a blank slot, not "_unknown_"
  assert.match(body, /\*\*Phone:\*\* *\n/);
  assert.doesNotMatch(body, /\*\*Phone:\*\* _unknown_/);
  // Source is a separate deliberate placeholder, still shown when missing
  assert.match(body, /\*\*Source:\*\* _unknown_/);
});

test('renderDescription marks an unassessed event for follow-up', () => {
  assert.match(renderDescription(base), /\*\*Opportunity:\*\* _to assess_/);
});

test('renderDescription shows a Recurring line only when the event recurs', () => {
  assert.doesNotMatch(renderDescription(base), /Recurring/);
  assert.match(
    renderDescription({ ...base, recurring: 'Fridays, May–Oct' }),
    /\*\*Recurring:\*\* Fridays, May–Oct/
  );
});
