import { describe, expect, it } from 'vitest';
import { buildAbilities, firstDifference } from './abilities';
import { Findings } from './findings';
import type { Sheet, SheetAbility } from './sheet';
import { kdcUnit } from './unitFixture';

const ability = (name: string, change: Partial<SheetAbility> = {}): SheetAbility => ({
  type: 'datasheet',
  name,
  text: 'This unit glows.',
  ...change,
});

const sheet = (source: Sheet['source'], abilities: SheetAbility[]): Sheet => ({
  source,
  name: 'Keeper Watch',
  statlines: [],
  weapons: [],
  models: [],
  keywords: [],
  factionKeywords: [],
  abilities,
  options: [],
  loadout: [],
});

const build = (gdc: SheetAbility[], waha: SheetAbility[], kdc = kdcUnit()) => {
  const findings = new Findings();
  const out = buildAbilities([sheet('gdc', gdc), sheet('wahapedia', waha)], kdc, findings);
  return { out, findings: findings.list };
};

const kinds = (list: Findings['list']) => list.map((f) => `${f.category}:${f.kind}:${f.path}`);

describe('buildAbilities', () => {
  it('pairs by name, exactly or without a bracketed remark, and takes the first text', () => {
    const { out, findings } = build(
      [ability('Glow'), ability('Hum (Aura)')],
      [ability('hum'), ability('GLOW')]
    );
    expect(out.map((a) => [a.id, a.textSource])).toEqual([
      ['glow', 'gdc'],
      ['hum-aura', 'gdc'],
    ]);
    expect(findings).toEqual([]);
  });

  it('keeps a one-sided ability of either source and reports it', () => {
    const { out, findings } = build([ability('Glow')], [ability('Hum')]);
    expect(out.map((a) => [a.name, a.textSource])).toEqual([
      ['Glow', 'gdc'],
      ['Hum', 'wahapedia'],
    ]);
    expect(kinds(findings)).toEqual([
      'disagreement:ability-presence:abilities[glow]',
      'disagreement:ability-presence:abilities[hum]',
    ]);
    expect(findings[0].values).toEqual({ gdc: 'Glow', wahapedia: '(no row)' });
    expect(findings[1].values).toEqual({ gdc: '(no row)', wahapedia: 'Hum' });
  });

  it('prefers the exact name over one that differs in its bracketed remark', () => {
    const { out } = build(
      [ability('Hum (Aura)')],
      [ability('Hum (Psychic)', { text: 'Other.' }), ability('Hum (Aura)')]
    );
    expect(out.map((a) => a.name)).toEqual(['Hum (Aura)', 'Hum (Psychic)']);
  });

  it('reads Wahapedia alone without reporting every ability as one-sided', () => {
    const findings = new Findings();
    const out = buildAbilities([sheet('wahapedia', [ability('Glow')])], null, findings);
    expect(out.map((a) => [a.name, a.textSource])).toEqual([['Glow', 'wahapedia']]);
    expect(findings.list).toEqual([]);
  });

  it('reads game-datacards alone without reporting every ability as one-sided', () => {
    const findings = new Findings();
    buildAbilities([sheet('gdc', [ability('Glow')])], null, findings);
    expect(findings.list).toEqual([]);
  });

  it('writes null and a gap for a one-sided ability with no text', () => {
    const { out, findings } = build([ability('Glow', { text: null })], []);
    expect(out[0].text).toBeNull();
    expect(kinds(findings)).toContain('gap:ability-text:abilities[glow].text');
  });

  it('reports a one-sided ability of another type that reads like a Support list', () => {
    const like = ability('Glow', { text: 'This model can be attached to a lamp.' });
    expect(kinds(build([like], []).findings)).toEqual([
      'disagreement:ability-presence:abilities[glow]',
    ]);
  });

  it('numbers a second and third ability of the same name in list order', () => {
    const three = [ability('Glow'), ability('Glow'), ability('Glow')];
    expect(build(three, three).out.map((a) => a.id)).toEqual(['glow', 'glow-2', 'glow-3']);
  });

  it('leaves a rating the sources give differently null, with a gap', () => {
    const { out, findings } = build(
      [ability('Glow', { value: '6"' })],
      [ability('Glow', { value: '9' })]
    );
    expect(out[0].value).toBeNull();
    expect(kinds(findings)).toEqual([
      'disagreement:ability-value:abilities[glow].value',
      'gap:ability-value:abilities[glow].value',
    ]);
  });

  it('takes a rating written two ways as one, and one only the second source has', () => {
    const same = build([ability('Glow', { value: '6"' })], [ability('Glow', { value: '6' })]);
    expect(same.out[0].value).toBe('6"');
    expect(same.findings).toEqual([]);
    const reversed = build([ability('Glow', { value: '6' })], [ability('Glow', { value: '6"' })]);
    expect(reversed.findings).toEqual([]);
    const second = build([ability('Glow')], [ability('Glow', { value: 'D3' })]);
    expect(second.out[0].value).toBe('D3');
    expect('value' in build([ability('Glow')], [ability('Glow')]).out[0]).toBe(false);
  });

  it('writes a ruled text in place of both sources\u2019 and names no source for it', () => {
    const findings = new Findings(new Map([['abilities[glow].text', 'This unit shines.']]));
    const [out] = buildAbilities(
      [sheet('gdc', [ability('Glow')]), sheet('wahapedia', [ability('Glow')])],
      kdcUnit(),
      findings
    );
    expect(out.text).toBe('This unit shines.');
    expect('textSource' in out).toBe(false);
    expect(Array.from(findings.ruled)).toEqual(['abilities[glow].text']);
  });

  it('marks a wording difference a ruling settled, and no other', () => {
    const findings = new Findings(new Map([['abilities[glow].text', 'Ruled words.']]));
    const gdc = sheet('gdc', [ability('Glow'), ability('Hum')]);
    const waha = sheet('wahapedia', [
      ability('Glow', { text: 'This unit shines.' }),
      ability('Hum', { text: 'This unit buzzes.' }),
    ]);
    buildAbilities([gdc, waha], kdcUnit(), findings);
    expect(findings.list.map((f) => [f.path, f.detail])).toEqual([
      ['abilities[glow].text', 'settled by a ruling'],
      ['abilities[hum].text', undefined],
    ]);
    // The ruled text is the result, and nobody is outvoted.
    expect(findings.list.map((f) => [f.result, f.odd])).toEqual([
      ['Ruled words.', undefined],
      [undefined, undefined],
    ]);
  });

  it('leaves a disputed rating empty, and words its gap as the other gaps are', () => {
    const { findings } = build(
      [ability('Glow', { value: '1' })],
      [ability('Glow', { value: '2' })]
    );
    expect(findings.map((f) => [f.category, f.result, f.detail])).toEqual([
      ['disagreement', null, undefined],
      ['gap', undefined, 'no two sources agree'],
    ]);
  });

  it('does not report the repeat of a Support list as a one-sided ability', () => {
    const repeat = ability('Lantern Team', {
      type: 'special',
      text: 'This model can be attached to the following widgets.',
    });
    expect(build([repeat], []).findings).toEqual([]);
  });

  it('reports any other one-sided special ability', () => {
    const special = ability('Lantern Team', { type: 'special' });
    expect(kinds(build([special], []).findings)).toEqual([
      'disagreement:ability-presence:abilities[lantern-team]',
    ]);
  });

  it('reports different wording but not different markup, spacing or punctuation', () => {
    const marked = build(
      [ability('Glow', { text: '<b>This unit</b>  glows.' })],
      [ability('Glow', { text: 'This unit glows' })]
    );
    expect(marked.findings).toEqual([]);
    const worded = build([ability('Glow')], [ability('Glow', { text: 'This unit hums.' })]);
    expect(kinds(worded.findings)).toEqual(['disagreement:ability-wording:abilities[glow].text']);
    expect(worded.out[0].text).toBe('This unit glows.');
  });

  it('reports an ability with no text in either source as a gap', () => {
    const { out, findings } = build(
      [ability('Glow', { text: null })],
      [ability('Glow', { text: null })]
    );
    expect(out[0].text).toBeNull();
    expect(out[0].textSource).toBeUndefined();
    expect(kinds(findings)).toEqual(['gap:ability-text:abilities[glow].text']);
  });

  it('records the wargear a wargear ability needs, with no id when 40kdc has none', () => {
    const bell = ability('Tin Bell', { type: 'wargear', wargear: 'Tin Bell' });
    expect(build([bell], [bell]).out[0].requiresWargear).toEqual({
      name: 'Tin Bell',
      itemIds: [],
    });
  });

  it('takes the ids of the items of the ability\u2019s name, bracketed remarks aside', () => {
    const lamp = ability('Tin Lamps (once)', { type: 'wargear', wargear: 'Tin Lamps (once)' });
    const kdc = kdcUnit({ wargear: [{ id: 'lamp-case', name: 'Tin Lamp (spare)' }] });
    expect(build([lamp], [lamp], kdc).out[0].requiresWargear).toEqual({
      name: 'Tin Lamps (once)',
      itemIds: ['tin-lamp', 'lamp-case'],
    });
  });

  it('takes the item a 40kdc ability names when none has the ability\u2019s name', () => {
    const kdc = kdcUnit({
      abilities: [
        { id: 'a1', value: null, wargear: 'wand', definition: { name: 'Glow (bright)' } },
      ],
    });
    expect(build([ability('Glow')], [ability('Glow')], kdc).out[0].requiresWargear).toEqual({
      name: 'Wand',
      itemIds: ['wand'],
    });
  });

  it('takes the needed wargear and its id from a 40kdc ability that names wargear', () => {
    const kdc = kdcUnit({
      abilities: [{ id: 'a1', value: null, wargear: 'tin-lamp', definition: { name: 'Glow' } }],
    });
    expect(build([ability('Glow')], [ability('Glow')], kdc).out[0].requiresWargear).toEqual({
      name: 'Tin lamp',
      itemIds: ['tin-lamp'],
    });
    expect(build([ability('Hum')], [ability('Hum')], kdc).out[0].requiresWargear).toBeUndefined();
  });
});

