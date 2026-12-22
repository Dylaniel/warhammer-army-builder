// `reports/gaps-and-conflicts.json` (complete) and `.md` (readable). Both depend only on the
// sources and the hand-kept files.

import { sorted } from '../text';
import type { Factions, ReportItem } from './faction';
import type { Category } from './findings';

const CATEGORIES: [Category, string, string][] = [
  [
    'gap',
    'Gaps',
    'Something we do not know. The unit file leaves it empty (`null`) rather than guessing.',
  ],
  [
    'disagreement',
    'Disagreements',
    'The sources do not say the same thing. Where two of them agree, their value is used.',
  ],
  ['note', 'Notes', 'Things worth knowing that are neither of the above.'],
];

/** Plain words for each kind of item, for a reader who does not know the game. */
export const KINDS: Record<string, string> = {
  'no-record': 'A source has no entry for this unit at all',
  'no-composition': 'No source says which models make up the unit',
  'no-structured-wargear':
    'The weapon-swap rules exist only as printed sentences, not as data the app can use',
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
  'wargear-model-unknown': 'A swap rule for a model type that cannot be found',
  'source-problem': 'Something in a source that could not be read',
  'no-update-page': 'No official update page was read',
  'ruling-unused': 'A hand-made ruling that had no effect',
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

const NAMES: Record<string, string> = {
  kdc: '40kdc',
  gdc: 'game-datacards',
  wahapedia: 'Wahapedia',
};

function line(item: ReportItem): string {
  const parts = [`\`${item.path || item.kind}\``];
  if (item.values) {
    const said = Object.entries(item.values).map(([source, value]) => `${NAMES[source]}: ${value}`);
    parts.push(said.join('; '));
  }
  if (item.odd?.length) parts.push(`outvoted: ${item.odd.map((s) => NAMES[s]).join(', ')}`);
  if (item.category === 'disagreement' && item.result !== undefined)
    parts.push(item.result === null ? 'left empty' : `used: ${String(item.result)}`);
  if (item.detail) parts.push(item.detail);
  return `- ${parts.join(' | ').replace(/\s*[\r\n]+\s*/g, ' ')}`;
}

export function gapMarkdown({ items, files }: Factions): string {
  const out = [
    '# 11th edition: gaps and disagreements',
    '',
    'Generated by `npm run parse:11e`; do not edit. The complete list is `gaps-and-conflicts.json`.',
    'The official site decides names, points, squad sizes, paid items and Leader lists. Everything',
    'else is what at least two of 40kdc, game-datacards and Wahapedia agree on.',
    '',
    `Units written: ${files.map((f) => `${f.name} ${f.units.length}`).join(', ')}.`,
  ];
  for (const [category, title, meaning] of CATEGORIES) {
    const mine = items.filter((i) => i.category === category);
    out.push('', `## ${title}: ${mine.length}`, '', meaning, '');
    out.push('| Kind | What it is | Count |', '|---|---|---|');
    for (const [kind, count] of Object.entries(countsOf(mine)))
      out.push(`| \`${kind}\` | ${KINDS[kind] ?? kind} | ${count} |`);
  }
  for (const [category, title] of CATEGORIES) {
    out.push('', `## Every item: ${title.toLowerCase()}`);
    let heading = '';
    for (const item of items.filter((i) => i.category === category)) {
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
