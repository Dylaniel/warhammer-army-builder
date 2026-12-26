import * as fs from 'fs';
import * as path from 'path';
import { beforeAll, describe, expect, it } from 'vitest';

import type { ModelGroup, Unit } from '../../src/types/army';
import { createArmyUnit } from '../../src/utils/unitUtils';
import { getUnitTypeWarnings } from '../../src/utils/unitTypeWargear';
import { HAS_REAL_DATA, REAL_DATA_DIR } from '../../src/utils/testRealData';

/*
 * Task 8.12 on the generated data (`src/data/factions-v3/`): the defaults, carried items and
 * warnings that changes A (a default from the group name), C (a cancelled or in-group min 1 is not
 * carried gear) and D (an option that repeats a carried item is its default) produce, and task
 * 16.10 (`startingLoadouts.ts`: starts confirmed against the printed datasheets). The parser
 * itself is not run here; `wargear.test.ts` covers the rules on small fixtures.
 */

const factions = new Map<string, Unit[]>();
const ensureFactionsLoaded = (): void => {
  if (factions.size > 0 || !HAS_REAL_DATA) return;
  fs.readdirSync(REAL_DATA_DIR)
    .filter((file) => file.endsWith('.json'))
    .forEach((file) => {
      factions.set(
        file.replace(/\.json$/, ''),
        JSON.parse(fs.readFileSync(path.join(REAL_DATA_DIR, file), 'utf8')) as Unit[]
      );
    });
};

const unitOf = (faction: string, id: string): Unit => {
  const unit = (factions.get(faction) ?? []).find((u) => u.id === id);
  if (unit === undefined) throw new Error('no unit ' + faction + '/' + id);
  return unit;
};
const groupOf = (unit: Unit, modelGroupId: string): ModelGroup => {
  const group = (unit.modelGroups ?? {})[modelGroupId];
  if (group === undefined) throw new Error('no model group ' + unit.id + '/' + modelGroupId);
  return group;
};
const slug = (value: string): string =>
  value.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Equipped items no choice group stands in for that a choice group of the same model offers by name. */
const equippedAndOffered = (): string[] => {
  const pairs: string[] = [];
  factions.forEach((units, faction) =>
    units.forEach((unit) =>
      Object.values(unit.modelGroups ?? {}).forEach((group) => {
        const replaced = new Set<string>();
        (group.wargearGroups ?? []).forEach((g) => (g.replaces ?? []).forEach((id) => replaced.add(id)));
        group.equippedWargear.forEach((id) => {
          if (replaced.has(id)) return;
          group.availableOptions.forEach((o) => {
            if (slug(o.name ?? o.description) === id) pairs.push(faction + '/' + unit.id + '/' + group.id + '/' + id);
          });
        });
      })
    )
  );
  return pairs;
};

/** A [Crucible] character whose picks `crucible.ts` builds: it asks for its required ones. */
const hasCruciblePicks = (unit: Unit): boolean =>
  Object.values(unit.modelGroups ?? {}).some((g) => (g.wargearGroups ?? []).some((w) => w.id === 'abilities'));

