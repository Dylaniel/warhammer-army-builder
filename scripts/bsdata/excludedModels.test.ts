import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

import type { Unit } from '../../src/types/army';
import { HAS_REAL_DATA, REAL_DATA_DIR } from '../../src/utils/testRealData';
import type { XmlNode } from './common';
import { unusedExcludedModels, withoutExcludedModels } from './excludedModels';

/* Invented ids. */

const model = (id: string, type = 'model'): XmlNode => ({ '@_id': id, '@_type': type });

const sheet = (): XmlNode => ({
  '@_id': 'sheet',
  selectionEntries: { selectionEntry: [model('knight'), model('pilot')] },
  selectionEntryGroups: {
    selectionEntryGroup: {
      '@_id': 'crew',
      selectionEntries: { selectionEntry: model('pilot') },
    },
  },
});

describe('withoutExcludedModels', () => {
  it('leaves out a listed model at any depth and records its id', () => {
    const used = new Set<string>();
    expect(withoutExcludedModels(sheet(), used, ['pilot'])).toEqual({
      '@_id': 'sheet',
      selectionEntries: { selectionEntry: [model('knight')] },
      selectionEntryGroups: { selectionEntryGroup: [{ '@_id': 'crew', selectionEntries: { selectionEntry: [] } }] },
    });
    expect(Array.from(used)).toEqual(['pilot']);
  });

  it('does not change the source, which the abilities are still read from', () => {
    const source = sheet();
    withoutExcludedModels(source, new Set<string>(), ['pilot']);
    expect(source).toEqual(sheet());
  });

  it('returns the same node when nothing in it is listed', () => {
    const source = sheet();
    const used = new Set<string>();
    expect(withoutExcludedModels(source, used, ['nobody'])).toBe(source);
    expect(used.size).toBe(0);
  });

  it('keeps an entry with a listed id that is not a model', () => {
    const source: XmlNode = { selectionEntries: { selectionEntry: model('pilot', 'upgrade') } };
    const used = new Set<string>();
    expect(withoutExcludedModels(source, used, ['pilot'])).toBe(source);
    expect(used.size).toBe(0);
  });
});

describe('unusedExcludedModels', () => {
  it('lists the ids no datasheet held, which fails the run', () => {
    expect(unusedExcludedModels(new Set(['a']), ['a', 'b'])).toEqual(['b']);
    expect(unusedExcludedModels(new Set(['a']), ['a'])).toEqual([]);
  });
});

describe.runIf(HAS_REAL_DATA)('Canis Rex in src/data/factions-v3', () => {
  it('is one model, without the gear of the pilot and with the unit abilities kept', () => {
    const units = JSON.parse(fs.readFileSync(path.join(REAL_DATA_DIR, 'imperial-knights.json'), 'utf8')) as Unit[];
    const unit = units.find((u) => u.name === 'Canis Rex') as Unit;
    expect(Object.keys(unit.modelGroups ?? {})).toEqual(['canis-rex']);
    expect((unit.pointTiers ?? []).map((tier) => tier.composition)).toEqual([{ 'canis-rex': 1 }]);
    const weapons = unit.weapons.map((weapon) => weapon.name);
    expect(weapons.filter((name) => name === 'Close combat weapon' || name === "Hekhtur's pistol")).toEqual([]);
    expect(unit.abilities.map((ability) => (typeof ability === 'string' ? ability : ability.name))).toContain('Using Sir Hekhtur');
  });
});
