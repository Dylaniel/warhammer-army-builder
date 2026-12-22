// Abilities: exact wording from game-datacards, else Wahapedia, saying which. 40kdc holds no
// rules text; it only says which wargear an ability needs.

import type { KdcUnit } from '../kdc';
import type { Findings } from './findings';
import { NO_ROW, RULED } from './findings';
import { idMaker } from './ids';
import {
  cleanName,
  looseKey,
  nameKey,
  slugify,
  statValue,
  withoutRemark,
  wordingKey,
} from './notation';
import type { Sheet, SheetAbility } from './sheet';
import type { Statements } from './vote';

export interface Ability {
  id: string;
  type: string;
  name: string;
  /** null when the two text sources give different ratings. */
  value?: string | null;
  /** Wargear the model must have for the ability. */
  requiresWargear?: { name: string; itemIds: string[] };
  text: string | null;
  textSource?: 'gdc' | 'wahapedia';
}

const bare = (name: string): string => nameKey(name.replace(/\([^()]*\)/g, ''));

/** Item and ability names as they are matched: loose, without a trailing bracketed remark. */
const itemKey = (name: string): string => looseKey(withoutRemark(cleanName(name)));

/** Where two wordings first part, with a little of each around it. */
export function firstDifference(a: string, b: string): { a: string; b: string } {
  // Words that are only punctuation or markup are left out, so the two stay in step.
  const words = (text: string): string[] =>
    text
      .replace(/<[^<>]*>/g, ' ')
      .split(/\s+/)
      .filter((word) => wordingKey(word));
  const same = (c: string, d: string): boolean => wordingKey(c) === wordingKey(d);
  const xs = words(a);
  const ys = words(b);
  let at = 0;
  while (at < Math.min(xs.length, ys.length) && same(xs[at], ys[at])) at += 1;
  const from = Math.max(0, at - 6);
  return { a: xs.slice(from, at + 12).join(' '), b: ys.slice(from, at + 12).join(' ') };
}

/** A Damaged ability is one by its range, whether or not its name says "Wounds Remaining". */
const paired = ({ type, name }: SheetAbility): string =>
  type === 'damaged' ? name.replace(/\s*wounds remaining$/i, '') : name;

/** The other source's ability of the same name: exactly, else without a bracketed remark. */
function take(rest: SheetAbility[], wanted: SheetAbility): SheetAbility | undefined {
  const name = paired(wanted);
  let at = rest.findIndex((a) => nameKey(paired(a)) === nameKey(name));
  if (at < 0) at = rest.findIndex((a) => bare(paired(a)) === bare(name));
  return at < 0 ? undefined : rest.splice(at, 1)[0];
}

/** `where` names the faction and unit, for the error that stops the run. */
export function buildAbilities(
  sheets: Sheet[],
  kdc: KdcUnit | null,
  findings: Findings,
  where = 'a unit'
): Ability[] {
  const gdc = sheets.find((s) => s.source === 'gdc');
  const waha = sheets.find((s) => s.source === 'wahapedia');
  const rest = [...(waha?.abilities ?? [])];
  const pairs: { gdc?: SheetAbility; waha?: SheetAbility }[] = (gdc?.abilities ?? []).map((a) => ({
    gdc: a,
    waha: take(rest, a),
  }));
  pairs.push(...rest.map((a) => ({ waha: a })));

  const nextId = idMaker();
  return pairs.map((pair): Ability => {
    const main = pair.gdc ?? pair.waha!;
    if (!pair.gdc?.name && !pair.waha?.name) {
      const sources = [pair.gdc && 'game-datacards', pair.waha && 'Wahapedia'].filter(Boolean);
      throw new Error(`${where}: an ability in ${sources.join(' and ')} has no name`);
    }
    const id = nextId(slugify(main.name));
    const path = `abilities[${id}]`;
    // game-datacards repeats a Support list as an ability; the official list is in `support`.
    const attachList =
      main.type === 'special' && /^this model can be attached/i.test(main.text ?? '');
    if (gdc && waha && (!pair.gdc || !pair.waha) && !attachList) {
      findings.differ('ability-presence', path, {
        gdc: pair.gdc ? pair.gdc.name : NO_ROW,
        wahapedia: pair.waha ? pair.waha.name : NO_ROW,
      });
    }
    const ruled = findings.ruling(`${path}.text`);
    const sourced = pair.gdc?.text ? 'gdc' : pair.waha?.text ? 'wahapedia' : undefined;
    const textSource = ruled === undefined ? sourced : undefined;
    const text = ruled ?? pair.gdc?.text ?? pair.waha?.text ?? null;
    if (text === null)
      findings.gap('ability-text', `${path}.text`, `no rules text for "${main.name}"`);
    if (
      pair.gdc?.text &&
      pair.waha?.text &&
      wordingKey(pair.gdc.text) !== wordingKey(pair.waha.text)
    ) {
      const part = firstDifference(pair.gdc.text, pair.waha.text);
      findings.differ(
        'ability-wording',
        `${path}.text`,
        { gdc: part.a, wahapedia: part.b },
        { ...(ruled !== undefined && { result: ruled, detail: RULED }) }
      );
    }
    let value = main.value;
    const ratings: Statements = {};
    if (pair.gdc?.value) ratings.gdc = statValue(pair.gdc.value) ?? pair.gdc.value;
    if (pair.waha?.value) ratings.wahapedia = statValue(pair.waha.value) ?? pair.waha.value;
    if (new Set(Object.values(ratings)).size > 1) {
      findings.differ('ability-value', `${path}.value`, ratings, { result: null });
      findings.gap('ability-value', `${path}.value`, 'no two sources agree', ratings);
    }
    value ??= pair.waha?.value;
    const disputed = new Set(Object.values(ratings)).size > 1;

    const kdcRef = kdc?.abilities.find(
      (a) => a.wargear !== null && itemKey(String(a.definition.name)) === itemKey(main.name)
    );
    const items = kdc ? [...kdc.weapons, ...kdc.wargear] : [];
    const item = kdcRef && items.find((w) => w.id === kdcRef.wargear);
    const needs = main.wargear ?? (item ? cleanName(String(item.name)) : undefined);
    const named = items.filter((w) => itemKey(String(w.name)) === itemKey(main.name));
    const itemIds = named.length
      ? Array.from(new Set(named.map((w) => String(w.id))))
      : kdcRef?.wargear
        ? [kdcRef.wargear]
        : [];
    return {
      id,
      type: main.type,
      name: main.name,
      ...(disputed ? { value: null } : value !== undefined && { value }),
      ...(needs !== undefined && {
        requiresWargear: { name: needs, itemIds },
      }),
      text,
      ...(textSource && { textSource }),
    };
  });
}
