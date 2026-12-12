// Form — a NextCloud Forms survey, described as data.
//
// Pure helpers, no I/O. A Form Spec is the portable description of a form we
// want to exist (title, settings, who it is shared with, its questions in
// order); `lib/forms-api.js` turns one into a live form. A Response Row is one
// submission read back out, keyed by question text so it can be analysed
// without the form's numeric ids.

import { z } from 'zod';

// Questions answered by picking from options: radio (multiple_unique),
// checkbox (multiple), dropdown.
export const CHOICE_TYPES = ['multiple_unique', 'multiple', 'dropdown'];

// Questions answered in free text, or a date/time.
export const TEXT_TYPES = ['short', 'long', 'date', 'datetime', 'time'];

// The question type whose answer is a list rather than a single value.
const MANY_ANSWER_TYPES = ['multiple'];

const questionBase = {
  text: z.string().min(1),
  description: z.string().optional(),
  isRequired: z.boolean().optional(),
};

const ChoiceQuestion = z.object({
  ...questionBase,
  type: z.enum(CHOICE_TYPES),
  options: z.array(z.string().min(1)).min(1),
}).strict();

const TextQuestion = z.object({
  ...questionBase,
  type: z.enum(TEXT_TYPES),
}).strict();

// A share grants a user (shareType 0), group (1) or public link (3) the
// listed permissions on the form.
const Share = z.object({
  shareType: z.union([z.literal(0), z.literal(1), z.literal(3)]),
  shareWith: z.string().default(''),
  permissions: z.array(z.enum(['submit', 'edit', 'results', 'results_delete'])).min(1),
}).strict();

export const FormSpec = z.object({
  title: z.string().min(1),
  description: z.string().default(''),
  // One respondent may submit more than once: needed when an interviewer
  // records many conversations under their own account.
  submitMultiple: z.boolean().default(false),
  shares: z.array(Share).default([]),
  // The user the form is handed to once built: the creating account keeps
  // only what its shares grant it, so give it one (e.g. through a group).
  owner: z.string().min(1).optional(),
  questions: z.array(z.union([ChoiceQuestion, TextQuestion])).min(1),
}).strict();

// Parse a Form Spec, throwing a readable error naming every problem.
export const parseFormSpec = (raw) => {
  const result = FormSpec.safeParse(raw);
  if (!result.success) throw new Error(`invalid form spec:\n${z.prettifyError(result.error)}`);
  return result.data;
};

// The question settings a spec states beyond type and text, as the Forms API
// keyValuePairs to set after the question is created.
export const questionSettings = ({ description, isRequired }) =>
  Object.fromEntries(Object.entries({ description, isRequired }).filter(([, v]) => v !== undefined));

const byOrder = (a, b) => a.order - b.order;

// One question's answer within a submission: a list for checkbox questions,
// otherwise the single answer text, or null when unanswered.
const answerOf = (question, answers) => {
  const texts = answers.filter((a) => a.questionId === question.id).map((a) => a.text);
  return MANY_ANSWER_TYPES.includes(question.type) ? texts : (texts[0] ?? null);
};

// Response Rows from the Forms submissions payload: one per submission, oldest
// first, answers keyed by question text in the form's question order.
export const toResponseRows = ({ questions, submissions }) => {
  const ordered = [...questions].sort(byOrder);
  return [...submissions]
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((s) => ({
      id: s.id,
      submittedAt: new Date(s.timestamp * 1000).toISOString(),
      respondent: s.userDisplayName || s.userId,
      answers: Object.fromEntries(ordered.map((q) => [q.text, answerOf(q, s.answers)])),
    }));
};
