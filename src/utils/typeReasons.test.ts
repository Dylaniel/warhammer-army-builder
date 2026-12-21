import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Unit } from '@/types/army';
import { getHeaderReasons, getItemReason, isUnavailableType } from './typeReasons';
import type { TypeItemView, TypeView } from './typeWargear';
import { applyTypeCountChange, applyTypeItemChange, getUnitTypeView } from './unitTypeWargear';
import { createArmyUnit } from './unitUtils';
import { HAS_REAL_DATA, loadRealFactionSync, REAL_DATA_DIR } from './testRealData';

const real = (list: unknown, id: string): Unit =>
  createArmyUnit((list as Unit[]).find((u) => u.id === id) as Unit);
const view = (unit: Unit, typeId: string): TypeView =>
  getUnitTypeView(unit).find((v) => v.id === typeId) as TypeView;
const item = (v: TypeView, key: string): TypeItemView =>
  v.items.find((i) => i.key === key) as TypeItemView;
const VET = 'sternguard-veteran';

const click = (unit: Unit, ...steps: Array<[string, string]>): Unit =>
  steps.reduce(
    (u, [kind, arg]) =>
      kind === 'inc'
        ? applyTypeCountChange(u, arg, 1)
        : kind === 'dec'
          ? applyTypeCountChange(u, arg, -1)
          : applyTypeItemChange(u, VET, arg, kind === 'add' ? 'add' : 'remove'),
    unit
  );

describe.runIf(HAS_REAL_DATA)('header reasons', { timeout: 30_000 }, () => {
  let start: Unit;
  beforeAll(() => {
    start = real(loadRealFactionSync('space-marines'), 'sternguard-veteran-squad');
  });

  it('Sternguard at the fewest models: "-" says so, "+" has no reason', () => {
    const reasons = getHeaderReasons(start, getUnitTypeView(start))[VET];
    expect(reasons).toEqual({ decrease: 'At the fewest models' });
  });

  it('Sternguard at 9 veterans (10 models): "+" says the unit is at its most', () => {
    const full = click(start, ['inc', VET], ['inc', VET], ['inc', VET], ['inc', VET], ['inc', VET]);
    expect(view(full, VET).models).toBe(9);
    expect(getHeaderReasons(full, getUnitTypeView(full))[VET]).toEqual({
      increase: 'At the most models for this unit',
    });
  });

  it('Sternguard with two specials: "-" asks to take a weapon swap off first', () => {
    let unit = click(start, ['inc', VET], ['inc', VET], ['inc', VET], ['inc', VET], ['inc', VET]);
    unit = click(unit, ['add', 'pyrecannon'], ['add', 'sternguard heavy bolter']);
    const v = view(unit, VET);
    expect(v.canDecrease).toBe(false);
    const reasons = getHeaderReasons(unit, getUnitTypeView(unit))[VET];
    expect(reasons.decrease).toBe('Take off a weapon swap first');
    expect(reasons.increase).toBe('At the most models for this unit');
  });

  it('an enabled button has no reason', () => {
    const mid = click(start, ['inc', VET], ['inc', VET]);
    expect(getHeaderReasons(mid, getUnitTypeView(mid))[VET]).toBeUndefined();
  });

  it('every disabled header button of every real unit has a reason, an enabled one has none', () => {
    for (const file of readdirSync(REAL_DATA_DIR)) {
      const units = JSON.parse(readFileSync(path.join(REAL_DATA_DIR, file), 'utf8')) as Unit[];
      for (const raw of units) {
        if (raw.modelGroups === undefined) continue;
        const unit = createArmyUnit(raw);
        const views = getUnitTypeView(unit);
        const reasons = getHeaderReasons(unit, views);
        for (const v of views) {
          expect(reasons[v.id]?.increase !== undefined, `${unit.id} ${v.id} +`).toBe(
            !v.canIncrease
          );
          expect(reasons[v.id]?.decrease !== undefined, `${unit.id} ${v.id} -`).toBe(
            !v.canDecrease
          );
        }
      }
    }
  });
});