describe.runIf(HAS_REAL_DATA)('fresh units with warnings', () => {
  let warned: { faction: string; unit: Unit; warnings: string[] }[] = [];
  let crucibleWarnings: string[] = [];
  beforeAll(() => {
    ensureFactionsLoaded();
    warned = [];
    crucibleWarnings = [];
    factions.forEach((units, faction) =>
      units.forEach((unit) => {
        const warnings = getUnitTypeWarnings(createArmyUnit(unit));
        if (hasCruciblePicks(unit)) crucibleWarnings.push(...warnings);
        else if (warnings.length > 0) warned.push({ faction, unit, warnings });
      })
    );
  });

  it('left 6 units with 7 warnings (62/68 before task 16.10, 9 and 12 before 20.10), and 4 Daemons with an unpicked god (18.00)', () => {
    expect(warned.map((w) => w.faction + '/' + w.unit.id).sort()).toEqual([
      // The printed start is not one of the options, or there is no printed datasheet.
      'blood-angels/death-company-dreadnought',
      'space-marines/devastator-squad',
      // A default would be wrong or would change a saved army (task 16.10).
      'space-marines/command-squad-legends',
      't-au-empire/commander-in-crisis-battlesuit-legends',
      't-au-empire/commander-in-enforcer-battlesuit',
      't-au-empire/crisis-battlesuits-legends',
      // The player must pick an Allegiance: a required choice with no default (owner decision, 18.00).
      'chaos-daemons/daemon-prince-of-chaos',
      'chaos-daemons/daemon-prince-of-chaos-with-wings',
      'chaos-daemons/giant-chaos-spawn-legends',
      'chaos-daemons/spined-chaos-beast-legends',
    ].sort());
    expect(warned.reduce((total, w) => total + w.warnings.length, 0)).toBe(11);
  });

  it('asks a fresh [Crucible] character only for its required picks (20.30)', () => {
    const required =
      /^(Vector \d+: )?(Choose (a god|an ability|at least one melee weapon)|Choose: (Weapon Arm [12]|Aux Weapons))\.$/;
    expect(crucibleWarnings.filter((w) => !required.test(w))).toEqual([]);
    expect(crucibleWarnings.length).toBeGreaterThan(0);
  });

  it('gives a fresh Cadian Command Squad (and its Genestealer Cults copy) no warnings', () => {
    ['astra-militarum', 'genestealer-cults'].forEach((faction) => {
      const fresh = createArmyUnit(unitOf(faction, 'cadian-command-squad'));
      expect(getUnitTypeWarnings(fresh)).toEqual([]);
    });
  });

  it("defaults the Cadian veteran's Laspistol group to the Laspistol", () => {
    const veteran = groupOf(unitOf('astra-militarum', 'cadian-command-squad'), 'cadian-veteran-guardsman');
    const laspistol = (veteran.wargearGroups ?? []).find((g) => g.id === 'laspistol');
    expect(laspistol).toMatchObject({ min: 1, max: 1, defaultOptionIds: ['laspistol-laspistol'], replaces: ['laspistol'] });
    // The Commander's identical group already defaulted that way, from BSData's own default.
    const commander = groupOf(unitOf('astra-militarum', 'cadian-command-squad'), 'cadian-commander');
    expect((commander.wargearGroups ?? []).find((g) => g.id === 'laspistol')?.defaultOptionIds).toEqual(['laspistol-laspistol']);
  });
});

