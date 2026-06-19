// Tests for the pure staging planner: validation collection, idempotency,
// town routing, append ordering, and due-date pass-through. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectFailures, planStaging } from '../lib/staging-plan.js';

// A minimal spec standing in for a real record type. Records are
// { name, stack, due } so the routing/ordering is easy to read in assertions.
const spec = {
  titleOf: (r) => r.name,
  stackOf: (r) => r.stack,
  render: (r) => `body:${r.name}`,
  labelsOf: (r) => r.labels ?? [],
  dueDateOf: (r) => r.due,
};

const load = (...records) => records.map((record, i) => ({ file: `f${i}.json`, record }));
const empty = (...stacks) => new Map(stacks.map((s) => [s, { titles: [], baseOrder: 0 }]));

test('collectFailures reports only invalid records, with their file names', () => {
  const validate = (r) => ({ ok: !!r.name, errors: r.name ? [] : ['name is required'] });
  const failures = collectFailures(
    load({ name: 'ok' }, { notName: 'x' }, { name: 'fine' }),
    validate
  );
  assert.deepEqual(failures, [{ file: 'f1.json', ok: false, errors: ['name is required'] }]);
});

test('planStaging creates a card per record, routed to its stack', () => {
  const plan = planStaging(
    load({ name: 'Cherry Days', stack: 'Paonia' }, { name: 'County Fair', stack: 'Hotchkiss' }),
    spec,
    empty('Paonia', 'Hotchkiss')
  );
  assert.equal(plan.length, 2);
  assert.equal(plan[0].op, 'create');
  assert.equal(plan[0].stack, 'Paonia');
  assert.equal(plan[1].stack, 'Hotchkiss');
  assert.equal(plan[0].card.description, 'body:Cherry Days');
});

test('planStaging skips a title already present in that stack (case-insensitive, trimmed)', () => {
  const existing = new Map([['Paonia', { titles: ['cherry days'], baseOrder: 3 }]]);
  const plan = planStaging(load({ name: '  Cherry Days  ', stack: 'Paonia' }), spec, existing);
  assert.equal(plan[0].op, 'skip');
});

test('planStaging dedupes repeats within the same batch', () => {
  const plan = planStaging(
    load({ name: 'RiverFest', stack: 'Paonia' }, { name: 'RiverFest', stack: 'Paonia' }),
    spec,
    empty('Paonia')
  );
  assert.equal(plan[0].op, 'create');
  assert.equal(plan[1].op, 'skip');
});

test('planStaging appends after the stack max order, counting per stack', () => {
  const existing = new Map([
    ['Paonia', { titles: ['x'], baseOrder: 5 }],
    ['Crawford', { titles: [], baseOrder: 0 }],
  ]);
  const plan = planStaging(
    load(
      { name: 'A', stack: 'Paonia' },
      { name: 'B', stack: 'Paonia' },
      { name: 'C', stack: 'Crawford' }
    ),
    spec,
    existing
  );
  assert.equal(plan[0].card.order, 5);
  assert.equal(plan[1].card.order, 6);
  assert.equal(plan[2].card.order, 0);
});

test('planStaging includes duedate only when the record has one', () => {
  const plan = planStaging(
    load({ name: 'Dated', stack: 'Paonia', due: '2026-07-03T12:00:00+00:00' }, { name: 'Undated', stack: 'Paonia' }),
    spec,
    empty('Paonia')
  );
  assert.equal(plan[0].card.duedate, '2026-07-03T12:00:00+00:00');
  assert.equal('duedate' in plan[1].card, false);
});

test('planStaging carries the labels the spec assigns', () => {
  const plan = planStaging(
    load({ name: 'A', stack: 'Paonia', labels: ['booth', 'Lead'] }),
    spec,
    empty('Paonia')
  );
  assert.deepEqual(plan[0].labels, ['booth', 'Lead']);
});
