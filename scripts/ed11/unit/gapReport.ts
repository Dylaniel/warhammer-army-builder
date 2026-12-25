// `reports/gaps-and-conflicts.json` (complete) and `.md` (readable). Both depend only on the
// sources and the hand-kept files.

import { sorted } from '../text';
import { SOURCE_NAMES } from './compareWargear';
import type { Factions, ReportItem } from './faction';
import { NO_ROW, RULED } from './findings';
import type { Category } from './findings';
import { looseKey } from './notation';
import { SOURCES } from './vote';

const CATEGORIES: [Category, string, string][] = [
  [
    'gap',
    'Gaps',
    'Something the sources do not settle or do not cover. The unit file leaves it empty or marks ' +
      'it as unsettled rather than guessing.',
  ],
  [
    'disagreement',
    'Disagreements',
    'The sources do not say the same thing. Where two of them agree, their value is used. Weapon ' +
      'swaps and starting equipment are the exception: the unit file holds what 40kdc says.',
  ],
  ['note', 'Notes', 'Things worth knowing that are neither of the above.'],
];

/** Plain words for each kind of item, for a reader who does not know the game. */
export const KINDS: Record<string, string> = {
  'no-record': 'A source has no entry for this unit at all',
  'no-composition': 'No source says which models make up the unit',
  'no-structured-wargear':
    'What may be changed or added exists only as printed sentences, not as data the app can use',
  'no-structured-loadout': 'The starting weapons are not known as data the app can use',
  'no-printed-wargear': 'No printed weapon-swap text',
  'statline-single-source':
    'Only one source gives this set of characteristics, so it cannot be checked',
  'no-statline': 'No characteristics for a model',
  stat: 'A characteristic (movement, toughness, save and so on)',
  'invulnerable-save': 'The invulnerable save (a second, special kind of save)',
  'weapon-single-source': 'Only one source has a weapon under this name, so it cannot be checked',
  'weapon-missing': 'A source lacks a weapon the others have',
  'weapon-value': 'A number on a weapon',
  'weapon-ability': 'A special rule tag on a weapon',
  keyword: 'A keyword (a label rules use to pick units)',
  'no-keywords': 'No keywords anywhere',
  'no-factionKeywords': 'No faction keywords anywhere',
  'model-missing': 'A source does not list a model type the others do',
  'model-extra': 'A source lists a model type the others do not',
  'model-count': 'How many of a model the unit may have',
  'statline-missing': 'A source has no separate characteristics line for a model',
  'ability-presence': 'An ability one text source has and the other lacks',
  'ability-wording': 'The two text sources word a rule differently',
  'ability-value': 'The number on an ability',
  'ability-text': 'An ability with no rules text',
  'wargear-option': 'A weapon swap that is in the data but not in the printed text, or the reverse',
  'wargear-limit': 'How many times a swap may be made',
  'wargear-default': 'What a model starts with',
  'printed-option-not-compared': 'A printed swap sentence too unusual to check by program',
  'printed-loadout-not-compared': 'The starting equipment text could not be checked by program',
  'printed-limit-not-compared':
    'A printed swap has a limit in words that was not compared; check it by hand',
  'app-shape': 'A wargear rule the app cannot yet express',
  'squad-composition': 'Which models a printed squad size means',
  'squad-outside-composition': 'A printed squad size outside the allowed model numbers',
  points: 'A price that could not be read',
  'no-points': 'A unit with no price',
  'copy-range': 'A price heading that could not be read',
  'two-prices': 'Two prices for the same squad',
  'paid-item-unknown': 'A paid item that cannot be found in the unit data',
  'paid-defaults': 'How many copies of a paid item the unit starts with',
  'link-target': 'A unit named in a Leader or Support list that cannot be found',
  'link-other-faction': 'A Leader or Support target that belongs to another faction',
  'name-differs': 'The sources spell the unit name differently from the official site',
  'statline-without-model': 'A characteristics line no model uses',
  'statline-rows-differ': 'One source gives differing characteristics lines of one name',
  'save-model-unknown': 'An invulnerable save printed for a model the unit does not have',
  'wargear-model-unknown': 'A swap rule for a model type that cannot be found',
  'source-problem': 'Something in a source that could not be read',
  'no-update-page': 'No official update page was read',
  'ruling-unused': 'A hand-made ruling that had no effect',
  'ruling-applied': 'A value set by a hand-made ruling',
  'wargear-name': 'Two names taken as the same item, confirmed by hand',
  'wargear-name-unused': 'A hand-confirmed item name that had no effect',
  'add-on-price': 'A price added to a squad rather than for a whole squad',
  'composition-line-not-read': 'A line about which models make up the unit that was not read',
  'min-from-official': 'A model the official site lets a squad do without',
  'listing-links-differ': 'Another official page gives a different Leader or Support list',
  'record-not-used': 'A source entry that carries two units\u2019 ids is not used for this one',
  'model-rows-shared':
    'A swap rule\u2019s model name fits several kinds of model; the first is taken',
};