describe.runIf(HAS_REAL_DATA)('item reasons', { timeout: 30_000 }, () => {
  let start: Unit;
  beforeAll(() => {
    start = real(loadRealFactionSync('space-marines'), 'sternguard-veteran-squad');
  });

  it('an option "+" at its limit says so (Heavy bolter once a special is taken)', () => {
    // At 5 models the unit allows one special weapon.
    const picked = click(start, ['add', 'pyrecannon']);
    const heavy = item(view(picked, VET), 'sternguard heavy bolter');
    expect(heavy.canAdd).toBe(false);
    expect(getItemReason(heavy, 'add')).toBe('At its limit');
    expect(getItemReason(heavy, 'remove')).toBeUndefined(); // at 0: no reason needed
    const taken = item(view(picked, VET), 'pyrecannon');
    expect(getItemReason(taken, 'remove')).toBeUndefined(); // enabled
  });

  it('Battle Sisters: the other specials say "At its limit" after a Meltagun and a Heavy bolter', () => {
    const sisters = real(loadRealFactionSync('adepta-sororitas'), 'battle-sisters-squad');
    const typeId = 'battle-sister';
    const next = (u: Unit, key: string): Unit => applyTypeItemChange(u, typeId, key, 'add');
    const unit = next(next(sisters, 'meltagun'), 'heavy bolter');
    const v = view(unit, typeId);
    const limited = v.items.filter(
      (i) => (i.itemClass === 'option' || i.itemClass === 'label') && !i.canAdd
    );
    expect(limited.length).toBeGreaterThan(0);
    limited.forEach((i) => expect(getItemReason(i, 'add')).toBe('At its limit'));
  });

  it('fixed and default items have none here (their reasons are in the row)', () => {
    const v = view(start, VET);
    for (const i of v.items.filter((x) => x.itemClass === 'fixed' || x.itemClass === 'default')) {
      expect(getItemReason(i, 'add')).toBeUndefined();
      expect(getItemReason(i, 'remove')).toBeUndefined();
    }
  });

  it('a "-" that is disabled while the item is held gets a reason', () => {
    const held = { count: 2, canRemove: false, canAdd: true, itemClass: 'option' } as TypeItemView;
    expect(getItemReason(held, 'remove')).toBe("Can't remove with the current choices");
  });
});

describe.runIf(HAS_REAL_DATA)('unavailable types', { timeout: 30_000 }, () => {
  it('Talonstrike Kill Team: the Heavy Intercessor type has no models and cannot get one', () => {
    const unit = real(loadRealFactionSync('deathwatch'), 'talonstrike-kill-team');
    const dead = getUnitTypeView(unit).filter(isUnavailableType);
    expect(dead.map((v) => v.name)).toContain('Heavy Intercessor');
  });

  it('a type with models, or whose "+" works, is not unavailable', () => {
    const unit = real(loadRealFactionSync('space-marines'), 'sternguard-veteran-squad');
    expect(getUnitTypeView(unit).filter(isUnavailableType)).toEqual([]);
  });

  it('crusader-squad and jakhals are now reachable; the 3 fixed-size 10m units remain unavailable at default', () => {
    const all = readdirSync(REAL_DATA_DIR).flatMap(
      (f) => JSON.parse(readFileSync(path.join(REAL_DATA_DIR, f), 'utf8')) as Unit[]
    );
    const fixedNow: Array<[string, string]> = [
      ['crusader-squad', 'Neophyte'],
      ['jakhals', 'Dishonoured'],
    ];
    for (const [id, name] of fixedNow) {
      const raw = all.find((u) => u.id === id) as Unit;
      const dead = getUnitTypeView(createArmyUnit(raw)).filter(isUnavailableType);
      expect(
        dead.some((v) => v.name === name),
        `${id}: ${dead.map((v) => v.name).join(', ')}`
      ).toBe(false);
    }

    const stillUnavailable: Array<[string, string]> = [
      ['talonstrike-kill-team', 'Heavy Intercessor'],
      ['indomitor-kill-team', 'Kill Team Heavy Intercessor w/ heavy bolter'],
      ['death-korps-grenadier-squad-legends', 'Heavy Weapons Team'],
    ];
    for (const [id, name] of stillUnavailable) {
      const raw = all.find((u) => u.id === id) as Unit;
      const dead = getUnitTypeView(createArmyUnit(raw)).filter(isUnavailableType);
      expect(
        dead.some((v) => v.name === name),
        `${id}: ${dead.map((v) => v.name).join(', ')}`
      ).toBe(true);
    }
  });
});
