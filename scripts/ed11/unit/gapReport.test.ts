import { describe, expect, it } from 'vitest';
import type { Factions, ReportItem } from './faction';
import { KINDS, gapJson, gapMarkdown } from './gapReport';

const item = (change: Partial<ReportItem>): ReportItem => ({
  faction: 'lampers',
  unit: 'keeper-watch',
  unitName: 'Keeper Watch',
  category: 'gap',
  kind: 'stat',
  path: 'statlines[keeper].save',
  ...change,
});

const factions: Factions = {
  files: [{ formatVersion: 1, faction: 'lampers', name: 'Lampers', units: [] }],
  items: [
    item({ kind: 'stat' }),
    item({ kind: 'points', path: 'points' }),
    item({ kind: 'stat', path: 'statlines[warden].save' }),
    item({
      category: 'disagreement',
      kind: 'weapon-value',
      path: 'weapons[staff].damage',
      values: { kdc: '1', gdc: '2', wahapedia: '2' },
      odd: ['kdc'],
      result: '2',
      updatePage: { named: true, lines: ['Keeper Watch / Change.'] },
    }),
    item({
      category: 'disagreement',
      unit: 'lamp-bearer',
      unitName: 'Lamp Bearer',
      path: 'models[bearer].max',
      values: { gdc: 'a | "b"\r\n  <c>', wahapedia: 'd' },
      result: null,
      updatePage: { named: false, lines: [] },
    }),
    item({
      category: 'note',
      unit: '',
      unitName: '',
      kind: 'invented-kind',
      path: '',
      detail: 'first\nsecond',
    }),
  ],
};

describe('gapMarkdown items of no unit', () => {
  const none = { unit: '', unitName: '', category: 'note' as const, path: '' };

  it('stand under one heading of their own, led by the faction they have', () => {
    const md = gapMarkdown({
      ...factions,
      items: [
        item({ ...none, faction: '', kind: 'ruling-unused', detail: 'nothing used it' }),
        item({ ...none, kind: 'no-update-page', detail: 'no official update page was read' }),
        item({ kind: 'points', path: 'points', category: 'note' }),
      ],
    });
    const lines = md.split('\n');
    expect(lines.filter((l) => l.startsWith('- ') && l.includes('nothing used it'))).toEqual([
      `- ${KINDS['ruling-unused']} | nothing used it`,
    ]);
    expect(lines).toContain(
      `- lampers: ${KINDS['no-update-page']} | no official update page was read`
    );
    expect(lines).toContain('### Not about one unit');
    // An item of a unit stands under its unit, with no faction before it.
    expect(lines).toContain(`- ${KINDS.points} | \`points\``);
  });
});

describe('gapJson', () => {
  it('counts exactly the items, by category and kind in a stable order', () => {
    const data = JSON.parse(gapJson(factions));
    expect(data.counts).toEqual({
      gap: { points: 1, stat: 2 },
      disagreement: { stat: 1, 'weapon-value': 1 },
      note: { 'invented-kind': 1 },
    });
    expect(Object.keys(data.counts.gap)).toEqual(['points', 'stat']);
    expect(data.units).toEqual({ lampers: 0 });
    expect(data.items).toEqual(factions.items);
  });

  it('gives the same text every run, ending in one newline', () => {
    expect(gapJson(factions)).toBe(gapJson(factions));
    expect(gapJson(factions).endsWith('}\n')).toBe(true);
  });
});

