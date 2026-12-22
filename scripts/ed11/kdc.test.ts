import { describe, expect, it } from 'vitest';
import { isCombatPatrol, readKdc } from './kdc';
import type { KdcFolder } from './kdc';

const folder: KdcFolder = {
  folder: 'testers',
  units: [
    {
      id: 'lamp',
      name: 'Lamp Wardens',
      external_refs: [
        { namespace: 'mfm', id: 'official-1' },
        { namespace: 'game-datacards', id: 'other' },
      ],
      points: [{ models: 3, cost: 40, unit_count_min: 1, unit_count_max: null }],
      model_count: { min: 3, max: 6 },
      keywords: ['Infantry'],
      weapon_ids: ['wick'],
      ability_ids: ['shine', 'missing-ability'],
    },
    { id: 'boxed', name: 'Boxed Wardens', game_modes: ['combat-patrol'] },
  ],
  compositions: [
    {
      unit_id: 'lamp',
      models: [{ name: 'Warden', default_weapon_ids: ['wick'] }],
      loadout: { stock: [{ items: [{ id: 'lantern', count: 1 }] }] },
      added_models: [{ name: 'Spark', default_weapon_ids: ['ember', 'ghost-ember'] }],
    },
    { unit_id: 'lamp', game_modes: ['combat-patrol'] },
  ],
  wargearOptions: [
    { unit_id: 'lamp', replaces: ['wick'], replacement_choice: [['torch', 'ghost-item']] },
  ],
  wargear: [{ id: 'lantern', name: 'Lantern' }],
  weapons: [{ id: 'wick' }, { id: 'torch' }, { id: 'ember' }, { id: 'unused' }],
  leaderAttachments: [{ leader_id: 'lamp', eligible_bodyguard_ids: ['x'] }, { leader_id: 'other' }],
};

describe('readKdc', () => {
  const data = readKdc(
    [folder],
    [{ folder: 'testers', abilities: [{ ability_id: 'shine', name: 'Shine' }] }]
  );

  it('leaves out Combat Patrol records', () => {
    expect(data.combatPatrol).toEqual(['testers/boxed']);
    expect(data.units.map((u) => u.id)).toEqual(['lamp']);
    expect(isCombatPatrol({ game_modes: ['standard', 'combat-patrol'] })).toBe(false);
    expect(isCombatPatrol({})).toBe(false);
  });

  it('joins a unit to its items, abilities and attachments, listing what no file defines', () => {
    const [unit] = data.units;
    expect(unit.officialIds).toEqual(['official-1']);
    expect(unit.points).toEqual([{ models: 3, cost: 40, unitCountMin: 1, unitCountMax: null }]);
    expect(unit.compositions).toHaveLength(1);
    expect(unit.weapons.map((w) => w.id)).toEqual(['wick', 'ember', 'torch']);
    expect(unit.wargear.map((w) => w.id)).toEqual(['lantern']);
    expect(unit.abilities.map((a) => a.name)).toEqual(['Shine']);
    expect(unit.leaderAttachments).toHaveLength(1);
    expect(unit.unresolved).toEqual(['ghost-ember', 'ghost-item', 'missing-ability']);
  });

  it('reads the items of models added during a game', () => {
    const [unit] = data.units;
    expect(unit.weapons.map((w) => w.id)).toContain('ember');
    expect(unit.unresolved).toContain('ghost-ember');
  });

  it('reports a cost or model count that is missing or not a number', () => {
    const units = [
      {
        id: 'dim',
        name: 'Dim Wardens',
        points: [{ models: 'few' }],
        model_count: { min: '', max: 3 },
      },
    ];
    const { problems } = readKdc([{ ...folder, units }], []);
    expect(problems.map((p) => p.message)).toEqual([
      'dim Dim Wardens: points row 1 cost is missing or not a number',
      'dim Dim Wardens: points row 1 model count is missing or not a number',
      'dim Dim Wardens: minimum model count is missing or not a number',
    ]);
    expect(data.problems).toEqual([]);
  });

  it('names the file for a record with no id', () => {
    expect(() => readKdc([{ ...folder, units: [{ name: 'x' }] }], [])).toThrow(
      '40kdc-data/data/core/testers/units.json: a record has no "id"'
    );
  });
});