const countsOf = (items: ReportItem[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const kind of sorted(items.map((i) => i.kind))) counts[kind] = (counts[kind] ?? 0) + 1;
  return counts;
};

export function gapJson({ items, files }: Factions): string {
  const data = {
    counts: Object.fromEntries(
      CATEGORIES.map(([category]) => [
        category,
        countsOf(items.filter((i) => i.category === category)),
      ])
    ),
    units: Object.fromEntries(files.map((f) => [f.faction, f.units.length])),
    items,
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}

const FIELDS: Record<string, string> = {
  movement: 'movement',
  toughness: 'toughness',
  save: 'armour save',
  wounds: 'wounds',
  leadership: 'leadership',
  objectiveControl: 'objective control',
  invulnerableSave: 'invulnerable save',
  range: 'range',
  attacks: 'number of attacks',
  skill: 'roll needed to hit',
  strength: 'strength',
  armourPenetration: 'armour penetration',
  damage: 'damage',
  min: 'fewest allowed',
  max: 'most allowed',
  text: 'rules text',
  value: 'its number',
};

const THINGS: Record<string, string> = {
  statlines: 'Characteristics of',
  weapons: 'Weapon',
  models: 'Model',
  abilities: 'Ability',
  paidWargear: 'Paid item',
};

/** An id as words. */
const words = (id: string): string => id.replace(/-/g, ' ');

/** What an item is about, without its path. */
function subject({ kind, path }: ReportItem): string {
  const source = /^sourceRefs\.(kdc|gdc|wahapedia)$/.exec(path);
  if (source)
    return `No entry for this unit in ${SOURCE_NAMES[source[1] as keyof typeof SOURCE_NAMES]}`;
  const keyword = /^(keywords|factionKeywords)\[(.+)\]$/.exec(path);
  if (keyword)
    return `${keyword[1] === 'keywords' ? 'Keyword' : 'Faction keyword'} "${keyword[2]}"`;
  const thing = /^(\w+)\[([^\]]+)\](?:\.abilities\[(.+)\]|\.(\w+))?/.exec(path);
  if (thing && Object.hasOwn(THINGS, thing[1])) {
    const [, list, id, tag, field] = thing;
    const name = `"${words(id)}"`;
    if (tag !== undefined) return `${THINGS[list]} ${name}: the "${tag}" rule tag`;
    if (field !== undefined && Object.hasOwn(FIELDS, field))
      return `${THINGS[list]} ${name}: ${FIELDS[field]}`;
    return `${KINDS[kind] ?? kind}: ${name}`;
  }
  return KINDS[kind] ?? kind;
}

const isWargear = (item: ReportItem): boolean =>
  item.category === 'disagreement' && /^wargear-(option|limit|default)$/.test(item.kind);

const SAME_WEAPON = 'Whether all models must take the same weapon';

/** A swap limit with no detail is the one about all models taking the same weapon. */
const isSameWeapon = (item: ReportItem): boolean =>
  item.kind === 'wargear-limit' && item.detail === undefined;

const said = (value: string): string => {
  if (value === NO_ROW) return 'does not have it';
  // A model that starts with no weapon or wargear.
  return value === '' ? 'nothing' : value;
};