describe('gapMarkdown', () => {
  const text = gapMarkdown(factions);
  // The list of sources at the top is bulleted too.
  const listed = text
    .slice(text.indexOf('## Every item'))
    .split('\n')
    .filter((l) => l.startsWith('- '));

  it('prints every item once, under counts that match', () => {
    expect(listed).toHaveLength(factions.items.length);
    expect(text).toContain('## Gaps: 3');
    expect(text).toContain('## Disagreements: 2');
    expect(text).toContain('## Notes: 1');
    expect(text).toContain(
      '| A characteristic (movement, toughness, save and so on) | 2 | `stat` |'
    );
    expect(text).toContain('| invented-kind | 1 | `invented-kind` |');
  });

  it('keeps the given item order and names each unit and update page', () => {
    expect(listed.slice(0, 3).map((l) => l.split('`').at(-2))).toEqual([
      'statlines[keeper].save',
      'points',
      'statlines[warden].save',
    ]);
    expect(text).toContain('### lampers: Keeper Watch');
    expect(text).toContain('> Official update page: Keeper Watch / Change.');
    expect(text).toContain('Not named on the official update page.');
    expect(text).toContain('### Not about one unit');
  });

  it('says what each source gave and what was used', () => {
    expect(text).toContain(
      '- Weapon "staff": damage | 40kdc: 1; game-datacards: 2; Wahapedia: 2 | outvoted: 40kdc | used: 2 | `weapons[staff].damage`'
    );
  });

  it('keeps quotes, pipes and brackets, and folds line breaks into one line', () => {
    expect(text).toContain(
      '- Model "bearer": most allowed | game-datacards: a | "b" <c>; Wahapedia: d | left empty | `models[bearer].max`'
    );
    expect(text).toContain('- lampers: invented-kind | first second');
  });
});

const keyword = (unitName: string, key: string, values: ReportItem['values']): ReportItem =>
  item({
    category: 'disagreement',
    kind: 'keyword',
    unit: unitName,
    unitName,
    path: `keywords[${key}]`,
    values,
    result: values?.gdc === 'present' ? 'present' : values?.wahapedia ? 'absent' : null,
  });

describe("the unit's own name as a keyword", () => {
  const own = { kdc: 'present', gdc: 'absent', wahapedia: 'absent' };
  const mixed: Factions = {
    files: [],
    items: [
      keyword('Keeper Watch', 'keeper watch', own),
      keyword("Lamp's Bearers", 'lamps bearer', own),
      keyword('Keeper Watch', 'lantern', own),
      keyword('Bell Ringer', 'bell ringer', { ...own, gdc: 'present' }),
      keyword('Moth Catcher', 'moth catcher', { kdc: 'present', gdc: 'absent' }),
    ],
  };
  const text = gapMarkdown(mixed);

  it('is one entry in the readable report, with a count and the units', () => {
    expect(text).toContain("### The unit's own name as a keyword: 2");
    expect(text).toContain("- lampers: Keeper Watch, Lamp's Bearers");
  });

  it('leaves other keyword differences listed one by one', () => {
    expect(text).toContain('- Keyword "lantern" |');
    expect(text).toContain('- Keyword "bell ringer" |');
    expect(text).toContain('- Keyword "moth catcher" |');
    expect(text).not.toContain('- Keyword "keeper watch"');
  });

  it('stays one item each in the complete report', () => {
    expect(JSON.parse(gapJson(mixed)).items).toEqual(JSON.parse(JSON.stringify(mixed.items)));
    expect(JSON.parse(gapJson(mixed)).counts.disagreement.keyword).toBe(5);
  });
});

describe('a weapon-swap item in the readable report', () => {
  const swap = (change: Partial<ReportItem>): string =>
    gapMarkdown({
      files: [],
      items: [item({ category: 'disagreement', path: 'wargear.structured', ...change })],
    });

  it('leads with the swap and shows a silent source and what the unit file holds', () => {
    const text = swap({
      kind: 'wargear-limit',
      values: { kdc: 'no limit', gdc: 'at most 1' },
      result: 'no limit',
      detail: 'add Flag; printed: "1 model can be equipped with 1 Flag."',
    });
    expect(text).toContain(
      '- How many times a swap may be made: add Flag | 40kdc: no limit; game-datacards: at most 1; Wahapedia: says nothing | in the unit file now (40kdc): no limit | printed: "1 model can be equipped with 1 Flag." | `wargear.structured`'
    );
  });

  it('says "nothing" for a model that starts with no item', () => {
    const text = swap({
      kind: 'wargear-default',
      path: 'wargear.structured.defaults',
      values: { kdc: '1 Rake', gdc: '' },
      result: '1 Rake',
      detail: 'Keeper',
    });
    expect(text).toContain('40kdc: 1 Rake; game-datacards: nothing;');
  });

  it('says in words that a source does not have a swap', () => {
    const text = swap({
      kind: 'wargear-option',
      values: { kdc: '(no row)', gdc: 'add Flag', wahapedia: 'add Flag' },
      odd: ['kdc'],
      result: '(no row)',
    });
    expect(text).toContain(
      '- A swap only some sources have: add Flag | 40kdc: does not have it; game-datacards: add Flag; Wahapedia: add Flag | outvoted: 40kdc | in the unit file now (40kdc): does not have it'
    );
  });
});

