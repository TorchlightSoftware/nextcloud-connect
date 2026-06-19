// Pure planning core for the Deck staging engine — no I/O, no config, so the
// routing / idempotency / ordering rules are fast to unit-test in isolation.
// deck-staging.js wraps these with the actual Deck calls.

// Validate every record up front and collect the failures, so a batch reports
// all of its bad files at once and writes nothing if any are invalid.
export const collectFailures = (loaded, validate) =>
  loaded
    .map(({ file, record }) => ({ file, ...validate(record) }))
    .filter((r) => !r.ok);

// Decide, per record, whether to create a card or skip it as already present —
// and with what order, description, labels and due date. `existing` maps a
// stack title to `{ titles, baseOrder }`: the lower-cased titles already in the
// stack (for the idempotency check, extended as we go so duplicates *within*
// the batch also collapse to one card) and the order to append after (Deck
// orders ascending, so this is the stack's current max order + 1).
export const planStaging = (loaded, spec, existing) => {
  const titles = new Map([...existing].map(([s, { titles: t }]) => [s, new Set(t)]));
  const nextOrder = new Map([...existing].map(([s, { baseOrder }]) => [s, baseOrder]));

  return loaded.map(({ file, record }) => {
    const title = spec.titleOf(record).trim();
    const stack = spec.stackOf(record);
    const seen = titles.get(stack) ?? new Set();

    if (seen.has(title.toLowerCase())) return { file, title, stack, op: 'skip' };

    const order = nextOrder.get(stack) ?? 0;
    seen.add(title.toLowerCase());
    titles.set(stack, seen);
    nextOrder.set(stack, order + 1);

    return {
      file,
      title,
      stack,
      op: 'create',
      card: {
        title,
        type: 'plain',
        order,
        description: spec.render(record),
        ...(spec.dueDateOf(record) ? { duedate: spec.dueDateOf(record) } : {}),
      },
      labels: spec.labelsOf(record),
    };
  });
};