/** A weapon-swap item led by the swap or model it is about, and the rest of its detail. */
function wargearSubject(item: ReportItem): [string, string?] {
  const { kind, values = {}, detail } = item;
  if (kind === 'wargear-default') return [`What a model starts with: ${detail}`];
  if (kind === 'wargear-option') {
    const swap = SOURCES.map((s) => values[s]).find((v) => v !== undefined && v !== NO_ROW);
    return [`A swap only some sources have: ${swap}`, detail];
  }
  if (isSameWeapon(item)) return [SAME_WEAPON];
  // "<swap>; printed: ..."; item names hold no semicolon.
  const [swap, ...rest] = (detail ?? '').split('; ');
  return [`How many times a swap may be made: ${swap}`, rest.join('; ') || undefined];
}

/** Which of a source's characteristics lines is this model's, and what the unit file holds. */
function statlineParts({ values = {} }: ReportItem): string[] {
  const sources = SOURCES.filter((s) => values[s] !== undefined);
  const said = sources.map((s) => {
    const line = values[s] === NO_ROW ? 'has no line for it' : `its line is named "${values[s]}"`;
    return `${SOURCE_NAMES[s]}: ${line}`;
  });
  // A statline only one source has is written with every characteristic empty.
  const voted = sources.filter((s) => values[s] !== NO_ROW).length >= 2;
  return [
    said.join('; '),
    `in the unit file: ${voted ? 'voted from the sources that have one' : 'left empty'}`,
  ];
}

/** What each source says, and for an ability's wording, whose the unit file holds. */
function valueParts(item: ReportItem, wargear: boolean): string[] {
  const { kind, values, detail } = item;
  if (!values) return [];
  if (kind === 'statline-missing') return statlineParts(item);
  // For weapon swaps all three are named, so that a silent source shows.
  const sources = wargear ? SOURCES : SOURCES.filter((s) => values[s] !== undefined);
  const parts = [
    sources.map((s) => `${SOURCE_NAMES[s]}: ${said(values[s] ?? 'says nothing')}`).join('; '),
  ];
  if (kind === 'ability-wording') {
    const whose = detail === RULED ? "the ruling's" : `${SOURCE_NAMES.gdc}' wording`;
    parts.push(`in the unit file: ${whose}`);
  }
  return parts;
}

/** Kinds whose unsettled entries the unit file names in an `unresolved` list, not as `null`. */
const LISTED = new Set(['keyword', 'weapon-ability']);

/** What the unit file holds for something the vote could not settle. */
const unsettled = (kind: string): string =>
  LISTED.has(kind) ? 'listed as unsettled' : 'left empty';

function line(item: ReportItem): string {
  const wargear = isWargear(item);
  const [about, detail] = wargear ? wargearSubject(item) : [subject(item), item.detail];
  // Items of no unit share a heading, so each says whose it is.
  const led = !item.unit && item.faction ? `${item.faction}: ${about}` : about;
  const parts = [led, ...valueParts(item, wargear)];
  if (item.odd?.length) parts.push(`outvoted: ${item.odd.map((s) => SOURCE_NAMES[s]).join(', ')}`);
  // An ability's wording line says whose text the file holds in its own words, above.
  const worded = item.kind === 'ability-wording';
  if (item.category === 'disagreement' && item.result !== undefined && !worded) {
    if (wargear) parts.push(`in the unit file now (40kdc): ${said(String(item.result))}`);
    else parts.push(item.result === null ? unsettled(item.kind) : `used: ${String(item.result)}`);
  }
  // The missing entry's own line already says it all.
  // So does "the ruling's" on an ability's wording.
  const told = item.kind === 'ability-wording' && detail === RULED;
  if (detail && !told && item.kind !== 'no-record') parts.push(detail);
  if (item.path) parts.push(`\`${item.path}\``);
  return `- ${parts.join(' | ').replace(/\s*[\r\n]+\s*/g, ' ')}`;
}

/** 40kdc alone listing the unit's own name as a keyword, and so outvoted. */
function isOwnName({ kind, path, values, result, unitName }: ReportItem): boolean {
  const keyword = /^(?:keywords|factionKeywords)\[(.+)\]$/.exec(path);
  if (kind !== 'keyword' || !keyword || result !== 'absent' || values?.kdc !== 'present')
    return false;
  const others = [values.gdc, values.wahapedia].filter((v) => v !== undefined);
  return others.every((v) => v === 'absent') && looseKey(keyword[1]) === looseKey(unitName);
}