describe("the grouped own-name entry's update page lines", () => {
  const own = (unitName: string, named: boolean): ReportItem => ({
    ...keyword(unitName, unitName.toLowerCase(), {
      kdc: 'present',
      gdc: 'absent',
      wahapedia: 'absent',
    }),
    updatePage: { named, lines: named ? [`${unitName} / Change.`] : [] },
  });
  const other = item({
    category: 'disagreement',
    unit: 'Lamp Bearer',
    unitName: 'Lamp Bearer',
    updatePage: { named: true, lines: ['Lamp Bearer / Change.'] },
  });
  const text = gapMarkdown({
    files: [],
    items: [own('Keeper Watch', true), own('Lamp Bearer', true), own('Old Warden', false), other],
  });

  it('quotes a named unit that has no heading of its own', () => {
    expect(text).toContain('> Official update page, Keeper Watch: Keeper Watch / Change.');
    expect(text).not.toContain('Official update page, Old Warden');
  });

  it('leaves a unit with another item to its own heading', () => {
    expect(text).not.toContain('Official update page, Lamp Bearer');
    expect(text.split('Lamp Bearer / Change.')).toHaveLength(2);
  });
});

const only = (change: Partial<ReportItem>): string =>
  gapMarkdown({ files: [], items: [item(change)] });

describe('a unit 40kdc lacks, with no swap printed', () => {
  it('has its own row label, apart from printed swaps kept as text', () => {
    const text = only({
      kind: 'no-structured-loadout',
      path: 'wargear.structured',
      detail: 'nothing printed',
    });
    expect(text).toContain(
      '| The starting weapons are not known as data the app can use | 1 | `no-structured-loadout` |'
    );
    expect(text).toContain(
      '- The starting weapons are not known as data the app can use | nothing printed | `wargear.structured`'
    );
    expect(text).not.toContain('weapon-swap rules');
  });
});

describe('a missing characteristics line', () => {
  const missing = (values: ReportItem['values']): string =>
    only({
      category: 'disagreement',
      kind: 'statline-missing',
      path: 'statlines[chief-keeper]',
      values,
    });

  it('names each line and says the file holds the vote of the sources with one', () => {
    expect(missing({ kdc: 'Keeper', wahapedia: 'Chief Keeper', gdc: '(no row)' })).toContain(
      '- A source has no separate characteristics line for a model: "chief keeper" | 40kdc: its line is named "Keeper"; game-datacards: has no line for it; Wahapedia: its line is named "Chief Keeper" | in the unit file: voted from the sources that have one | `statlines[chief-keeper]`'
    );
  });

  it('says it is left empty when only one source has a line', () => {
    expect(missing({ kdc: 'Chief Keeper', gdc: '(no row)' })).toContain(
      '40kdc: its line is named "Chief Keeper"; game-datacards: has no line for it | in the unit file: left empty |'
    );
  });
});

describe("an ability's wording difference", () => {
  const wording = (detail?: string): string =>
    only({
      category: 'disagreement',
      kind: 'ability-wording',
      path: 'abilities[glow].text',
      values: { gdc: 'glows', wahapedia: 'shines' },
      detail,
    });

  it('says the unit file holds the game-datacards wording', () => {
    expect(wording()).toContain(
      "game-datacards: glows; Wahapedia: shines | in the unit file: game-datacards' wording | `abilities[glow].text`"
    );
  });

  it("says it holds the ruling's when one settled it", () => {
    expect(wording('settled by a ruling')).toContain(
      "Wahapedia: shines | in the unit file: the ruling's | `abilities[glow].text`"
    );
  });
});

