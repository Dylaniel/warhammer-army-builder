import { describe, expect, it } from 'vitest';
import type { Factions, ReportItem } from './faction';
import { gapJson, gapMarkdown } from './gapReport';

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
  const listed = text.split('\n').filter((l) => l.startsWith('- '));

  it('prints every item once, under counts that match', () => {
    expect(listed).toHaveLength(factions.items.length);
    expect(text).toContain('## Gaps: 3');
    expect(text).toContain('## Disagreements: 2');
    expect(text).toContain('## Notes: 1');
    expect(text).toContain(
      '| `stat` | A characteristic (movement, toughness, save and so on) | 2 |'
    );
    expect(text).toContain('| `invented-kind` | invented-kind | 1 |');
  });

  it('keeps the given item order and names each unit and update page', () => {
    expect(listed.slice(0, 3).map((l) => l.split('`')[1])).toEqual([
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
      '- `weapons[staff].damage` | 40kdc: 1; game-datacards: 2; Wahapedia: 2 | outvoted: 40kdc | used: 2'
    );
  });

  it('keeps quotes, pipes and brackets, and folds line breaks into one line', () => {
    expect(text).toContain(
      '- `models[bearer].max` | game-datacards: a | "b" <c>; Wahapedia: d | left empty'
    );
    expect(text).toContain('- `invented-kind` | first second');
  });
});
