// Deck staging engine — turn a batch of staged JSON records into Deck cards.
//
// One generic pipeline serves every "stage records into a board" tool
// (prospects, events, …): validate the whole batch, ensure the labels exist,
// then create one card per record — idempotently (a title already in its target
// stack is skipped, so re-runs are safe).
//
// A record type plugs in by passing a `spec` (see the shape below). The pure
// rules of a type — how a record validates, renders, which stack/labels/date it
// maps to — live in that type's own module (prospect.js, event.js); the Deck
// I/O lives here once. The decision-making is split out as a pure `planStaging`
// so the routing/idempotency/ordering logic is unit-testable without a network.
//
// spec = {
//   boardName,                       // board to stage into (addressed by title)
//   ensureLabels: [{title, color}],  // labels to create on the board if missing
//   validate(record) -> {ok, errors},
//   titleOf(record)  -> card title (also the idempotency key within a stack),
//   stackOf(record)  -> stack title the card belongs in,
//   render(record)   -> markdown card description,
//   labelsOf(record) -> [labelTitle, …] to assign to the card,
//   dueDateOf(record)-> ISO 8601 string | undefined (card due date),
// }
import { deck, findBoard, findStack } from './deck-api.js';
import { collectFailures, planStaging } from './staging-plan.js';

// --- Deck I/O -------------------------------------------------------------

// Create any missing labels from the spec; return a title -> id map of ALL the
// board's labels (the new ones plus whatever was already there). In a dry run we
// only read the board and report which labels WOULD be created — no writes.
const ensureLabels = async (boardId, wanted, dryRun) => {
  const board = await deck('GET', `/boards/${boardId}`);
  const byTitle = new Map((board.labels ?? []).map((l) => [l.title, l.id]));
  for (const { title, color } of wanted) {
    if (byTitle.has(title)) continue;
    if (dryRun) { console.log(`~ would create label ${title}`); continue; }
    const label = await deck('POST', `/boards/${boardId}/labels`, { title, color });
    byTitle.set(title, label.id);
    console.log(`+ label ${title}`);
  }
  return byTitle;
};

const assignLabel = (boardId, stackId, cardId, labelId) =>
  deck('PUT', `/boards/${boardId}/stacks/${stackId}/cards/${cardId}/assignLabel`, { labelId });

// Run a validated plan against Deck: create each card in its stack and assign
// its labels. Pulled out of the orchestration so the network calls sit in one
// short, obvious place. A dry run walks the same plan but writes nothing —
// printing what WOULD be created/skipped so a batch can be reviewed first.
const executePlan = async (plan, { boardId, stacks, labels }, dryRun) => {
  let created = 0,
    skipped = 0;
  for (const item of plan) {
    if (item.op === 'skip') {
      console.log(`• skip (exists): ${item.title}`);
      skipped++;
      continue;
    }
    const missing = item.labels.filter((t) => labels.get(t) == null);
    for (const t of missing) console.error(`  ! no "${t}" label on board ${boardId}`);
    const mark = dryRun ? '~ WOULD create' : '✓';
    console.log(`${mark} ${item.title}  [${item.labels.join(' | ')}]  -> ${item.stack}  (${item.file})`);
    created++;
    if (dryRun) continue;

    const stack = stacks.get(item.stack);
    const card = await deck('POST', `/boards/${boardId}/stacks/${stack.id}/cards`, item.card);
    for (const labelTitle of item.labels) {
      const labelId = labels.get(labelTitle);
      if (labelId != null) await assignLabel(boardId, stack.id, card.id, labelId);
    }
  }
  return { created, skipped };
};

// Stage a loaded batch ([{file, record}]) into Deck per `spec`. Validates the
// whole batch first (writes nothing if any record is invalid), then plans and
// executes. With { dryRun: true } it reads the board and prints the plan without
// writing anything — a safe preview before the real run. Returns
// {created, skipped}; throws if validation fails.
export const stageToDeck = async (loaded, spec, { dryRun = false } = {}) => {
  const failures = collectFailures(loaded, spec.validate);
  if (failures.length) {
    for (const f of failures) console.error(`✗ ${f.file}: ${f.errors.join('; ')}`);
    throw new Error(`${failures.length} invalid record(s); nothing written`);
  }

  const board = await findBoard(spec.boardName);
  const labels = await ensureLabels(board.id, spec.ensureLabels, dryRun);

  // Resolve every stack the batch routes into, and read its current titles for
  // the idempotency check.
  const stackTitles = [...new Set(loaded.map(({ record }) => spec.stackOf(record)))];
  const stacks = new Map();
  const existing = new Map();
  for (const title of stackTitles) {
    const stack = await findStack(board.id, title);
    const cards = stack.cards ?? [];
    stacks.set(title, stack);
    existing.set(title, {
      titles: cards.map((c) => c.title.trim().toLowerCase()),
      baseOrder: cards.reduce((max, c) => Math.max(max, c.order ?? 0), -1) + 1,
    });
  }

  const plan = planStaging(loaded, spec, existing);
  const { created, skipped } = await executePlan(plan, { boardId: board.id, stacks, labels }, dryRun);
  const verb = dryRun ? `Dry run: ${created} would be created` : `Done: ${created} created`;
  console.log(`\n${verb}, ${skipped} skipped.`);
  return { created, skipped };
};