describe('something the vote could not settle', () => {
  const unsettled = (kind: string, path: string): string =>
    only({
      category: 'disagreement',
      kind,
      path,
      values: { gdc: 'present', wahapedia: 'absent' },
      result: null,
    });

  it.each([
    ['keyword', 'keywords[lantern]'],
    ['keyword', 'factionKeywords[lampers]'],
    ['weapon-ability', 'weapons[staff].abilities[glow]'],
  ])('is listed as unsettled for a %s at %s, not left empty', (kind, path) => {
    const text = unsettled(kind, path);
    expect(text).toContain(`| listed as unsettled | \`${path}\``);
    expect(text).not.toContain('left empty |');
  });

  it('is left empty where the unit file holds null', () => {
    expect(unsettled('weapon-value', 'weapons[staff].damage')).toContain('| left empty |');
  });

  it('is not said to be left null by the opening of the gaps', () => {
    expect(only({})).toContain(
      'Something the sources do not settle or do not cover. The unit file leaves it empty or ' +
        'marks it as unsettled rather than guessing.'
    );
  });
});

describe('the summary table', () => {
  it('splits swap limits into the limit and the same-weapon rule, each with its count', () => {
    const limit = (detail?: string): ReportItem =>
      item({ category: 'disagreement', kind: 'wargear-limit', path: 'wargear.structured', detail });
    const text = gapMarkdown({
      files: [],
      items: [
        limit('add Flag; printed: "1 model can be equipped with 1 Flag."'),
        limit(),
        limit(),
        item({ category: 'disagreement', kind: 'wargear-option', path: 'wargear.structured' }),
      ],
    });
    expect(text).toContain(
      [
        '| What it is | Count | Kind |',
        '|---|---|---|',
        '| How many times a swap may be made | 1 | `wargear-limit` |',
        '| Whether all models must take the same weapon | 2 | `wargear-limit` |',
        '| A weapon swap that is in the data but not in the printed text, or the reverse | 1 | `wargear-option` |',
      ].join('\n')
    );
  });
});

describe('labels the format states', () => {
  it('words the row for wargear that is only printed', () => {
    const text = only({ kind: 'no-structured-wargear', path: 'wargear.structured' });
    expect(text).toContain(
      '| What may be changed or added exists only as printed sentences, not as data the app can use | 1 | `no-structured-wargear` |'
    );
  });

  it('does not repeat a ruled ability text after "the ruling\'s"', () => {
    const text = only({
      category: 'disagreement',
      kind: 'ability-wording',
      path: 'abilities[glow].text',
      values: { gdc: 'glows', wahapedia: 'shines' },
      result: 'Ruled words.',
      detail: 'settled by a ruling',
    });
    expect(text).toContain("in the unit file: the ruling's | `abilities[glow].text`");
    expect(text).not.toContain('used:');
  });

  it('groups the own name as a faction keyword too, naming and quoting a unit once', () => {
    const values = { kdc: 'present', gdc: 'absent', wahapedia: 'absent' };
    const updatePage = { named: true, lines: ['Change.'] };
    const own = keyword('Keeper Watch', 'keeper watch', values);
    const text = gapMarkdown({
      files: [],
      items: [
        { ...own, updatePage },
        { ...own, updatePage, path: 'factionKeywords[keeper watch]' },
      ],
    });
    expect(text).toContain("### The unit's own name as a keyword: 2");
    expect(text).toContain('- lampers: Keeper Watch\n');
    expect(text.split('> Official update page, Keeper Watch: Change.')).toHaveLength(2);
    expect(text).not.toContain('- Faction keyword');
  });
});

describe('row labels', () => {
  it('has a label of its own for every kind the value rules add', () => {
    const added = [
      'add-on-price',
      'composition-line-not-read',
      'min-from-official',
      'listing-links-differ',
      'record-not-used',
      'model-rows-shared',
    ];
    expect(added.filter((kind) => !KINDS[kind])).toEqual([]);
  });
});

describe('a printed limit that was not compared', () => {
  it('has its own row, saying to check it by hand', () => {
    const note = item({
      category: 'note',
      kind: 'printed-limit-not-compared',
      path: 'wargear.printed',
      detail: 'check its limit by hand',
    });
    expect(gapMarkdown({ files: [], items: [note] })).toContain(
      '| A printed swap has a limit in words that was not compared; check it by hand | 1 | ' +
        '`printed-limit-not-compared` |'
    );
  });
});
