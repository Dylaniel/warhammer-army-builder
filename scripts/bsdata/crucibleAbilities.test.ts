import { describe, expect, it } from 'vitest';

import { abilityContextFor, collectAbilities, surveyAbilities } from './abilities';
import { newDiagnostics } from './common';
import { unusedCrucibleRows } from './crucible';
import { partsOf, unitSaveOf } from './crucibleEffects';
import { build, category, condition, datasheetOf, entry, group, melee, wrap } from './crucibleFixture';
import type { Options } from './crucibleFixture';
import { finishCrucible } from './crucibleUnit';

/* Invented names, ids and words. */

const text = (name: string, description: string, modifiers = ''): string =>
  `<profile typeName="Abilities" name="${name}">` +
  wrap('modifiers', modifiers) +
  `<characteristics><characteristic name="Description">${description}</characteristic></characteristics></profile>`;
const profiles = (...all: string[]): string => wrap('profiles', all.join(''));
const link = (id: string, target: string, value?: string): string =>
  `<infoLink id="${id}" type="rule" targetId="${target}" name="${target}">` +
  (value === undefined ? '' : `<modifiers><modifier type="append" field="name" value="${value}"/></modifiers>`) +
  '</infoLink>';
const rules = entry('rules', 'Rules', {
  extra: wrap(
    'rules',
    '<rule id="Boom" name="Boom"><description>It goes off.</description></rule>' +
      '<rule id="Tough" name="Tough"><description>It shrugs.</description></rule>' +
      '<rule id="Card" name="Card Rule"><description>From the card.</description></rule>'
  ),
});

const stick = group('g-melee', 'Melee weapons', melee('w-stick', 'Stick'));
const sheetOf = (specialisms: string, own: string, abilities = entry('a-one', 'One Trick')): string =>
  datasheetOf(
    group('g-spec', 'Specialisms', specialisms) + group('g-abl', 'Abilities', abilities) + group('g-weapons', 'Weapons', stick),
    own
  );

const finish = (datasheet: string, options: Options = {}, ruleCatalogueIds?: Map<string, string[]>) => {
  const built = build(datasheet, { datasheet: { noStep: true }, ...options }, 1, rules);
  const context = abilityContextFor(built.index, 'test.cat', 'test.cat', [], []);
  const skip = new Set(built.full.sheet.picks.flatMap((pick) => partsOf(pick).map((part) => part.node)));
  const unit = finishCrucible({
    index: built.index,
    catalogueId: 'cat',
    context: 'Test / Test Hero',
    datasheet: built.sheet,
    row: built.row,
    run: built.run,
    built: built.full,
    survey: surveyAbilities(built.index, built.sheet, context, newDiagnostics(), skip),
    weapons: [{ id: 'stick', name: 'Stick', type: 'Melee' } as never],
    weaponsOf: () => [{ id: 'stick', name: 'Stick', type: 'Melee' } as never],
    ruleCatalogueIds,
  });
  const effect = (id: string) =>
    Object.values(unit.modelGroups)[0].availableOptions.find((option) => option.id === id)?.effect;
  const names = () => unit.abilities.map((ability) => ability.name);
  const unused = () => unusedCrucibleRows(built.run, built.table);
  return { built, context, unit, effect, names, unused };
};

describe('an ability named with its value', () => {
  const swap = entry('s-big', 'Bigger Bang', {
    extra: wrap('infoLinks', link('l-pick', 'Boom', 'D6')),
  });
  const sheet = sheetOf(swap, wrap('infoLinks', link('l-own', 'Boom', 'D3')));

  it('holds it on a [Crucible] character and not on an ordinary unit', () => {
    const { built, context, names } = finish(sheet);
    expect(names()).toEqual(['Boom D3', 'Crucible']);
    const ordinary = collectAbilities(built.index, built.sheet, context, newDiagnostics(), 'u');
    expect(ordinary.map((ability) => ability.name)).toContain('Boom');
    expect(ordinary.map((ability) => ability.name)).not.toContain('Boom D3');
  });

  it('names what the sheet holds when a pick takes it away', () => {
    const lost = entry('s-light', 'Lighter', { modifiers: category('add', 'c-psy') });
    const hides =
      `<infoLink id="l-own" type="rule" targetId="Boom" name="Boom"><modifiers>` +
      '<modifier type="append" field="name" value="D3"/>' +
      `<modifier type="set" field="hidden" value="true"><conditions>${condition('atLeast', 's-light', 'ds')}</conditions></modifier>` +
      '</modifiers></infoLink>';
    const { effect } = finish(sheetOf(lost, wrap('infoLinks', hides)));
    expect(effect('specialisms-lighter')?.removeAbilities).toEqual(['Boom D3']);
  });
});

