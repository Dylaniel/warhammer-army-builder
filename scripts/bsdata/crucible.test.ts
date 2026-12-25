import { describe, expect, it } from 'vitest';

import { effectiveGroupBounds, effectiveOptionLimits } from '../../src/utils/wargearLimits';
import { effectiveWargear, getWargearWarnings } from '../../src/utils/wargearSelection';
import type { WargearCounts } from '../../src/utils/wargearSelection';
import { newDiagnostics } from './common';
import { crucibleRowOf, newCrucibleRun, unusedCrucibleRows } from './crucible';
import { CRUCIBLE_TABLE } from './crucibleTable';
import {
  HERO,
  build,
  catalogue,
  category,
  condition,
  count,
  datasheetOf,
  entry,
  group,
  groupMax,
  hiddenIf,
  ids,
  melee,
  most,
  pick,
  ranged,
  tableOf,
  wrap,
} from './crucibleFixture';
import type { CruciblePagePick } from './crucibleTable';
import { collectWeapons } from './weapons';

/* ------------------------------------------------------------------ */
/* Specialisms, gods and keywords                                      */
/* ------------------------------------------------------------------ */

const gods = group(
  'g-god',
  'Patron Specialisms',
  entry('god-red', 'God Red') +
    entry('god-green', 'God Green', {
      modifiers: hiddenIf(condition('notInstanceOf', 'cat', 'primary-catalogue')),
    })
);

const specialisms = group(
  'g-spec',
  'Specialisms',
  entry('s-mind', 'Third Eye', { modifiers: category('add', 'c-psy') }) +
    entry('s-beast', 'Big Beast', {
      modifiers:
        category('remove', 'c-inf') +
        category('add', 'c-mnt') +
        hiddenIf(condition('notInstanceOf', 'c-inf')),
    }) +
    entry('s-red', 'Red Banner', { modifiers: hiddenIf(condition('lessThan', 'god-red', 'parent')) })
);

const abilities = group(
  'g-abl',
  'Abilities',
  entry('a-plain', 'Plain Trick') +
    entry('a-mind', 'Mind Trick', { modifiers: hiddenIf(condition('notInstanceOf', 'c-psy')) }) +
    entry('a-foot', 'Foot Trick', { modifiers: hiddenIf(condition('notInstanceOf', 'c-inf')) }) +
    entry('a-red-foot', 'Red Foot Trick', {
      modifiers: hiddenIf(
        condition('lessThan', 'god-red', 'parent') + condition('instanceOf', 'c-mnt'),
        'true',
        'or'
      ),
    })
);

const stick = group('g-weapons', 'Weapons', group('g-melee', 'Melee weapons', melee('w-stick', 'Stick')));

const characters = datasheetOf(gods + specialisms + abilities + stick);

describe('keywords the picks change', () => {
  const built = build(characters);

  it('opens a pick for the keyword a specialism adds', () => {
    expect(most(built, undefined, 'abilities-mind-trick')).toBe(0);
    const held = pick(built, ['specialisms-third-eye']);
    expect(most(built, held, 'abilities-mind-trick')).toBeNull();
  });

  it('closes a pick for the keyword a specialism removes', () => {
    expect(most(built, undefined, 'abilities-foot-trick')).toBeNull();
    const held = pick(built, ['specialisms-big-beast']);
    expect(most(built, held, 'abilities-foot-trick')).toBe(0);
  });

  it("judges a specialism's requirement without its own removals", () => {
    const held = pick(built, ['specialisms-big-beast']);
    expect(count(held, 'specialisms-big-beast')).toBe(1);
    expect(most(built, held, 'specialisms-big-beast')).toBeNull();
  });

  it('writes a condition on the god and the specialism together', () => {
    expect(most(built, undefined, 'abilities-red-foot-trick')).toBe(0);
    const red = pick(built, ['god-god-red']);
    expect(most(built, red, 'abilities-red-foot-trick')).toBeNull();
    const mounted = pick(built, ['god-god-red', 'specialisms-big-beast']);
    expect(most(built, mounted, 'abilities-red-foot-trick')).toBe(0);
  });

  it('lets print ask for a keyword BSData does not', () => {
    const asked = build(characters, {
      section: { page: [{ slot: 'abilities', name: 'Plain Trick', needs: ['Infantry'] }] },
    });
    const mounted = pick(asked, ['specialisms-big-beast']);
    expect(most(asked, mounted, 'abilities-plain-trick')).toBe(0);
    expect(unusedCrucibleRows(asked.run, asked.table, {})).toEqual([]);
  });
});