describe.runIf(HAS_REAL_DATA)('equipped and offered pairs', () => {
  let pairs: string[] = [];
  beforeAll(() => {
    ensureFactionsLoaded();
    pairs = equippedAndOffered();
  });

  it('no longer has the cancelled or in-group min 1 pairs of change C', () => {
    const gone = [
      'space-wolves/wolf-guard-pack-leader-legends/wolf-guard-pack-leader-legends/bolt-pistol',
      'space-wolves/wolf-guard-pack-leader-legends/wolf-guard-pack-leader-legends/boltgun',
      'space-wolves/wolf-guard-pack-leader-in-terminator-armour-legends/wolf-guard-pack-leader-in-terminator-armour-legends/storm-bolter',
      'space-wolves/wolf-guard-pack-leader-in-terminator-armour-legends/wolf-guard-pack-leader-in-terminator-armour-legends/power-weapon',
      'space-wolves/wolf-guard-pack-leader-with-jump-pack-legends/wolf-guard-pack-leader-with-jump-pack-legends/bolt-pistol',
      'space-wolves/wolf-guard-pack-leader-with-jump-pack-legends/wolf-guard-pack-leader-with-jump-pack-legends/astartes-chainsword',
      'orks/breaka-boyz/boss-nob/rokkit-pistol',
      'orks/deff-dread/deff-dread/big-shoota',
      'orks/deff-rolla-battle-fortress-legends/deff-rolla-battle-fortress-legends/kannon',
      'chaos-space-marines/chaos-lord-on-steed-of-slaanesh-legends/chaos-lord-on-steed-of-slaanesh-legends/plasma-pistol',
    ];
    gone.forEach((pair) => expect(pairs).not.toContain(pair));
  });

  it('keeps the Ethereal Hover Drone replaced by its own default, while Chaos Rhino and Repressor keep their carried item separate from the additional-weapon slot (21.21)', () => {
    expect(pairs).not.toContain('t-au-empire/ethereal/ethereal/hover-drone');
    [
      'chaos-space-marines/chaos-rhino/chaos-rhino/combi-bolter',
      "emperor-s-children/chaos-rhino/chaos-rhino/combi-bolter",
      'thousand-sons/chaos-rhino/chaos-rhino/inferno-combi-bolter',
      'adepta-sororitas/repressor-legends/repressor-legends/storm-bolter',
    ].forEach((pair) => expect(pairs).toContain(pair));
  });

  it('no longer has the two in-group min 1 items that task 16.10 settled', () => {
    expect(pairs).not.toContain('black-templars/gladiator-valiant/gladiator-valiant/multi-melta');
    expect(pairs).not.toContain('orks/tankbustas/boss-nob/rokkit-pistol');
  });

  it('is 13 pairs now (9 prior plus the 4 Rhino/Repressor additional-weapon pairs kept out of Change D)', () => {
    expect(pairs).toHaveLength(13);
    // 18.00: the Knight carries one heavy stubber and may swap another weapon for a second.
    expect(pairs).toContain('imperial-knights/knight-paladin/knight-paladin/questoris-heavy-stubber');
  });
});

describe.runIf(HAS_REAL_DATA)('the changed defaults on the data', () => {
  beforeAll(() => {
    ensureFactionsLoaded();
  });
  it('does not carry the Space Wolves Pack Leader\'s bolt pistol: its "Pistols" group is optional', () => {
    const unit = unitOf('space-wolves', 'wolf-guard-pack-leader-legends');
    const group = groupOf(unit, 'wolf-guard-pack-leader-legends');
    expect(group.equippedWargear).toEqual(['close-combat-weapon']);
    expect((group.wargearGroups ?? []).find((g) => g.id === 'pistols')).toMatchObject({ min: 0, max: 1, defaultOptionIds: [] });
  });

  it("keeps the Rhino's carried combi-bolter separate from its optional pintle slot (21.21)", () => {
    const group = groupOf(unitOf('chaos-space-marines', 'chaos-rhino'), 'chaos-rhino');
    expect(group.equippedWargear).toContain('combi-bolter');
    expect((group.wargearGroups ?? []).find((g) => g.id === 'pintle-weapon')).toMatchObject({
      min: 0,
      max: 1,
      defaultOptionIds: [],
    });
  });

  it('keeps the combi-bolter addition separate from the pintle weapon group on Death Guard and World Eaters Chaos Rhino (21.21)', () => {
    ['death-guard', 'world-eaters'].forEach((faction) => {
      const group = groupOf(unitOf(faction, 'chaos-rhino'), 'chaos-rhino');
      expect((group.wargearGroups ?? []).find((g) => g.id === 'combi-bolter')).toMatchObject({
        min: 0,
        max: 1,
        defaultOptionIds: ['combi-bolter'],
        replaces: ['combi-bolter'],
      });
      expect((group.wargearGroups ?? []).find((g) => g.id === 'pintle-weapon')).toMatchObject({
        min: 0,
        max: 1,
        defaultOptionIds: [],
      });
    });
  });

  it("keeps the Venom's splinter cannon a real swap: its group has its own default", () => {
    const group = groupOf(unitOf('drukhari', 'venom'), 'venom');
    const weapon = (group.wargearGroups ?? []).find((g) => g.id === 'weapon-option');
    expect(weapon?.defaultOptionIds).toEqual(['weapon-option-twin-splinter-rifle']);
  });
});