describe('a save given to the whole unit', () => {
  const plain = 'Models in this unit have an invulnerable save characteristic of 5+.';
  const leading = 'While this model is leading a unit, models in that unit have a 4+ invulnerable save.';

  it.each([
    ['Models in this unit have a 4+ invulnerable save.', '4+'],
    ['Models in this unit have an invulnerable save of 4+.', '4+'],
    [plain, '5+'],
  ])('is read from "%s"', (description, roll) => {
    expect(unitSaveOf(description)).toBe(roll);
  });

  it.each([leading, 'Models in this unit have a 4+ invulnerable save against ranged attacks.'])(
    'is not read from "%s"',
    (description) => {
      expect(unitSaveOf(description)).toBeUndefined();
    }
  );

  it('goes into the statline from the unit\'s own ability, and the text stays', () => {
    const { unit, names } = finish(sheetOf(entry('s-none', 'Plain'), profiles(text('Dark Glow', plain))));
    expect(unit.stats.invulnerableSave).toBe('5+');
    expect(names()).toContain('Dark Glow');
  });

  it('stays text where it holds only sometimes', () => {
    const { unit } = finish(sheetOf(entry('s-none', 'Plain'), profiles(text('Lead', leading))));
    expect(unit.stats.invulnerableSave).toBeUndefined();
  });

  it('replaces the archetype\'s save when a pick gives it', () => {
    const shield = entry('s-shield', 'Shield', {
      extra: profiles(text('Shield', 'Models in this unit have an invulnerable save of 4+.')),
    });
    const own = profiles(text('Invulnerable Save (6+)', 'This model has a 6+ invulnerable save.'));
    const { unit, effect } = finish(sheetOf(shield, own));
    expect(unit.stats.invulnerableSave).toBe('6+');
    expect(effect('specialisms-shield')?.set).toEqual({ invulnerableSave: '4+' });
  });
});

describe('who may be led', () => {
  const when = (id: string): string => `<conditions>${condition('atLeast', id, 'ds')}</conditions>`;
  const leader = text(
    'Leader',
    'Leads: Ants.',
    `<modifier type="append" field="Description" value="Bees.">${when('s-more')}</modifier>` +
      `<modifier type="set" field="Description" value="Leads: Cats.">${when('s-other')}</modifier>`
  );
  const { unit, effect } = finish(
    sheetOf(entry('s-more', 'More Friends') + entry('s-other', 'Other Friends'), profiles(leader))
  );

  it('gives a pick that adds to the list the whole list', () => {
    expect(unit.abilities.find((a) => a.name === 'Leader')?.description).toBe('Leads: Ants.');
    expect(effect('specialisms-more-friends')?.abilities).toEqual([{ name: 'Leader', description: 'Leads: Ants.\nBees.' }]);
  });

  it('gives a pick that replaces the list the new one only', () => {
    expect(effect('specialisms-other-friends')?.abilities).toEqual([{ name: 'Leader', description: 'Leads: Cats.' }]);
  });
});

describe('a rule on a pick', () => {
  const tough = entry('s-tough', 'Thick Skin', {
    extra: profiles(text('Thick Skin', 'Tough 4+ against odd things.')) + wrap('infoLinks', link('l-fnp', 'Tough', '4+')),
  });

  it('is an ability of the model, with its value', () => {
    const { effect } = finish(sheetOf(tough, ''));
    expect(effect('specialisms-thick-skin')?.abilities?.map((a) => a.name)).toEqual(['Thick Skin', 'Tough 4+']);
  });

  it('is left out where the table says it only explains the text', () => {
    const { effect, unused } = finish(sheetOf(tough, ''), { section: { explains: ['l-fnp', 'l-gone'] } });
    expect(effect('specialisms-thick-skin')?.abilities?.map((a) => a.name)).toEqual(['Thick Skin']);
    expect(unused().filter((row) => row.includes('explains'))).toEqual(['Test | explains | l-gone']);
  });

  it('is judged in the further catalogues of a rule that has them', () => {
    const elsewhere =
      `<infoLink id="l-far" type="rule" targetId="Tough" name="Tough"><modifiers><modifier type="set" field="hidden" value="true">` +
      '<conditions><condition type="instanceOf" value="1" field="selections" scope="primary-catalogue" childId="cat"/></conditions>' +
      '</modifier></modifiers></infoLink>';
    const far = sheetOf(entry('s-far', 'Far', { extra: wrap('infoLinks', elsewhere) }), '');
    expect(finish(far).effect('specialisms-far')?.abilities).toBeUndefined();
    const judged = finish(far, {}, new Map([['Tough', ['other']]]));
    expect(judged.effect('specialisms-far')?.abilities?.map((a) => a.name)).toEqual(['Tough']);
  });
});

describe('the abilities print\'s card has', () => {
  const sheet = sheetOf(entry('s-none', 'Plain'), profiles(text('Spare', 'Not on the card.')));

  it('takes away and adds what the table says, and Crucible where it is missing', () => {
    const { names, unused } = finish(sheet, { datasheet: { noStep: true, without: ['Spare'], rules: ['Card'] } });
    expect(names()).toEqual(['Card Rule', 'Crucible']);
    expect(unused().filter((row) => /without|rules/.test(row))).toEqual([]);
  });

  it('lists a row that changes nothing', () => {
    const own = profiles(text('Card Rule', 'Already there.'));
    const { unused } = finish(sheetOf(entry('s-none', 'Plain'), own), {
      datasheet: { noStep: true, without: ['Gone'], rules: ['Card'] },
    });
    expect(unused().filter((row) => /without|rules/.test(row))).toEqual([
      'Test Hero | without | gone',
      'Test Hero | rules | card',
    ]);
  });
});

describe('a keyword BSData names otherwise than print', () => {
  it('is shown as print names it', () => {
    const vigil = entry('s-vigil', 'Vigil', { modifiers: category('remove', 'c-army') });
    const { effect } = finish(sheetOf(vigil, ''), { section: { printed: { 'Lone Champion': 'Sole Champion' } } });
    expect(effect('specialisms-vigil')?.keywords).toBeUndefined();
    const held = finish(
      sheetOf(entry('s-vigil', 'Vigil', { modifiers: category('remove', 'c-inf') }), ''),
      { section: { printed: { Infantry: 'Foot' } } }
    );
    expect(held.effect('specialisms-vigil')?.keywords).toEqual({ remove: ['Foot'] });
  });
});