describe('gods', () => {
  it('offers every god of the catalogue and requires one', () => {
    const built = build(characters);
    const god = built.unit.modelGroups?.[HERO].wargearGroups?.find((g) => g.id === 'god');
    expect(god).toMatchObject({ min: 1, max: 1, defaultOptionIds: [] });
    expect(ids(built).filter((id) => id.startsWith('god-'))).toEqual(['god-god-red', 'god-god-green']);
  });

  it('presets the only god of an army, and counts it with nothing stored', () => {
    const built = build(characters, { catalogueId: 'another' });
    const modelGroup = built.unit.modelGroups?.[HERO];
    const god = modelGroup?.wargearGroups?.find((g) => g.id === 'god');
    expect(god).toMatchObject({ defaultOptionIds: ['god-god-red'], replaces: ['god-red'] });
    expect(modelGroup?.equippedWargear).toEqual(['god-red']);
    expect(modelGroup?.wargearNames).toEqual({ 'god-red': 'God Red' });
    expect(effectiveWargear(built.unit, built.composition, undefined)[HERO]['god-god-red']).toBe(1);
    expect(most(built, undefined, 'abilities-red-foot-trick')).toBeNull();
  });

  const nested = (name: string, godId: string, children: string): string =>
    group(name + godId, name, children, hiddenIf(condition('atLeast', godId, 'parent'), 'false'), true);

  const byGod = datasheetOf(
    gods +
      group(
        'g-weapons',
        'Weapons',
        group(
          'w-red',
          'Red',
          group('w-red-r', 'Ranged weapons', ranged('r-red', 'Tube', { strength: '4' })) +
            group('w-red-m', 'Melee weapons', melee('m-red', 'Stick'))
        ) +
          nested('Red', 'god-red', group('n-red', 'Ranged weapons', ranged('r-red2', 'Horn', { strength: '4' }))) +
          nested(
            'Green',
            'god-green',
            group('n-green-r', 'Ranged weapons', ranged('r-green2', 'Horn', { strength: '5' })) +
              group('n-green-m', 'Melee weapons', melee('m-green', 'Stick'))
          )
      )
  );

  it('merges the gods groups into one, with an option per differing profile', () => {
    const built = build(byGod);
    expect(ids(built).filter((id) => id.includes('horn'))).toEqual([
      'ranged-weapons-horn-red',
      'ranged-weapons-horn-green',
    ]);
    expect(ids(built).filter((id) => id.includes('stick'))).toEqual(['melee-weapons-stick']);
    const green = pick(built, ['god-god-green']);
    expect(most(built, green, 'ranged-weapons-horn-green')).toBeNull();
    expect(most(built, green, 'ranged-weapons-horn-red')).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* Limits                                                              */
/* ------------------------------------------------------------------ */

const armory = (specialism = '', extraMelee = '', rangedModifiers = ''): string =>
  datasheetOf(
    (specialism === '' ? '' : group('g-spec', 'Specialisms', specialism)) +
      group(
        'g-weapons',
        'Weapons',
        group(
          'g-ranged',
          'Ranged weapons',
          ranged('r-a', 'Alpha') + ranged('r-b', 'Beta') + ranged('r-c', 'Gamma'),
          rangedModifiers
        ) + group('g-melee', 'Melee weapons', melee('m-a', 'Fist') + melee('m-b', 'Knife') + extraMelee)
      )
  );

describe('weapon limits', () => {
  it('caps only a weapon print marks, and lets the rest repeat', () => {
    const built = build(armory(), { section: { once: ['Fist'] } });
    expect(count(pick(built, ['melee-weapons-fist', 'melee-weapons-fist']), 'melee-weapons-fist')).toBe(1);
    expect(count(pick(built, ['melee-weapons-knife', 'melee-weapons-knife']), 'melee-weapons-knife')).toBe(2);
    expect(groupMax(built, undefined, 'melee-weapons')).toBe(2);
  });

  it('shares a joint limit between a ranged and a melee weapon', () => {
    const built = build(armory(), {
      datasheet: { limits: { ranged: 2 } },
      section: { joint: [{ max: 2, names: ['Alpha', 'Fist'] }] },
    });
    const picks = pick(built, ['ranged-weapons-alpha', 'ranged-weapons-alpha']);
    expect(count(picks, 'ranged-weapons-alpha')).toBe(2);
    expect(most(built, picks, 'melee-weapons-fist')).toBe(0);
    const one = pick(built, ['ranged-weapons-alpha', 'melee-weapons-fist', 'melee-weapons-fist']);
    expect(count(one, 'melee-weapons-fist')).toBe(1);
  });

  it('keeps a joint limit above the group maximum within the group', () => {
    const built = build(armory(), { section: { joint: [{ max: 2, names: ['Alpha', 'Fist'] }] } });
    expect(most(built, undefined, 'ranged-weapons-alpha')).toBe(1);
    const one = pick(built, ['melee-weapons-fist']);
    expect(most(built, one, 'ranged-weapons-alpha')).toBe(1);
    const two = pick(built, ['melee-weapons-fist', 'melee-weapons-fist']);
    expect(most(built, two, 'ranged-weapons-alpha')).toBe(0);
  });

  it('takes one of each where a joint limit says so', () => {
    const built = build(armory(), {
      datasheet: { limits: { ranged: 3 } },
      section: { joint: [{ max: 2, once: true, names: ['Alpha', 'Beta', 'Gamma'] }] },
    });
    const picks = pick(built, ['ranged-weapons-alpha', 'ranged-weapons-alpha', 'ranged-weapons-beta', 'ranged-weapons-gamma']);
    expect(picks?.[HERO]).toEqual({ 'ranged-weapons-alpha': 1, 'ranged-weapons-beta': 1 });
  });

  it("lets the table's Sororitas pair be held only one at a time, in either order", () => {
    const names = ['Multi-melta', 'Ministorum heavy flamer'];
    const joint = CRUCIBLE_TABLE.find((s) => s.section === 'Adepta Sororitas')?.joint;
    const built = build(
      datasheetOf(
        group('g-weapons', 'Weapons', group('g-ranged', 'Ranged weapons', ranged('r-m', names[0]) + ranged('r-f', names[1])))
      ),
      { datasheet: { instead: { max: 2, names } }, section: { joint } }
    );
    const [melta, flamer] = ['ranged-weapons-multi-melta', 'ranged-weapons-ministorum-heavy-flamer'];
    for (const [first, second] of [[melta, flamer], [flamer, melta]]) {
      expect(most(built, pick(built, [first]), second)).toBe(0);
      expect(pick(built, [first, second, first])?.[HERO]).toEqual({ [first]: 1 });
    }
  });

  it('names a pick without the footnote marks BSData ends it with', () => {
    const built = build(
      datasheetOf(
        group('g-abl', 'Abilities', entry('a-one', 'Keen Eye *±')) +
          group(
            'g-weapons',
            'Weapons',
            group('g-ranged', 'Ranged weapons', ranged('r-a', 'Alpha*') + ranged('r-b', 'Beta†')) +
              group('g-melee', 'Melee weapons', melee('m-a', 'Fist ± †'))
          )
      )
    );
    const options = built.unit.modelGroups?.[HERO].availableOptions ?? [];
    expect(Object.fromEntries(options.map((o) => [o.id, o.name]))).toEqual({
      'abilities-keen-eye': 'Keen Eye',
      'ranged-weapons-alpha': 'Alpha',
      'ranged-weapons-beta': 'Beta',
      'melee-weapons-fist': 'Fist',
    });
  });

  it('blocks the companion weapon before click when other ranged picks leave no room under a specialism', () => {
    const built = build(armory(entry('s-frame', 'Frame'), '', ''), {
      datasheet: { specialismLimits: { Frame: { ranged: 3 } } },
      section: { companions: [{ weapon: 'Alpha', with: 'Beta' }] },
    });
    const frame = 'specialisms-frame';
    const twoOthers = pick(built, [frame, 'ranged-weapons-gamma', 'ranged-weapons-gamma']);
    expect(most(built, twoOthers, 'ranged-weapons-alpha')).toBe(0);
    const blocked = pick(built, [frame, 'ranged-weapons-gamma', 'ranged-weapons-gamma', 'ranged-weapons-alpha']);
    expect(blocked?.[HERO]).toEqual({ [frame]: 1, 'ranged-weapons-gamma': 2 });
    const bounds = effectiveGroupBounds(built.unit, HERO, 'ranged-weapons', {
      composition: built.composition,
      wargear: effectiveWargear(built.unit, built.composition, blocked),
    });
    expect(bounds).toEqual({ min: 0, max: 3 });

    // Removing one other weapon opens room for Alpha, and Beta may already be held.
    const oneOther = pick(built, [frame, 'ranged-weapons-gamma']);
    expect(most(built, oneOther, 'ranged-weapons-alpha')).toBe(1);
    const withAlpha = pick(built, [frame, 'ranged-weapons-gamma', 'ranged-weapons-alpha', 'ranged-weapons-beta']);
    expect(withAlpha?.[HERO]).toEqual({
      [frame]: 1,
      'ranged-weapons-gamma': 1,
      'ranged-weapons-alpha': 1,
      'ranged-weapons-beta': 1,
    });
    const betaFirst = pick(built, [frame, 'ranged-weapons-gamma', 'ranged-weapons-beta', 'ranged-weapons-alpha']);
    expect(betaFirst?.[HERO]).toEqual(withAlpha?.[HERO]);

    // Usual limit (without Frame): Gamma fills the single slot; Beta lets Alpha join.
    expect(pick(built, ['ranged-weapons-gamma', 'ranged-weapons-alpha'])?.[HERO]).toEqual({
      'ranged-weapons-gamma': 1,
    });
    expect(pick(built, ['ranged-weapons-beta', 'ranged-weapons-alpha'])?.[HERO]).toEqual({
      'ranged-weapons-beta': 1,
      'ranged-weapons-alpha': 1,
    });
  });

  it('keeps an entry hidden when either node or link stays hidden', () => {
    const shared =
      '<selectionEntry type="upgrade" id="a-node-h" name="Node Hidden" hidden="true"/>' +
      '<selectionEntry type="upgrade" id="a-link-h" name="Link Hidden" hidden="false">' +
      wrap('modifiers', '<modifier type="set" value="false" field="hidden"/>') +
      '</selectionEntry>' +
      '<selectionEntry type="upgrade" id="a-both-c" name="Both Clear" hidden="true">' +
      wrap('modifiers', '<modifier type="set" value="false" field="hidden"/>') +
      '</selectionEntry>';
    const links =
      '<entryLink id="l-1" name="Node Hidden" type="selectionEntry" targetId="a-node-h" hidden="false">' +
      wrap('modifiers', '<modifier type="set" value="false" field="hidden"/>') +
      '</entryLink>' +
      '<entryLink id="l-2" name="Link Hidden" type="selectionEntry" targetId="a-link-h" hidden="true"/>' +
      '<entryLink id="l-3" name="Both Clear" type="selectionEntry" targetId="a-both-c" hidden="true">' +
      wrap('modifiers', '<modifier type="set" value="false" field="hidden"/>') +
      '</entryLink>';
    const sheet = datasheetOf(
      `<selectionEntryGroup id="g-abl" name="Abilities"><entryLinks>${links}</entryLinks></selectionEntryGroup>` + stick
    );
    const built = build(sheet, {}, 1, shared);
    expect(ids(built)).not.toContain('abilities-node-hidden');
    expect(ids(built)).not.toContain('abilities-link-hidden');
    expect(ids(built)).toContain('abilities-both-clear');
  });

  it('groups keyword givers per mutually-exclusive slot while keeping paired and multi-pick slots open', () => {
    const needBoth = ranged('r-both', 'Both Needed', {
      modifiers: hiddenIf(
        condition('notInstanceOf', 'c-psy') + condition('notInstanceOf', 'c-mnt'),
        'true',
        'or'
      ),
    });
    const exclusive = datasheetOf(
      group(
        'g-abl',
        'Abilities',
        entry('a-psy', 'Psy Gift', { modifiers: category('add', 'c-psy') }) +
          entry('a-mnt', 'Mount Gift', { modifiers: category('add', 'c-mnt') })
      ) +
        group('g-weapons', 'Weapons', group('g-ranged', 'Ranged weapons', ranged('r-plain', 'Plain') + needBoth))
    );
    expect(ids(build(exclusive))).not.toContain('ranged-weapons-both-needed');

    const paired = datasheetOf(
      group(
        'g-abl',
        'Abilities',
        group(
          'g-pair',
          'Paired Tricks',
          entry('a-psy', 'Psy Gift', { modifiers: category('add', 'c-psy') }) +
            entry('a-mnt', 'Mount Gift', { modifiers: category('add', 'c-mnt') })
        )
      ) +
        group('g-weapons', 'Weapons', group('g-ranged', 'Ranged weapons', ranged('r-plain', 'Plain') + needBoth))
    );
    const builtPaired = build(paired, { datasheet: { pairedAbilities: 'Paired Tricks' } });
    expect(ids(builtPaired)).toContain('ranged-weapons-both-needed');
    expect(most(builtPaired, pick(builtPaired, ['abilities-psy-gift']), 'ranged-weapons-both-needed')).toBe(0);
    expect(
      most(builtPaired, pick(builtPaired, ['abilities-psy-gift', 'abilities-mount-gift']), 'ranged-weapons-both-needed')
    ).toBeNull();

    const multiMelee = datasheetOf(
      group(
        'g-weapons',
        'Weapons',
        group('g-ranged', 'Ranged weapons', ranged('r-plain', 'Plain') + needBoth) +
          group(
            'g-melee',
            'Melee weapons',
            melee('m-psy', 'Psy Blade', { modifiers: category('add', 'c-psy') }) +
              melee('m-mnt', 'Mount Blade', { modifiers: category('add', 'c-mnt') })
          )
      )
    );
    const builtMelee = build(multiMelee);
    expect(ids(builtMelee)).toContain('ranged-weapons-both-needed');
    expect(
      most(builtMelee, pick(builtMelee, ['melee-weapons-psy-blade', 'melee-weapons-mount-blade']), 'ranged-weapons-both-needed')
    ).toBeNull();
  });

  it('gates a once weapon brought by a specialism on holding that specialism', () => {
    const bite = melee('m-bite', 'Bite', { extra: '<constraints><constraint type="min" value="1"/></constraints>' });
    const mount = entry('s-mount', 'Mount', { extra: wrap('selectionEntries', bite) });
    const walk = entry('s-walk', 'Walk');
    const built = build(armory(mount + walk, melee('m-bite2', 'Bite')), { section: { once: ['Bite'] } });
    expect(ids(built)).toContain('melee-weapons-bite');
    expect(most(built, undefined, 'melee-weapons-bite')).toBe(1);
    expect(most(built, pick(built, ['specialisms-walk']), 'melee-weapons-bite')).toBe(1);
    expect(most(built, pick(built, ['specialisms-mount']), 'melee-weapons-bite')).toBe(0);
    expect(groupMax(built, pick(built, ['specialisms-mount']), 'melee-weapons')).toBe(2);

    // When the weapon is only visible alongside the bringing specialism, it drops cleanly.
    const gatedBite = melee('m-bite2', 'Bite', {
      modifiers: hiddenIf(condition('lessThan', 's-mount', 'parent')),
    });
    const dropped = build(armory(mount + walk, gatedBite), { section: { once: ['Bite'] } });
    expect(ids(dropped)).not.toContain('melee-weapons-bite');
  });

  it('shuts the ranged weapons off while a specialism bars them', () => {
    const built = build(
      armory(entry('s-curse', 'Curse'), '', hiddenIf(condition('atLeast', 's-curse', 'parent')))
    );
    expect(most(built, undefined, 'ranged-weapons-alpha')).toBeNull();
    const held = pick(built, ['specialisms-curse']);
    expect(most(built, held, 'ranged-weapons-alpha')).toBe(0);
  });

  it('changes a limit while a specialism is held', () => {
    const built = build(armory(entry('s-frame', 'Frame')), {
      datasheet: { specialismLimits: { Frame: { ranged: 3 } } },
    });
    expect(groupMax(built, undefined, 'ranged-weapons')).toBe(1);
    expect(groupMax(built, pick(built, ['specialisms-frame']), 'ranged-weapons')).toBe(3);
  });

  it('swaps two of its own weapons for one other', () => {
    const built = build(armory(), { datasheet: { instead: { max: 2, names: ['Alpha', 'Beta'] } } });
    const own = pick(built, ['ranged-weapons-alpha', 'ranged-weapons-beta']);
    expect(own?.[HERO]).toEqual({ 'ranged-weapons-alpha': 1, 'ranged-weapons-beta': 1 });
    expect(most(built, own, 'ranged-weapons-gamma')).toBe(0);
    const other = pick(built, ['ranged-weapons-gamma']);
    expect(most(built, other, 'ranged-weapons-alpha')).toBe(0);
    expect(groupMax(built, other, 'ranged-weapons')).toBe(1);
  });

  it('gives a companion weapon a slot of its own', () => {
    const built = build(armory(), { section: { companions: [{ weapon: 'Alpha', with: 'Beta' }] } });
    const picks = pick(built, ['ranged-weapons-alpha', 'ranged-weapons-beta']);
    expect(picks?.[HERO]).toEqual({ 'ranged-weapons-alpha': 1, 'ranged-weapons-beta': 1 });
    expect(most(built, picks, 'ranged-weapons-gamma')).toBe(0);
    expect(most(built, picks, 'ranged-weapons-alpha')).toBe(1);
    const limits = effectiveOptionLimits(built.unit, HERO, 'ranged-weapons-beta', {
      composition: built.composition,
      wargear: effectiveWargear(built.unit, built.composition, picks),
    });
    expect(limits?.min).toBe(1);
    // Without the companion weapon the usual single weapon stands.
    expect(groupMax(built, pick(built, ['ranged-weapons-gamma']), 'ranged-weapons')).toBe(1);
  });

  it('takes the companion pair in either order, and warns only for the weapon left alone', () => {
    const built = build(armory(), { section: { companions: [{ weapon: 'Alpha', with: 'Beta' }] } });
    const warnings = (picks: WargearCounts | undefined): string[] =>
      getWargearWarnings(built.unit, built.composition, picks).filter((w) => /ranged/i.test(w));
    const pair = { 'ranged-weapons-alpha': 1, 'ranged-weapons-beta': 1 };
    const carbine = pick(built, ['ranged-weapons-beta']);
    expect(warnings(carbine)).toEqual([]);
    expect(most(built, carbine, 'ranged-weapons-gamma')).toBe(0);
    expect(pick(built, ['ranged-weapons-beta', 'ranged-weapons-alpha'])?.[HERO]).toEqual(pair);
    expect(pick(built, ['ranged-weapons-alpha', 'ranged-weapons-beta'])?.[HERO]).toEqual(pair);
    // Neither is taken twice, and nothing else joins them.
    expect(pick(built, ['ranged-weapons-beta', 'ranged-weapons-beta'])?.[HERO]).toEqual({ 'ranged-weapons-beta': 1 });
    expect(pick(built, ['ranged-weapons-beta', 'ranged-weapons-gamma'])?.[HERO]).toEqual({ 'ranged-weapons-beta': 1 });
    expect(warnings(pick(built, ['ranged-weapons-alpha']))).toHaveLength(1);
    // Another single weapon fills the group until it is removed.
    expect(pick(built, ['ranged-weapons-gamma', 'ranged-weapons-beta'])?.[HERO]).toEqual({ 'ranged-weapons-gamma': 1 });
  });

  it('keeps one place for the companion under a specialism that raises the limit', () => {
    const built = build(armory(entry('s-frame', 'Frame')), {
      datasheet: { specialismLimits: { Frame: { ranged: 3 } } },
      section: { companions: [{ weapon: 'Alpha', with: 'Beta' }] },
    });
    const frame = 'specialisms-frame';
    const warnings = (picks: WargearCounts | undefined): string[] =>
      getWargearWarnings(built.unit, built.composition, picks).filter((w) => /ranged/i.test(w));
    const twice = pick(built, [frame, 'ranged-weapons-alpha', 'ranged-weapons-alpha', 'ranged-weapons-gamma']);
    expect(count(twice, 'ranged-weapons-alpha')).toBe(2);
    expect(count(twice, 'ranged-weapons-gamma')).toBe(0);
    expect(warnings(twice)).toHaveLength(1);
    const full = pick(built, [frame, 'ranged-weapons-alpha', 'ranged-weapons-gamma', 'ranged-weapons-beta']);
    expect(warnings(full)).toEqual([]);
    expect(groupMax(built, full, 'ranged-weapons')).toBe(3);
    const carbines = pick(built, [frame, 'ranged-weapons-beta', 'ranged-weapons-beta', 'ranged-weapons-gamma']);
    expect(carbines?.[HERO]).toMatchObject({ 'ranged-weapons-beta': 2, 'ranged-weapons-gamma': 1 });
  });

  it('asks for a required weapon when only another one is held', () => {
    const built = build(armory(), {
      datasheet: { only: ['Fist', 'Knife'], required: ['Fist'], once: ['Knife'] },
    });
    const warnings = (picks: WargearCounts | undefined): string[] =>
      getWargearWarnings(built.unit, built.composition, picks);
    expect(warnings(undefined)).toHaveLength(1);
    const knife = pick(built, ['melee-weapons-knife']);
    expect(warnings(knife)).toHaveLength(1);
    expect(most(built, knife, 'melee-weapons-knife')).toBe(1);
    expect(warnings(pick(built, ['melee-weapons-fist']))).toEqual([]);
    expect(warnings(pick(built, ['melee-weapons-knife', 'melee-weapons-fist']))).toEqual([]);
  });

  it('requires a required weapon and offers only the listed ones', () => {
    const built = build(armory(), { datasheet: { only: ['Fist'], required: ['Fist'] } });
    expect(ids(built)).toEqual(['melee-weapons-fist']);
    const limits = effectiveOptionLimits(built.unit, HERO, 'melee-weapons-fist', {
      composition: built.composition,
      wargear: {},
    });
    expect(limits).toMatchObject({ min: 1, max: 1 });
  });

  it('makes a pick print offers and BSData does not list', () => {
    const built = build(armory(entry('s-frame', 'Frame')), {
      section: {
        page: [{ slot: 'ranged-weapons', name: 'Delta', to: ['Test Hero'], with: 'Frame' }],
      },
    });
    expect(most(built, undefined, 'ranged-weapons-delta')).toBe(0);
    expect(most(built, pick(built, ['specialisms-frame']), 'ranged-weapons-delta')).toBeNull();
    expect(unusedCrucibleRows(built.run, built.table, {})).toEqual([]);
  });

  it('adds a weapon from another entry, with its profile', () => {
    const elsewhere = ranged('x-delta', 'Delta', { strength: '9' });
    const built = build(
      armory(),
      { section: { page: [{ slot: 'ranged-weapons', name: 'Delta', to: ['Test Hero'], from: 'x-delta' }] } },
      1,
      elsewhere
    );
    expect(ids(built)).toContain('ranged-weapons-delta');
    const weapons = collectWeapons(built.index, built.sheet, newDiagnostics(), undefined, built.added);
    expect(weapons.find((w) => w.name === 'Delta')).toMatchObject({ id: 'delta', strength: 9 });
    expect(collectWeapons(built.index, built.sheet, newDiagnostics()).map((w) => w.name)).not.toContain('Delta');
  });

  it('adds no profile for a weapon that can never be picked', () => {
    const built = build(
      armory(),
      { section: { page: [{ slot: 'ranged-weapons', name: 'Delta', to: ['Test Hero'], with: 'Absent', from: 'x-delta' }] } },
      1,
      ranged('x-delta', 'Delta')
    );
    expect(ids(built)).not.toContain('ranged-weapons-delta');
    expect(built.added).toEqual([]);
  });
});

describe('the names table', () => {
  const sheet = datasheetOf(group('g-spec', 'Specialisms', entry('s-odd', 'Unknown')) + stick);

  it('names the option and its id as the page does', () => {
    const built = build(sheet, { names: { 's-odd': 'Right Name' } });
    const option = built.unit.modelGroups?.[HERO].availableOptions.find((o) => o.groupId === 'specialisms');
    expect(option).toMatchObject({ id: 'specialisms-right-name', name: 'Right Name' });
    expect(unusedCrucibleRows(built.run, built.table, { 's-odd': 'Right Name' })).toEqual([]);
  });

  it('reports a name that matches no specialism or ability', () => {
    const built = build(sheet, { names: { 'w-stick': 'Staff' } });
    expect(ids(built)).toContain('melee-weapons-stick');
    expect(unusedCrucibleRows(built.run, built.table, { 'w-stick': 'Staff' })).toEqual(['name w-stick']);
  });
});

describe('abilities', () => {
  const lore = group(
    'g-abl',
    'Abilities',
    entry('a-plain', 'Plain Trick') +
      group('g-pair', 'Paired Tricks', entry('a-one', 'First') + entry('a-two', 'Second') + entry('a-three', 'Third'))
  );

  it('takes two of the paired kind or one of any kind', () => {
    const built = build(datasheetOf(lore + stick), { datasheet: { pairedAbilities: 'Paired Tricks' } });
    const two = pick(built, ['abilities-first', 'abilities-second', 'abilities-third']);
    expect(two?.[HERO]).toEqual({ 'abilities-first': 1, 'abilities-second': 1 });
    expect(most(built, two, 'abilities-plain-trick')).toBe(0);
    const plain = pick(built, ['abilities-plain-trick', 'abilities-first']);
    expect(plain?.[HERO]).toEqual({ 'abilities-plain-trick': 1 });
  });

  it('gives each model of a split unit abilities of its own, never the same one', () => {
    const vectors = datasheetOf(
      group('g-spec', 'Specialisms', entry('s-mind', 'Third Eye', { modifiers: category('add', 'c-psy') })) +
        group(
          'g-abl',
          'Abilities',
          entry('a-plain', 'Plain Trick') +
            entry('a-other', 'Other Trick') +
            entry('a-mind', 'Mind Trick', { modifiers: hiddenIf(condition('notInstanceOf', 'c-psy')) })
        ) +
        stick
    );
    const built = build(vectors, { datasheet: { splitModels: 3 } }, 3);
    const second = HERO + '-2';
    const third = HERO + '-3';
    expect(Object.keys(built.unit.modelGroups ?? {})).toEqual([HERO, second, third]);
    expect(built.composition).toEqual({ [HERO]: 1, [second]: 1, [third]: 1 });
    expect(built.unit.modelGroups?.[second].typeId).toBe(second);
    expect(ids(built, second)).not.toContain('specialisms-third-eye');
    expect(built.unit.modelGroups?.[third].wargearGroups?.map((g) => g.name)).toEqual([
      'Vector 3: Ability',
      'Vector 3: Melee weapons',
    ]);
    const held = pick(built, ['abilities-plain-trick']);
    expect(most(built, held, 'abilities-plain-trick', second)).toBe(0);
    expect(most(built, held, 'abilities-other-trick', second)).toBeNull();
    // The one specialism's keyword counts for all three.
    const mind = pick(built, ['specialisms-third-eye']);
    expect(most(built, mind, 'abilities-mind-trick', third)).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* What fails the run                                                  */
/* ------------------------------------------------------------------ */

describe('what is not read', () => {
  it('throws on a condition form it does not read, naming the datasheet', () => {
    const odd = datasheetOf(
      group(
        'g-abl',
        'Abilities',
        entry('a-odd', 'Odd Trick', { modifiers: hiddenIf(condition('atLeast', 'c-psy', 'force')) })
      ) + stick
    );
    expect(() => build(odd)).toThrow('Test / Test Hero: condition not read');
  });

  /** A character whose one ability is hidden while `counted` is held, with `mount` to bring it. */
  const counting = (counted: string, mount: string, extra = ''): string =>
    datasheetOf(
      group('g-spec', 'Specialisms', mount) +
        group('g-abl', 'Abilities', entry('a-odd', 'Odd Trick', { modifiers: hiddenIf(condition('atLeast', counted, 'parent')) })) +
        group('g-weapons', 'Weapons', group('g-melee', 'Melee weapons', melee('x-bite', 'Bite'))),
      extra
    );
  const carried = '<constraints><constraint type="min" value="1"/></constraints>';

  it('throws on a count of a weapon a pick brings, or of fixed equipment', () => {
    const mount = entry('s-mount', 'Mount', { extra: wrap('selectionEntries', melee('m-jaw', 'Jaw')) });
    expect(() => build(counting('m-jaw', mount))).toThrow('condition not read');
    const horn = wrap('selectionEntries', melee('m-horn', 'Horn', { extra: carried }));
    expect(() => build(counting('m-horn', mount, horn))).toThrow('condition not read');
  });

  it('throws on a count of an entry that is a pick and is also brought', () => {
    const link = '<entryLink id="l-bite" name="Bite" type="selectionEntry" targetId="x-bite"/>';
    const mount = entry('s-mount', 'Mount', { extra: wrap('entryLinks', link) });
    expect(() => build(counting('x-bite', mount))).toThrow('condition not read');
    // With nothing bringing it, the same condition counts the pick.
    expect(() => build(counting('x-bite', entry('s-mount', 'Mount')))).not.toThrow();
  });

  const primary = '<modifier type="set-primary" value="c-psy" field="category"/>';

  it('throws on a keyword change on a group, not only on a pick', () => {
    [category('add', 'c-psy'), category('remove', 'c-inf'), primary].forEach((change) => {
      const sheet = datasheetOf(group('g-spec', 'Specialisms', entry('s-one', 'One'), change) + stick);
      expect(() => build(sheet)).toThrow('Test / Test Hero: keyword change not read: Specialisms');
    });
  });

  it('throws on a keyword change on an entry inside a pick, unless the entry is left out', () => {
    const holding = (name: string): string =>
      datasheetOf(
        group(
          'g-spec',
          'Specialisms',
          entry('s-one', 'One', {
            extra: wrap('selectionEntries', entry('e-in', name, { modifiers: category('add', 'c-psy') })),
          })
        ) + stick
      );
    expect(() => build(holding('Inner'))).toThrow('keyword change not read: Inner');
    expect(() => build(holding('Warlord'))).not.toThrow();
  });

  it('throws on a pick group it does not know', () => {
    expect(() => build(datasheetOf(group('g-x', 'Trinkets', entry('t', 'Trinket'))))).toThrow(
      'pick group not read: Trinkets'
    );
  });

  it('throws on a [Crucible] datasheet with no row', () => {
    const { sheet } = catalogue(datasheetOf(stick));
    expect(() => crucibleRowOf(sheet, newCrucibleRun(), [])).toThrow('no row in crucibleTable.ts');
  });

  it('reports every table row and name that matched nothing', () => {
    const built = build(armory(), {
      datasheet: { only: ['Fist', 'Nothing'] },
      section: { once: ['Missing'], joint: [{ max: 1, names: ['Absent', 'Alpha'] }] },
    });
    expect(unusedCrucibleRows(built.run, built.table, {}).sort()).toEqual([
      'Test Hero | only | nothing',
      'Test | joint | absent',
      'Test | once | missing',
    ]);
  });

});

describe('what fails the run', () => {
  const companions = [{ weapon: 'Alpha', with: 'Beta' }];
  const keyed = datasheetOf(
    group('g-abl', 'Abilities', entry('a-grant', 'Granted Sight', { modifiers: category('add', 'c-psy') })) + stick
  );

  it('throws on a pick of one model that changes keywords in a split unit', () => {
    expect(() => build(keyed)).not.toThrow();
    expect(() => build(keyed, { datasheet: { splitModels: 3 } }, 3)).toThrow(
      'a pick of one model changes keywords'
    );
  });

  it('throws on a companion weapon beside more than one ranged weapon', () => {
    const options = { datasheet: { limits: { ranged: 2 } }, section: { companions } };
    expect(() => build(armory(), options)).toThrow('a companion weapon beside more than one ranged weapon');
  });

  it('throws on a companion limit beside another', () => {
    const options = { section: { companions, once: ['Gamma'] } };
    expect(() => build(armory(), options)).toThrow('a companion weapon limit beside another: Gamma');
  });

  it('throws on a shared limit that names one weapon', () => {
    for (const names of [['Alpha'], ['Alpha', 'alpha']]) {
      expect(() => build(armory(), { section: { joint: [{ max: 1, names }] } })).toThrow(
        'the shared limit of Test names one weapon'
      );
    }
  });

  it('throws on a datasheet with several model groups', () => {
    const twice = (): unknown =>
      build(armory(), {
        unit: (u) => ({ ...u, modelGroups: { ...u.modelGroups, other: u.modelGroups[HERO] } }),
      });
    expect(twice).toThrow('a [Crucible] datasheet with 2 model groups');
  });

  it('throws on a split unit of another size', () => {
    expect(() => build(armory(), { datasheet: { splitModels: 3 } }, 2)).toThrow('not 3 models');
  });

  it('throws on a point tier that does not price all models of a split unit', () => {
    const priced = (composition: Record<string, number>): (() => unknown) => () =>
      build(
        armory(),
        { datasheet: { splitModels: 3 }, unit: (u) => ({ ...u, pointTiers: [{ composition, points: 7 }] }) },
        3
      );
    expect(priced({ [HERO]: 2 })).toThrow('a point tier that does not price all 3 models');
    expect(priced({ [HERO]: 3, other: 1 })).toThrow('a point tier that does not price all 3 models');
  });

  it('throws on two chapters in one catalogue', () => {
    const two = group('g-chap', 'Chapter', entry('ch-one', 'One') + entry('ch-two', 'Two'));
    expect(() => build(datasheetOf(two + stick))).toThrow('more than one chapter in one catalogue');
  });

  it('throws on a keyword the table names and BSData does not define', () => {
    const options = { section: { page: [{ slot: 'melee-weapons' as const, name: 'Fist', needs: ['Absent'] }] } };
    expect(() => build(armory(), options)).toThrow('no category is named Absent');
  });

  it('throws on a weapon taken from another entry that BSData lists, or from no entry', () => {
    const taking = (name: string): { section: { page: CruciblePagePick[] } } => ({
      section: { page: [{ slot: 'ranged-weapons', name, to: ['Test Hero'], from: 'x-none' }] },
    });
    expect(() => build(armory(), taking('Alpha'))).toThrow('Alpha is listed by BSData and also taken from elsewhere');
    expect(() => build(armory(), taking('Delta'))).toThrow('no entry x-none for Delta');
  });
});