describe('buildAbilities wargear', () => {
  it('passes over a same-named 40kdc ability that names no wargear', () => {
    const definition = { name: 'Glow' };
    const kdc = kdcUnit({
      abilities: [
        { id: 'a1', value: null, wargear: null, definition },
        { id: 'a2', value: null, wargear: 'tin-lamp', definition },
      ],
    });
    expect(build([ability('Glow')], [ability('Glow')], kdc).out[0].requiresWargear).toEqual({
      name: 'Tin lamp',
      itemIds: ['tin-lamp'],
    });
  });
});

describe('firstDifference', () => {
  it('shows six words before the parting and up to twelve from it', () => {
    const words = 'a b c d e f g h';
    const tail = 'q r s t u v w x y z k l m n';
    expect(firstDifference(`${words} red ${tail}`, `${words} blue ${tail}`)).toEqual({
      a: 'c d e f g h red q r s t u v w x y z k',
      b: 'c d e f g h blue q r s t u v w x y z k',
    });
  });

  it('steps over markup, lone punctuation and letter case', () => {
    expect(firstDifference('<i>One</i> - two red', 'one two blue')).toEqual({
      a: 'One two red',
      b: 'one two blue',
    });
  });

  it('shows the extra words when one wording is the start of the other', () => {
    expect(firstDifference('one two', 'one two three')).toEqual({
      a: 'one two',
      b: 'one two three',
    });
  });
});

