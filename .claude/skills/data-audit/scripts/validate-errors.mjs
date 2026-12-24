// The known list of `--validate` errors (known-validate-errors.json): check that
// every entry has its reason, and compare the list with what the parser reports.
// An entry is either a fault that belongs to a task (`task` and `wrong`) or an
// error accepted on purpose (`accepted`); both say in `print` what the printed
// datasheet shows and where that was checked. repro-check.mjs imports this.
import fs from 'node:fs';

/** Shorter than this is a placeholder ("ok", "known"), not a reason. */
export const MIN_REASON_LENGTH = 20;
const TASK_ID = /^\d{1,2}\.\d{2}$/;
/** The only keys an entry may have; anything else is a typo or a leftover. */
const KNOWN_KEYS = ['faction', 'unit', 'message', 'print', 'task', 'wrong', 'accepted'];
/** The three names that identify an error; they must not have spaces at either end. */
const NAME_KEYS = ['faction', 'unit', 'message'];

export const errorKey = (e) => `${e.faction} / ${e.unit}: ${e.message}`;

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isReason = (v) => typeof v === 'string' && v.trim().length >= MIN_REASON_LENGTH;

/** Every problem with the parsed list, each naming its entry. Empty means valid. */
export function checkKnownList(list) {
  if (!Array.isArray(list?.errors)) return ['the list has no "errors" array'];
  const problems = [];
  const seen = new Set();
  list.errors.forEach((e, i) => {
    if (typeof e !== 'object' || e === null) {
      problems.push(`entry ${i + 1}: not an object`);
      return;
    }
    const name = `entry ${i + 1} (${errorKey(e)})`;
    const bad = (why) => problems.push(`${name}: ${why}`);
    const unknown = Object.keys(e).filter((k) => !KNOWN_KEYS.includes(k));
    unknown.forEach((k) => bad(`unknown key "${k}" (allowed keys: ${KNOWN_KEYS.join(', ')})`));
    const missing = NAME_KEYS.filter((k) => !isText(e[k]));
    if (missing.length) bad(`needs ${missing.join(', ')}`);
    else if (seen.has(errorKey(e))) bad('listed twice');
    seen.add(errorKey(e));
    NAME_KEYS.filter((k) => isText(e[k]) && e[k] !== e[k].trim()).forEach((k) =>
      bad(`"${k}" has spaces at the start or end`)
    );
    const hasTask = 'task' in e;
    const hasAccepted = 'accepted' in e;
    if (hasTask === hasAccepted) {
      // A misspelled key leaves neither; the unknown-key problem above already names it.
      if (hasTask || unknown.length === 0) {
        bad(`needs exactly one of "task" and "accepted", has ${hasTask ? 'both' : 'neither'}`);
      }
    } else if (hasTask) {
      if (typeof e.task !== 'string' || !TASK_ID.test(e.task)) bad('"task" must be a task id such as 21.00');
      if (!isReason(e.wrong)) bad(`"wrong" must say what is wrong (${MIN_REASON_LENGTH} characters or more)`);
    } else {
      if (!isReason(e.accepted)) bad(`"accepted" must give the reason (${MIN_REASON_LENGTH} characters or more)`);
      if ('wrong' in e) bad('"wrong" goes only with "task": an accepted error has no fault to describe');
    }
    if (!isReason(e.print)) {
      bad(`"print" must say what the datasheet shows and where (${MIN_REASON_LENGTH} characters or more)`);
    }
  });
  return problems;
}

/** Read and check the list file: `{ entries, problems }`, with no entries if anything is wrong. */
export function loadKnownList(file) {
  let list;
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return { entries: [], problems: [`cannot read ${file}: ${err.message}`] };
  }
  const problems = checkKnownList(list);
  return { entries: problems.length ? [] : list.errors, problems };
}

/** `found` holds error keys from the parser; returns those not listed and those no longer reported. */
export function compareErrors(found, entries) {
  const foundKeys = new Set(found);
  const knownKeys = new Set(entries.map(errorKey));
  return {
    newErrors: [...foundKeys].filter((k) => !knownKeys.has(k)),
    goneErrors: [...knownKeys].filter((k) => !foundKeys.has(k)),
  };
}

export function summaryLine(found, entries) {
  const { newErrors, goneErrors } = compareErrors(found, entries);
  const perTask = new Map();
  for (const e of entries) if (e.task) perTask.set(e.task, (perTask.get(e.task) ?? 0) + 1);
  const parts = [...perTask.keys()]
    .sort()
    .map((t) => `${perTask.get(t)} ${perTask.get(t) === 1 ? 'belongs' : 'belong'} to task ${t}`);
  parts.push(`${entries.filter((e) => 'accepted' in e).length} accepted`);
  return `validate errors: ${new Set(found).size} found, ${entries.length} known (${parts.join(', ')}); new ${newErrors.length}, gone ${goneErrors.length}`;
}
