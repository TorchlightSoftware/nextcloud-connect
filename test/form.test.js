// Tests for the pure Form helpers: Form Spec validation, question settings, and
// Response Rows from a submissions payload. Fixtures mirror the Forms 5.4 API v3
// response shapes (trimmed to the fields that matter). No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseFormSpec, questionSettings, toResponseRows } from '../lib/form.js';

const radio = { type: 'multiple_unique', text: 'Trade?', options: ['HVAC', 'Roofing'] };
const essay = { type: 'long', text: 'Tell us more.' };
const spec = (extra = {}) => ({ title: 'Survey', questions: [radio, essay], ...extra });

// Every saved spec in forms/ is a Torchlight form: valid, handed to admin, and
// editable by the Team group.
const formsDir = resolve(import.meta.dirname, '../forms');
const savedSpecs = readdirSync(formsDir).filter((f) => f.endsWith('.json'));

for (const file of savedSpecs) {
  test(`saved spec ${file} is valid, owned by admin and editable by Team`, () => {
    const parsed = parseFormSpec(JSON.parse(readFileSync(resolve(formsDir, file), 'utf8')));
    assert.equal(parsed.owner, 'admin');
    assert.ok(parsed.shares.some((s) => s.shareWith === 'Team' && s.permissions.includes('edit')));
  });
}

test('a minimal spec gets its defaults', () => {
  const parsed = parseFormSpec(spec());
  assert.equal(parsed.description, '');
  assert.equal(parsed.submitMultiple, false);
  assert.deepEqual(parsed.shares, []);
  assert.equal(parsed.owner, undefined);
});

const invalidSpecs = [
  ['no title', { questions: [essay] }, /title/],
  ['no questions', { title: 'Survey', questions: [] }, /questions/],
  ['a choice question without options', spec({ questions: [{ type: 'multiple', text: 'Pick' }] }), /questions/],
  ['a text question with options', spec({ questions: [{ ...essay, options: ['a'] }] }), /questions/],
  ['an unknown question type', spec({ questions: [{ type: 'essay', text: 'Write' }] }), /questions/],
  ['an unknown share permission', spec({ shares: [{ shareType: 1, shareWith: 'Team', permissions: ['admin'] }] }), /shares/],
  ['an empty owner', spec({ owner: '' }), /owner/],
  ['an unknown field', spec({ colour: 'blue' }), /colour/],
];

for (const [name, raw, message] of invalidSpecs) {
  test(`a spec is rejected for ${name}`, () => {
    assert.throws(() => parseFormSpec(raw), message);
  });
}

const settingsCases = [
  ['nothing beyond type and text', essay, {}],
  ['a description', { ...essay, description: 'Your words' }, { description: 'Your words' }],
  ['required, even when false', { ...essay, isRequired: false }, { isRequired: false }],
];

for (const [name, question, expected] of settingsCases) {
  test(`question settings: ${name}`, () => {
    assert.deepEqual(questionSettings(question), expected);
  });
}

// A submissions payload as GET /forms/:id/submissions returns it: questions in
// any order, submissions newest first.
const option = (id, questionId, text) => ({ id, questionId, text, order: id });
const answer = (id, submissionId, questionId, text) => ({ id, submissionId, questionId, text });
const payload = {
  questions: [
    { id: 12, order: 2, type: 'multiple', text: 'Who keeps the books?', options: [option(5, 12, 'Me'), option(6, 12, 'Our CPA')] },
    { id: 11, order: 1, type: 'multiple_unique', text: 'Trade?', options: [option(1, 11, 'HVAC'), option(2, 11, 'Roofing')] },
    { id: 13, order: 3, type: 'long', text: 'Tell us more.', options: [] },
  ],
  submissions: [
    { id: 8, userId: 'brandon', userDisplayName: '', timestamp: 1764100000, answers: [answer(30, 8, 11, 'Roofing')] },
    {
      id: 7, userId: 'brandon', userDisplayName: 'Brandon', timestamp: 1764000000, answers: [
        answer(20, 7, 12, 'Me'), answer(21, 7, 11, 'HVAC'), answer(22, 7, 12, 'Our CPA'), answer(23, 7, 13, 'Always behind'),
      ],
    },
  ],
  filteredSubmissionsCount: 2,
};

test('response rows: oldest first, answers keyed by question text in question order', () => {
  assert.deepEqual(toResponseRows(payload), [
    {
      id: 7,
      submittedAt: '2025-11-24T16:00:00.000Z',
      respondent: 'Brandon',
      answers: { 'Trade?': 'HVAC', 'Who keeps the books?': ['Me', 'Our CPA'], 'Tell us more.': 'Always behind' },
    },
    {
      id: 8,
      submittedAt: '2025-11-25T19:46:40.000Z',
      respondent: 'brandon',
      answers: { 'Trade?': 'Roofing', 'Who keeps the books?': [], 'Tell us more.': null },
    },
  ]);
  assert.deepEqual(Object.keys(toResponseRows(payload)[0].answers), ['Trade?', 'Who keeps the books?', 'Tell us more.']);
});

test('response rows: a form with no submissions has none', () => {
  assert.deepEqual(toResponseRows({ ...payload, submissions: [] }), []);
});
