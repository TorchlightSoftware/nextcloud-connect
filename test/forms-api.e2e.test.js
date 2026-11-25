// End-to-end test of the Forms client against a live instance: create a form
// from a spec, check it reads back as specified, submit one response, read it
// back as a Response Row, then delete the form. Network; skipped unless NC_E2E
// is set (run it with `NC_INSTANCE=<name> npm run test:e2e`).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { toResponseRows } from '../lib/form.js';

const spec = {
  title: 'nextcloud-connect e2e (safe to delete)',
  description: 'Created and deleted by test/forms-api.e2e.test.js',
  submitMultiple: true,
  questions: [
    { type: 'multiple_unique', text: 'Trade?', options: ['HVAC', 'Roofing'] },
    { type: 'multiple', text: 'Who keeps the books?', options: ['Me', 'Family', 'Our CPA'] },
    { type: 'long', text: 'Tell us more.', description: 'Anything at all' },
  ],
};

// The parts of a live form a spec controls, in the spec's own shape.
const asSpec = (form) => ({
  title: form.title,
  description: form.description,
  submitMultiple: form.submitMultiple,
  questions: [...form.questions].sort((a, b) => a.order - b.order).map((q) => ({
    type: q.type,
    text: q.text,
    ...(q.description ? { description: q.description } : {}),
    ...(q.options.length ? { options: [...q.options].sort((a, b) => a.order - b.order).map((o) => o.text) } : {}),
  })),
});

describe('Forms API client', { skip: !process.env.NC_E2E && 'set NC_E2E=1 to run against a live instance' }, () => {
  let api;
  let form;

  before(async () => {
    // Loaded here, not at the top: lib/config.js exits without NC_INSTANCE.
    api = await import('../lib/forms-api.js');
    form = await api.createForm(spec);
  });

  after(async () => {
    if (form) await api.deleteForm(form.id);
  });

  it('creates a form that reads back as its spec', () => {
    assert.deepEqual(asSpec(form), spec);
  });

  it('reads a submission back as a Response Row', async () => {
    const [trade, books, more] = [...form.questions].sort((a, b) => a.order - b.order);
    const optionId = (question, text) => question.options.find((o) => o.text === text).id;
    await api.forms('POST', `/forms/${form.id}/submissions`, {
      answers: {
        [trade.id]: [optionId(trade, 'Roofing')],
        [books.id]: [optionId(books, 'Me'), optionId(books, 'Our CPA')],
        [more.id]: ['Always behind'],
      },
    });

    const [row] = toResponseRows(await api.fetchSubmissions(form.id));
    assert.deepEqual(row.answers, {
      'Trade?': 'Roofing',
      'Who keeps the books?': ['Me', 'Our CPA'],
      'Tell us more.': 'Always behind',
    });
  });
});