/** `others` are the section's items listed one by one, each under its unit's heading. */
function ownNames(items: ReportItem[], others: ReportItem[]): string[] {
  if (!items.length) return [];
  const unitKey = (i: ReportItem): string => JSON.stringify([i.faction, i.unit]);
  const headed = new Set(others.map(unitKey));
  // Once for each unit, also for one with the name as both kinds of keyword.
  const quoted = Array.from(new Map(items.map((i) => [unitKey(i), i])).values())
    .filter((i) => i.updatePage?.named && !headed.has(unitKey(i)))
    .flatMap((i) => [
      '',
      ...i.updatePage!.lines.map((l) => `> Official update page, ${i.unitName}: ${l}`),
    ]);
  const units = sorted(new Set(items.map((i) => i.faction))).map((faction) => {
    const names = new Set(items.filter((i) => i.faction === faction).map((i) => i.unitName));
    return `- ${faction}: ${Array.from(names).join(', ')}`;
  });
  return [
    '',
    `### The unit's own name as a keyword: ${items.length}`,
    '',
    "Only 40kdc lists the unit's name as one of its keywords; the other sources that have the",
    'unit do not. It is left out of the unit files. (`keywords[<unit name>]`, or the same',
    'under `factionKeywords`)',
    '',
    ...units,
    ...quoted,
  ];
}

/** The summary table's rows. A swap limit splits in two: the limit itself, and the same-weapon rule. */
function tableRows(items: ReportItem[]): [string, number, string][] {
  const rows: [string, number, string][] = [];
  for (const [kind, count] of Object.entries(countsOf(items))) {
    if (kind !== 'wargear-limit') {
      rows.push([KINDS[kind] ?? kind, count, kind]);
      continue;
    }
    const same = items.filter(isSameWeapon).length;
    if (count - same > 0) rows.push([KINDS[kind], count - same, kind]);
    if (same > 0) rows.push([SAME_WEAPON, same, kind]);
  }
  return rows;
}

export function gapMarkdown({ items, files }: Factions): string {
  const out = [
    '# 11th edition: gaps and disagreements',
    '',
    'Generated by `npm run parse:11e`; do not edit. The complete list is `gaps-and-conflicts.json`.',
    '',
    'The sources:',
    '',
    "- **The official site** (Games Workshop's): decides which units exist, their names, points,",
    '  squad sizes, paid items and Leader lists.',
    '- **40kdc:** a community data set with stats, weapons and weapon swaps as structured data.',
    '- **game-datacards:** community datasheet files that quote the printed rules text.',
    "- **Wahapedia:** a community site's data tables, which also quote the printed rules text.",
    '',
    'Where the official site does not decide, a value is used when at least two of the last three',
    'give it. **Weapon swaps and starting equipment are the exception:** for now the unit files',
    "hold 40kdc's version, whatever the other two say, next to the printed sentences word for word.",
    '',
    `Units written: ${files.map((f) => `${f.name} ${f.units.length}`).join(', ')}.`,
  ];
  for (const [category, title, meaning] of CATEGORIES) {
    const mine = items.filter((i) => i.category === category);
    out.push('', `## ${title}: ${mine.length}`, '', meaning, '');
    out.push('| What it is | Count | Kind |', '|---|---|---|');
    for (const [label, count, kind] of tableRows(mine))
      out.push(`| ${label} | ${count} | \`${kind}\` |`);
  }
  for (const [category, title] of CATEGORIES) {
    out.push('', `## Every item: ${title.toLowerCase()}`);
    const mine = items.filter((i) => i.category === category);
    const single = mine.filter((i) => !isOwnName(i));
    out.push(...ownNames(mine.filter(isOwnName), single));
    let heading = '';
    for (const item of single) {
      const unit = item.unit ? `${item.faction}: ${item.unitName}` : 'Not about one unit';
      if (unit !== heading) {
        heading = unit;
        out.push('', `### ${unit}`, '');
        if (item.updatePage?.named)
          out.push(...item.updatePage.lines.map((l) => `> Official update page: ${l}`), '');
        else if (item.updatePage) out.push('Not named on the official update page.', '');
      }
      out.push(line(item));
    }
  }
  return `${out.join('\n')}\n`;
}
