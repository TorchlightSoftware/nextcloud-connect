// In-process NextCloud Forms API client (OCS, v3), shared by the forms tools;
// the `forms` CLI covers the shell case. Builds live forms from a Form Spec and
// reads their submissions back — see `lib/form.js` for both data shapes.
import { formsBase, basicAuth } from './config.js';
import { parseFormSpec, questionSettings } from './form.js';

// Issue a Forms request; returns the OCS `data` payload, throws on HTTP >= 400.
export const forms = async (method, path, body) => {
  const res = await fetch(formsBase + path, {
    method,
    headers: {
      Authorization: basicAuth,
      'OCS-APIRequest': 'true',
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Forms ${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text).ocs.data;
};

// Add one spec question to a form: create it, apply its settings, add its options.
const addQuestion = async (formId, question) => {
  const { id } = await forms('POST', `/forms/${formId}/questions`, { type: question.type, text: question.text });
  const settings = questionSettings(question);
  if (Object.keys(settings).length) {
    await forms('PATCH', `/forms/${formId}/questions/${id}`, { keyValuePairs: settings });
  }
  if (question.options) {
    await forms('POST', `/forms/${formId}/questions/${id}/options`, { optionTexts: question.options });
  }
  return id;
};

// Hand a form to another user. The creating account keeps only what the
// form's shares grant it.
export const transferForm = (formId, ownerId) =>
  forms('PATCH', `/forms/${formId}`, { keyValuePairs: { ownerId } });

// Create a live form from a Form Spec; returns the new form as the API reports
// it (id, hash, questions…). Questions are added in spec order, so their order
// on the form matches. Ownership moves last, once the form is complete.
export const createForm = async (rawSpec) => {
  const spec = parseFormSpec(rawSpec);
  const { id } = await forms('POST', '/forms', {});
  const { title, description, submitMultiple } = spec;
  await forms('PATCH', `/forms/${id}`, { keyValuePairs: { title, description, submitMultiple } });
  for (const question of spec.questions) await addQuestion(id, question);
  for (const share of spec.shares) await forms('POST', `/forms/${id}/shares`, share);
  if (spec.owner) await transferForm(id, spec.owner);
  return forms('GET', `/forms/${id}`);
};

// A form's questions and submissions, as one payload for `toResponseRows`.
export const fetchSubmissions = (formId) => forms('GET', `/forms/${formId}/submissions`);

export const deleteForm = (formId) => forms('DELETE', `/forms/${formId}`);
