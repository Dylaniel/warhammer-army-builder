import { describe, expect, it } from 'vitest';

import { MELEE_PROFILE, RANGED_PROFILE, newDiagnostics } from './common';
import type { SourceIndex, XmlNode } from './common';
import { collectWeapons } from './weapons';

/* Invented names and numbers. */

const index: SourceIndex = { byId: new Map(), catalogues: new Map(), ptsTypeId: '' };

const profile = (name: string, typeName: string, attacks: number): XmlNode => ({
  '@_name': name,
  '@_typeName': typeName,
  characteristics: { characteristic: { '@_name': 'A', '#text': String(attacks) } },
});
const ranged = (name: string, attacks = 1): XmlNode => profile(name, RANGED_PROFILE, attacks);
const melee = (name: string, attacks = 1): XmlNode => profile(name, MELEE_PROFILE, attacks);

const entry = (...profiles: XmlNode[]): XmlNode => ({ profiles: { profile: profiles } });

/** The weapons of a datasheet with these entries, as [id, name, attacks, kind]. */
const read = (...entries: XmlNode[]) => {
  const sheet: XmlNode = { selectionEntries: { selectionEntry: entries } };
  return collectWeapons(index, sheet, newDiagnostics()).map((w) => [
    w.id,
    w.name,
    w.attacks,
    w.type === 'Melee' ? 'melee' : 'ranged',
  ]);
};

describe('collectWeapons', () => {
  it('keeps a ranged and a melee profile under one name on one entry', () => {
    expect(read(entry(melee('Glimmer Pole', 7), ranged('Glimmer Pole', 3)))).toEqual([
      ['glimmer-pole', 'Glimmer Pole', 3, 'ranged'],
      ['glimmer-pole-melee', 'Glimmer Pole', 7, 'melee'],
    ]);
  });

  it('keeps them when they are on two different entries', () => {
    expect(read(entry(ranged('Glimmer Pole', 3)), entry(melee('Glimmer Pole', 7)))).toEqual([
      ['glimmer-pole', 'Glimmer Pole', 3, 'ranged'],
      ['glimmer-pole-melee', 'Glimmer Pole', 7, 'melee'],
    ]);
  });

  it('gives a melee profile met first the plain id and suffixes the ranged one', () => {
    expect(read(entry(melee('Glimmer Pole', 7)), entry(ranged('Glimmer Pole', 3)))).toEqual([
      ['glimmer-pole', 'Glimmer Pole', 7, 'melee'],
      ['glimmer-pole-ranged', 'Glimmer Pole', 3, 'ranged'],
    ]);
  });

  it('pairs names that differ only in case, each keeping its own spelling', () => {
    expect(read(entry(ranged('Glimmer pole'), melee('Glimmer Pole')))).toEqual([
      ['glimmer-pole', 'Glimmer pole', 1, 'ranged'],
      ['glimmer-pole-melee', 'Glimmer Pole', 1, 'melee'],
    ]);
  });

  it('keeps only the first of two profiles of the same kind', () => {
    expect(
      read(
        entry(ranged('Glimmer Pole', 3), melee('Glimmer Pole', 7)),
        entry(ranged('Glimmer Pole', 4), melee('Glimmer pole', 8)),
        entry(melee('Stub Fork', 2)),
        entry(melee('Stub Fork', 9))
      )
    ).toEqual([
      ['glimmer-pole', 'Glimmer Pole', 3, 'ranged'],
      ['glimmer-pole-melee', 'Glimmer Pole', 7, 'melee'],
      ['stub-fork', 'Stub Fork', 2, 'melee'],
    ]);
  });

  it('does not take an id another weapon has, even one met later', () => {
    expect(
      read(
        entry(ranged('Glimmer Pole', 3), melee('Glimmer Pole', 7)),
        entry(ranged('Glimmer Pole - melee', 5))
      )
    ).toEqual([
      ['glimmer-pole', 'Glimmer Pole', 3, 'ranged'],
      ['glimmer-pole-melee-2', 'Glimmer Pole', 7, 'melee'],
      ['glimmer-pole-melee', 'Glimmer Pole - melee', 5, 'ranged'],
    ]);
  });

  it('puts the second half directly after the first, the rest in the order met', () => {
    expect(
      read(
        entry(ranged('Glimmer Pole')),
        entry(ranged('Stub Gun')),
        entry(melee('Stub Fork')),
        entry(melee('Glimmer Pole'))
      ).map(([id]) => id)
    ).toEqual(['glimmer-pole', 'glimmer-pole-melee', 'stub-gun', 'stub-fork']);
  });
});
