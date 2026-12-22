import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../json';
import { Findings } from './findings';
import { kdcDefaults, structuredWargear } from './kdcWargear';
import { modelOwner } from './modelRows';
import type { ModelType } from './models';
import { kdcUnit } from './unitFixture';

const type = (id: string, ...keys: string[]): ModelType => ({
  id,
  name: id,
  min: 1,
  max: 1,
  statlineId: null,
  keys: keys.length ? keys : [id],
  names: {},
});

const row = (name: string, ...items: string[]): JsonObject => ({
  name,
  min: 1,
  max: 1,
  default_weapon_ids: items,
});

const stock = (model: string, ...ids: string[]): JsonObject => ({
  model,
  models: 1,
  items: ids.map((id) => ({ id, count: 1 })),
});

const unit = (models: JsonObject[], loadout: JsonObject = {}) =>
  kdcUnit({ compositions: [{ models, loadout }], wargearOptions: [] });

const rows = [row('Keeper', 'staff', 'lamp'), row('Keeper', 'hook', 'lamp')];
const types = [type('keeper', 'keeper'), type('keeper-2', 'keeper')];

const resolve = (name: string, gives: string[] = [], loadout: JsonObject = {}) => {
  const findings = new Findings();
  const owner = modelOwner(unit(rows, loadout), types, findings);
  return { id: owner(name, gives), notes: findings.list.map((f) => `${f.kind}: ${f.detail}`) };
};

describe('modelOwner', () => {
  it('takes the row of a "name#k" from the items of that stock entry', () => {
    const loadout = { stock: [stock('Keeper#1', 'lamp', 'hook'), stock('Keeper#2', 'staff')] };
    expect(resolve('Keeper#1', [], loadout)).toEqual({ id: 'keeper-2', notes: [] });
    // No row starts with exactly those items, and there is no such entry.
    expect(resolve('Keeper#2', [], loadout).id).toBeNull();
    expect(resolve('Keeper#3', [], loadout).notes).toEqual([
      'wargear-model-unknown: no model type is called "Keeper#3"',
    ]);
  });

  it('takes the one row of a shared name that starts with what is given up', () => {
    expect(resolve('Keeper', ['hook'])).toEqual({ id: 'keeper-2', notes: [] });
  });

  it('takes the first, and says so, when not exactly one row does', () => {
    const shared = { id: 'keeper', notes: ['model-rows-shared: Keeper'] };
    expect(resolve('Keeper', ['lamp'])).toEqual(shared);
    expect(resolve('Keeper', ['wand'])).toEqual(shared);
    expect(resolve('Keeper')).toEqual(shared);
  });

  it('finds rows that differ in a remark or "with ..." by their common name', () => {
    const findings = new Findings();
    const named = [row('Keeper (Hook)', 'hook'), row('Keeper with lamp.', 'lamp')];
    const owner = modelOwner(
      unit(named),
      [type('a', 'keeper hook'), type('b', 'keeper with lamp')],
      findings
    );
    expect(owner('Keepers', ['lamp'])).toBe('b');
    expect(owner('Keeper with lamp')).toBe('b');
    expect(findings.list).toEqual([]);
  });

  it('matches no row by the common name of one row only', () => {
    const findings = new Findings();
    const owner = modelOwner(unit([row('Keeper with lamp')]), [type('a', 'keeper')], findings);
    expect(owner('Keeper')).toBeNull();
    expect(owner(undefined)).toBeNull();
    expect(findings.list.map((f) => f.kind)).toEqual(['wargear-model-unknown']);
  });

  it('goes by the model types when 40kdc has no rows', () => {
    expect(modelOwner(unit([]), types, new Findings())('Keeper')).toBe('keeper');
  });
});

describe('rows of one name in the structured wargear', () => {
  it('gives each row its own defaults', () => {
    expect(Array.from(kdcDefaults(unit(rows), types))).toEqual([
      ['keeper', ['staff', 'lamp']],
      ['keeper-2', ['hook', 'lamp']],
    ]);
  });

  it('writes the type of the row in options and item caps', () => {
    const option = (id: string, replaces: string) => ({
      id,
      replaces: [replaces],
      replacement: ['wand'],
      model_constraint: { model_name: 'Keeper' },
    });
    const loadout = {
      options: [{ model: 'Keeper', id: 'hook', input: 'checkbox', default: 1 }],
    };
    const source = { ...unit(rows, loadout), wargearOptions: [option('o1', 'hook')] };
    const out = structuredWargear(source, types, new Map(), new Findings(), () => undefined);
    expect(out.options[0].modelId).toBe('keeper-2');
    expect(out.itemCaps[0].modelId).toBe('keeper-2');
  });
});

describe('modelOwner and a name no row has', () => {
  it('says so once for the name', () => {
    const findings = new Findings();
    const owner = modelOwner(unit(rows), types, findings);
    owner('Moth');
    owner('Moth', ['lamp']);
    owner('Net');
    expect(findings.list.map((f) => f.detail)).toEqual([
      'no model type is called "Moth"',
      'no model type is called "Net"',
    ]);
  });
});