describe('buildAbilities Damaged', () => {
  const damaged = (name: string) => ability(name, { type: 'damaged' });

  it('is one ability of a range, named as game-datacards names it', () => {
    const { out, findings } = build(
      [damaged('Damaged: 1-4 WOUNDS REMAINING')],
      [damaged('Damaged: 1-4')]
    );
    expect(out.map((a) => a.name)).toEqual(['Damaged: 1-4 WOUNDS REMAINING']);
    expect(findings).toEqual([]);
  });

  it('stays two for two ranges, and the words count in any other ability', () => {
    expect(
      build([damaged('Damaged: 1-4 WOUNDS REMAINING')], [damaged('Damaged: 1-5')]).out
    ).toHaveLength(2);
    expect(build([ability('Glow Wounds Remaining')], [ability('Glow')]).out).toHaveLength(2);
  });
});

describe('buildAbilities with a nameless ability', () => {
  const nameless: SheetAbility = { type: 'core', name: '', text: 'Invented.' };

  it('stops the run, naming the unit and each source that has it', () => {
    const run = (gdc: SheetAbility[], waha: SheetAbility[]) => () =>
      buildAbilities(
        [sheet('gdc', gdc), sheet('wahapedia', waha)],
        kdcUnit(),
        new Findings(),
        'orks/keeper-watch'
      );
    expect(run([nameless], [])).toThrow(
      'orks/keeper-watch: an ability in game-datacards has no name'
    );
    expect(run([], [nameless])).toThrow('orks/keeper-watch: an ability in Wahapedia has no name');
    expect(run([nameless], [nameless])).toThrow('in game-datacards and Wahapedia has no name');
  });
});
