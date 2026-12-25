import { describe, expect, it } from 'vitest';

import {
  abilityContextFor,
  collectAbilities,
  isEnhancementGroup,
  judgedInProblems,
  surveyAbilities,
  unreadProfiles,
  unusedAbilityProfiles,
  unusedExplainingLinks,
  unusedJudgedRules,
  unusedListedProfiles,
  CHOICE_ABILITY_PROFILES,
  EXPLAINING_RULE_LINKS,
} from './abilities';
import { isNode, newDiagnostics } from './common';
import type { IndexedNode, SourceIndex, XmlNode } from './common';
import { DATASHEET_LIBRARIES } from './datasheets';

/* Invented data in BSData's shape. */

const many = (wrapper: string, item: string, list: XmlNode[] | undefined): XmlNode =>
  list === undefined ? {} : { [wrapper]: { [item]: list } };

interface Parts {
  type?: string;
  hidden?: boolean;
  comment?: string;
  profiles?: XmlNode[];
  rules?: XmlNode[];
  infoLinks?: XmlNode[];
  infoGroups?: XmlNode[];
  entries?: XmlNode[];
  groups?: XmlNode[];
  links?: XmlNode[];
  categories?: string[];
  modifiers?: XmlNode[];
}

const entry = (id: string, name: string, parts: Parts = {}): XmlNode => ({
  '@_id': id,
  '@_name': name,
  ...(parts.type === undefined ? {} : { '@_type': parts.type }),
  ...(parts.hidden === true ? { '@_hidden': 'true' } : {}),
  ...(parts.comment === undefined ? {} : { comment: parts.comment }),
  ...many('profiles', 'profile', parts.profiles),
  ...many('rules', 'rule', parts.rules),
  ...many('infoLinks', 'infoLink', parts.infoLinks),
  ...many('infoGroups', 'infoGroup', parts.infoGroups),
  ...many('selectionEntries', 'selectionEntry', parts.entries),
  ...many('selectionEntryGroups', 'selectionEntryGroup', parts.groups),
  ...many('entryLinks', 'entryLink', parts.links),
  ...many(
    'categoryLinks',
    'categoryLink',
    parts.categories?.map((targetId) => ({ '@_targetId': targetId }))
  ),
  ...many('modifiers', 'modifier', parts.modifiers),
});

const ability = (name: string, text = name + ' text', parts: Parts = {}): XmlNode => ({
  ...entry('p-' + name + '-' + text, name, parts),
  '@_typeName': 'Abilities',
  characteristics: { characteristic: [{ '@_name': 'Description', '#text': text }] },
});

const rule = (name: string, parts: Parts = {}): XmlNode => ({
  ...entry('r-' + name, name, parts),
  description: name + ' rule',
});

const link = (target: XmlNode, type?: string, parts: Parts = {}): XmlNode => ({
  ...entry('l-' + String(target['@_id']), String(target['@_name']), parts),
  '@_targetId': target['@_id'],
  ...(type === undefined ? {} : { '@_type': type }),
});

const model = (id: string, parts: Parts = {}): XmlNode => entry(id, id, { type: 'model', ...parts });
const upgrade = (id: string, parts: Parts = {}): XmlNode => entry(id, id, { type: 'upgrade', ...parts });

const hiddenIf = (type: string, scope: string, childId: string): XmlNode => ({
  '@_type': 'set',
  '@_field': 'hidden',
  '@_value': 'true',
  conditions: {
    condition: [{ '@_type': type, '@_scope': scope, '@_childId': childId, '@_value': '1', '@_field': 'selections' }],
  },
});

const catalogueRoot = (id: string, imports: string[] = [], rootLinks: XmlNode[] = []): XmlNode => ({
  '@_id': id,
  ...many('catalogueLinks', 'catalogueLink', imports.map((targetId) => ({ '@_targetId': targetId, '@_importRootEntries': 'true' }))),
  ...many('entryLinks', 'entryLink', rootLinks),
});

/** `shared` holds every node a link may point at. */
const indexOf = (shared: XmlNode[], catalogues: Record<string, XmlNode> = { 'a.cat': catalogueRoot('cat-a') }): SourceIndex => {
  const byId = new Map<string, IndexedNode>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!isNode(value)) return;
    const id = value['@_id'];
    if (typeof id === 'string' && !byId.has(id)) byId.set(id, { node: value, file: 'x' });
    Object.values(value).forEach(walk);
  };
  walk(shared);
  return {
    byId,
    catalogues: new Map(Object.entries(catalogues).map(([file, root]) => [file, { file, name: file, root }])),
    ptsTypeId: '',
  };
};

const survey = (sheet: XmlNode, shared: XmlNode[] = [], catalogues?: Record<string, XmlNode>, file = 'a.cat', files = ['a.cat']) => {
  const index = indexOf([sheet, ...shared], catalogues);
  const context = abilityContextFor(index, file, 'a.cat', files);
  return surveyAbilities(index, sheet, context, newDiagnostics());
};

const names = (sheet: XmlNode, shared: XmlNode[] = []): string[] => survey(sheet, shared).abilities.map((a) => a.name);

const causeOf = (sheet: XmlNode, shared: XmlNode[], name: string): string | undefined =>
  survey(sheet, shared).candidates.find((c) => c.name === name)?.left?.cause;

const sheet = (parts: Parts): XmlNode => entry('sheet', 'Test Walker', { type: 'unit', ...parts });

describe('enhancements and Crusade content', () => {
  it('knows an enhancement group by its name', () => {
    expect(isEnhancementGroup('Enhancements')).toBe(true);
    expect(isEnhancementGroup('Ashen Host Enhancements')).toBe(true);
    expect(isEnhancementGroup('Enhancement Upgrades')).toBe(false);
  });

  it('leaves out a linked enhancement library and counts it', () => {
    const library = entry('lib', 'Ashen Host Enhancements', { entries: [upgrade('e', { profiles: [ability('Gift')] })] });
    const unit = sheet({ profiles: [ability('Own')], links: [link(library)] });
    expect(names(unit, [library])).toEqual(['Own']);
    expect(causeOf(unit, [library], 'Gift')).toBe('enhancement');
  });

  it('leaves out what BSData comments as Crusade content', () => {
    const boons = entry('boons', 'Boons', {
      comment: 'Crusade content',
      entries: [upgrade('b', { profiles: [ability('Boon')] })],
    });
    const unit = sheet({ links: [link(boons)] });
    expect(names(unit, [boons])).toEqual([]);
    expect(causeOf(unit, [boons], 'Boon')).toBe('crusade');
  });
});

describe('what is hidden', () => {
  const unit = sheet({
    categories: ['walker'],
    profiles: [
      ability('Own'),
      ability('Retired', 'gone', { hidden: true }),
      ability('Prince Mark', 'mark', { modifiers: [hiddenIf('notInstanceOf', 'ancestor', 'prince')] }),
      ability('Walker Mark', 'walk', { modifiers: [hiddenIf('notInstanceOf', 'ancestor', 'walker')] }),
      ability('Own Pick', 'pick', { modifiers: [hiddenIf('atLeast', 'self', 'thing')] }),
    ],
    infoLinks: [
      link(rule('Detachment Rule', { modifiers: [hiddenIf('lessThan', 'roster', 'detachment')] }), 'rule'),
      link(rule('Their Rule', { modifiers: [hiddenIf('notInstanceOf', 'primary-catalogue', 'cat-b')] }), 'rule'),
    ],
  });
  const shared = [
    rule('Detachment Rule', { modifiers: [hiddenIf('lessThan', 'roster', 'detachment')] }),
    rule('Their Rule', { modifiers: [hiddenIf('notInstanceOf', 'primary-catalogue', 'cat-b')] }),
  ];

  it('keeps what can be visible for this datasheet and nothing else', () => {
    expect(names(unit, shared)).toEqual(['Own', 'Walker Mark', 'Own Pick']);
  });

  it('gives each removal its cause', () => {
    expect(causeOf(unit, shared, 'Retired')).toBe('never-shown');
    expect(causeOf(unit, shared, 'Prince Mark')).toBe('not-this-datasheet');
    expect(causeOf(unit, shared, 'Detachment Rule')).toBe('detachment');
    expect(causeOf(unit, shared, 'Their Rule')).toBe('other-faction');
  });

  it('leaves out what sits under a hidden entry, group or link', () => {
    const hidden = [hiddenIf('lessThan', 'force', 'detachment')];
    const gear = upgrade('gear', { profiles: [ability('Gear Trick')] });
    const byLink = sheet({ links: [link(gear, undefined, { modifiers: hidden })] });
    expect(names(byLink, [gear])).toEqual([]);
    expect(causeOf(byLink, [gear], 'Gear Trick')).toBe('hidden-entry');
    const byGroup = sheet({ groups: [entry('g', 'Extras', { hidden: true, entries: [gear] })] });
    expect(names(byGroup)).toEqual([]);
  });

  it('does not judge the datasheet itself', () => {
    expect(names(sheet({ hidden: true, profiles: [ability('Own')] }))).toEqual(['Own']);
  });

  it('keeps a pick hidden until another pick adds the category it needs', () => {
    const addsFlyer = { '@_type': 'add', '@_field': 'category', '@_value': 'flyer' };
    const needsFlyer = [hiddenIf('notInstanceOf', 'ancestor', 'flyer')];
    const wings = upgrade('wings', { modifiers: [addsFlyer] });
    const dive = upgrade('dive', { modifiers: needsFlyer, profiles: [ability('Dive')] });
    expect(names(sheet({ entries: [dive, wings] }))).toEqual(['Dive']);
    expect(names(sheet({ entries: [dive] }))).toEqual([]);
  });

  it('keeps on a base unit what is visible for the base or any chapter that imports it', () => {
    const vow = (name: string, id: string): XmlNode =>
      rule(name, { modifiers: [hiddenIf('notInstanceOf', 'primary-catalogue', id)] });
    const shared2 = [vow('Base Vow', 'cat-a'), vow('Chapter Vow', 'cat-c'), vow('Stranger Vow', 'cat-z')];
    const unit2 = sheet({ infoLinks: shared2.map((r) => link(r, 'rule')) });
    const catalogues = {
      'a.cat': catalogueRoot('cat-a'),
      'c.cat': catalogueRoot('cat-c', ['cat-a']),
      'z.cat': catalogueRoot('cat-z'),
    };
    const files = ['a.cat', 'c.cat', 'z.cat'];
    const listed = (file: string): string[] => survey(unit2, shared2, catalogues, file, files).abilities.map((a) => a.name);
    expect(listed('a.cat')).toEqual(['Base Vow', 'Chapter Vow']);
    expect(listed('c.cat')).toEqual(['Chapter Vow']);

    // A unit each chapter has its own copy of is judged in its own catalogue only.
    const context = abilityContextFor(indexOf([unit2, ...shared2], catalogues), 'a.cat', 'a.cat', files);
    expect(context.catalogueIds).toEqual(['cat-a', 'cat-c']);
    expect(context.ownCatalogueIds).toEqual(['cat-a']);
  });
});

describe('weapon abilities and rule links', () => {
  it('never lists a weapon ability rule, and keeps core unit abilities', () => {
    const shared = [rule('Sustained Hits'), rule('Anti-'), rule('Deep Strike')];
    const unit = sheet({ infoLinks: shared.map((r) => link(r, 'rule')), rules: [rule('Blast')] });
    expect(names(unit, shared)).toEqual(['Deep Strike']);
    expect(causeOf(unit, shared, 'Sustained Hits')).toBe('weapon-ability');
  });

  it('reads inline rules and rule links on model entries and model groups', () => {
    const shared = [rule('Scouts'), rule('Stealth')];
    const unit = sheet({
      rules: [rule('Written Here')],
      groups: [
        entry('g', 'Crew', {
          infoLinks: [link(shared[0], 'rule')],
          entries: [model('crewman', { infoLinks: [link(shared[1], 'rule')] })],
        }),
      ],
    });
    expect(names(unit, shared)).toEqual(['Written Here', 'Scouts', 'Stealth']);
  });

  it('does not list a wargear entry’s rule links, and reports those with nothing else', () => {
    const shared = [rule('Stealth'), rule('Hover')];
    const unit = sheet({
      entries: [
        upgrade('cloak', { infoLinks: [link(shared[0], 'rule')] }),
        upgrade('wings', { profiles: [ability('Wings')], infoLinks: [link(shared[1], 'rule')] }),
      ],
    });
    expect(names(unit, shared)).toEqual(['Wings']);
    expect(survey(unit, shared).wargearRules).toEqual(['cloak | Stealth']);
  });
});

describe('infoGroups', () => {
  it('reads inline and linked groups; a rule beside a profile only explains it', () => {
    const shared = [rule('Leader'), rule('Hover'), rule('Attach Note')];
    const linked = entry('ig', 'Shared Group', { profiles: [ability('Linked')] });
    const unit = sheet({
      infoGroups: [
        entry('g1', 'Leader', { profiles: [ability('Leader', 'attach list')], infoLinks: [link(shared[0], 'rule'), link(shared[2], 'rule')] }),
        entry('g2', 'Rules only', { infoLinks: [link(shared[1], 'rule')] }),
      ],
      infoLinks: [link(linked, 'infoGroup')],
    });
    expect(survey(unit, [...shared, linked]).abilities).toEqual([
      { name: 'Linked', description: 'Linked text' },
      { name: 'Leader', description: 'attach list' },
      { name: 'Hover', description: 'Hover rule' },
    ]);
  });

  it('judges the group and the link to it', () => {
    const hidden = [hiddenIf('lessThan', 'force', 'detachment')];
    const linked = entry('ig', 'Shared Group', { profiles: [ability('Linked')] });
    const unit = sheet({
      infoGroups: [entry('g1', 'Off', { modifiers: hidden, profiles: [ability('Inline')] })],
      infoLinks: [link(linked, 'infoGroup', { modifiers: hidden })],
    });
    expect(names(unit, [linked])).toEqual([]);
  });

  it('stops at an infoGroup that links itself', () => {
    const loop = entry('ig-loop', 'Loop Group', {
      profiles: [ability('Looped')],
      infoLinks: [{ '@_targetId': 'ig-loop', '@_type': 'infoGroup' }],
    });
    expect(names(sheet({ infoLinks: [link(loop, 'infoGroup')] }), [loop])).toEqual(['Looped']);
  });
});

describe('the walk', () => {
  it('reads wargear at any depth', () => {
    const deep = [1, 2, 3, 4, 5].reduce<XmlNode>(
      (inner, i) => upgrade('level' + String(i), { entries: [inner] }),
      upgrade('shield', { profiles: [ability('Deep Shield')] })
    );
    expect(names(sheet({ entries: [deep] }))).toEqual(['Deep Shield']);
  });

  it('lists a library reached twice once, and stops at a cycle', () => {
    const library = entry('lib', 'Gear', { entries: [upgrade('u', { profiles: [ability('Shared')] })] });
    const loop = entry('loop', 'Loop', { links: [{ '@_targetId': 'loop' }], profiles: [ability('Looped')] });
    const unit = sheet({ entries: [model('a', { links: [link(library)] }), model('b', { links: [link(library)] })], links: [link(loop)] });
    expect(names(unit, [library, loop])).toEqual(['Shared', 'Looped']);
  });

  it('keeps one name twice only for two models with different texts', () => {
    const own = (id: string, text: string): XmlNode => model(id, { profiles: [ability('Ward', text)] });
    expect(survey(sheet({ entries: [own('a', 'four'), own('b', 'five')] })).abilities).toEqual([
      { name: 'Ward', description: 'four' },
      { name: 'Ward', description: 'five' },
    ]);
    expect(names(sheet({ entries: [own('a', 'four'), own('b', '**four**')] }))).toEqual(['Ward']);
  });

  it('compares a third model’s text with every text already listed', () => {
    const own = (id: string, text: string): XmlNode => model(id, { profiles: [ability('Ward', text)] });
    const unit = sheet({ entries: [own('a', 'four'), own('b', 'five'), own('c', 'four')] });
    expect(survey(unit).abilities.map((a) => a.description)).toEqual(['four', 'five']);
  });

  it('takes the first of two texts on the datasheet, or of the datasheet and a shared copy', () => {
    const copy = ability('Ward', 'shared');
    const unit = sheet({
      profiles: [ability('Ward', 'first'), ability('Ward', 'second')],
      infoLinks: [link(copy, 'profile')],
      entries: [model('a', { profiles: [ability('Ward', 'model')] })],
    });
    expect(survey(unit, [copy]).abilities).toEqual([{ name: 'Ward', description: 'first' }]);
  });

  it('takes the first of two texts under one name on the same model', () => {
    const unit = sheet({ entries: [model('a', { profiles: [ability('Ward', 'one'), ability('Ward', 'two')] })] });
    expect(survey(unit).abilities).toEqual([{ name: 'Ward', description: 'one' }]);
  });

  it('does not add a unit-level text after a model’s of the same name', () => {
    const unit = sheet({
      entries: [model('a', { profiles: [ability('Ward', 'model')] }), upgrade('b', { profiles: [ability('Ward', 'gear')] })],
    });
    expect(survey(unit).abilities).toEqual([{ name: 'Ward', description: 'model' }]);
  });

  it('does not read Crusade and campaign subtrees at all', () => {
    const skipped = ['Crusade', 'Weapon Modifications', 'Experience Points', 'Battle Honours'].map((name, i) =>
      entry('meta' + String(i), name, { profiles: [ability('In ' + name)] })
    );
    expect(survey(sheet({ groups: skipped })).candidates).toEqual([]);
  });

  it('keeps the datasheet’s own rule links after the profiles, wherever else they are met', () => {
    const shared = [rule('Stealth'), rule('Scouts')];
    const unit = sheet({
      profiles: [ability('First')],
      infoLinks: [link(shared[0], 'rule')],
      entries: [model('a', { profiles: [ability('Later')], infoLinks: [link(shared[0], 'rule'), link(shared[1], 'rule')] })],
    });
    expect(names(unit, shared)).toEqual(['First', 'Later', 'Scouts', 'Stealth']);
  });

  it('adds what the catalogue’s own link to the datasheet carries', () => {
    const pact = rule('Pact');
    const unit = sheet({ profiles: [ability('Own')] });
    const rootLink = link(unit, undefined, { infoLinks: [link(pact, 'rule')] });
    const catalogues = { 'a.cat': catalogueRoot('cat-a', [], [rootLink]) };
    expect(survey(unit, [pact], catalogues).abilities.map((a) => a.name)).toEqual(['Own', 'Pact']);
  });

  it('adds what a link to the datasheet in the faction’s library carries', () => {
    const { catalogue, library } = DATASHEET_LIBRARIES[0];
    const pact = rule('Pact');
    const unit = sheet({ profiles: [ability('Own')] });
    const rootLink = link(unit, undefined, { infoLinks: [link(pact, 'rule')] });
    const catalogues = { [catalogue]: catalogueRoot('cat-a'), [library]: catalogueRoot('cat-lib', [], [rootLink]) };
    expect(survey(unit, [pact], catalogues, catalogue).abilities.map((a) => a.name)).toEqual(['Own', 'Pact']);
  });

  it('leaves out an ability visible only where the entry holding it is not', () => {
    const only = (id: string): XmlNode[] => [hiddenIf('notInstanceOf', 'primary-catalogue', id)];
    const gear = upgrade('gear', {
      modifiers: only('cat-a'),
      profiles: [ability('Elsewhere', 'x', { modifiers: only('cat-c') })],
    });
    const catalogues = { 'a.cat': catalogueRoot('cat-a'), 'c.cat': catalogueRoot('cat-c', ['cat-a']) };
    const result = survey(sheet({ entries: [gear] }), [], catalogues, 'a.cat', ['a.cat', 'c.cat']);
    expect(result.abilities).toEqual([]);
  });

  it('counts a category a pick adds only for a chapter', () => {
    const addsFlyer = {
      '@_type': 'add',
      '@_field': 'category',
      '@_value': 'flyer',
      conditions: {
        condition: [{ '@_type': 'instanceOf', '@_scope': 'primary-catalogue', '@_childId': 'cat-c' }],
      },
    };
    const wings = upgrade('wings', { modifiers: [addsFlyer] });
    const dive = upgrade('dive', {
      modifiers: [hiddenIf('notInstanceOf', 'ancestor', 'flyer')],
      profiles: [ability('Dive')],
    });
    const catalogues = { 'a.cat': catalogueRoot('cat-a'), 'c.cat': catalogueRoot('cat-c', ['cat-a']) };
    const result = survey(sheet({ entries: [dive, wings] }), [], catalogues, 'a.cat', ['a.cat', 'c.cat']);
    expect(result.abilities.map((a) => a.name)).toEqual(['Dive']);
  });
});

describe('collectAbilities', () => {
  it('records what was left out, once per unit and name, with the most telling cause', () => {
    const library = entry('lib', 'Enhancements', { entries: [upgrade('e', { profiles: [ability('Gift')] })] });
    const unit = sheet({
      profiles: [ability('Gift', 'Gift text', { hidden: true }), ability('Pick', 'x', { modifiers: [hiddenIf('atLeast', 'self', 'thing')] })],
      links: [link(library)],
    });
    const index = indexOf([unit, library]);
    const diagnostics = newDiagnostics();
    const context = abilityContextFor(index, 'a.cat', 'a.cat', ['a.cat']);
    expect(collectAbilities(index, unit, context, diagnostics, 'F / Unit')).toEqual([{ name: 'Pick', description: 'x' }]);
    expect(Array.from(diagnostics.abilitiesLeftOut)).toEqual([['never-shown', new Set(['F / Unit | Gift'])]]);
    expect(Array.from(diagnostics.abilityUnknownConditions)).toEqual([['atLeast 1 thing in self', 1]]);
  });

  it('does not count a name that is listed as left out', () => {
    const unit = sheet({ profiles: [ability('Ward', 'old', { hidden: true }), ability('Ward', 'new')] });
    const index = indexOf([unit]);
    const diagnostics = newDiagnostics();
    const context = abilityContextFor(index, 'a.cat', 'a.cat', ['a.cat']);
    expect(collectAbilities(index, unit, context, diagnostics, 'F / Unit')).toEqual([{ name: 'Ward', description: 'new' }]);
    expect(Array.from(diagnostics.abilitiesLeftOut)).toEqual([]);
  });

  it('reports a modifier it cannot read for its repeats or local condition groups', () => {
    const unread = (extra: XmlNode): XmlNode[] => [{ '@_type': 'set', '@_field': 'hidden', '@_value': 'true', ...extra }];
    const repeat = { '@_value': '1', '@_childId': 'thing', '@_scope': 'self' };
    const unit = sheet({
      profiles: [
        ability('Repeated', 'r', { modifiers: unread({ repeats: { repeat: [repeat] } }) }),
        ability('Local', 'l', { modifiers: unread({ localConditionGroups: {} }) }),
      ],
    });
    const index = indexOf([unit]);
    const diagnostics = newDiagnostics();
    const context = abilityContextFor(index, 'a.cat', 'a.cat', ['a.cat']);
    const listed = collectAbilities(index, unit, context, diagnostics, 'F / Unit').map((a) => a.name);
    expect(listed).toEqual(['Repeated', 'Local']);
    expect(Array.from(diagnostics.abilityUnknownConditions)).toEqual([
      ['repeats 1 thing in self', 1],
      ['localConditionGroups', 1],
    ]);
  });
});

describe('what print says and BSData does not', () => {
  it('judges a catalogue’s datasheets in the further catalogues its row names', () => {
    const away = rule('Away Rule', { modifiers: [hiddenIf('instanceOf', 'primary-catalogue', 'cat-a')] });
    const unit = sheet({ infoLinks: [link(away, 'rule')] });
    const index = indexOf([unit, away], { 'a.cat': catalogueRoot('cat-a'), 'b.cat': catalogueRoot('cat-b') });
    const listed = (files: string[]): string[] => {
      const rows = [{ catalogue: 'a.cat', files, reason: 'invented' }];
      const context = abilityContextFor(index, 'a.cat', 'base.cat', ['a.cat'], rows);
      return surveyAbilities(index, unit, context, newDiagnostics()).abilities.map((a) => a.name);
    };
    expect(listed([])).toEqual([]);
    expect(listed(['b.cat'])).toEqual(['Away Rule']);
  });

  it('judges only a row’s listed rules further, and reports a listed rule that matches nothing', () => {
    const elsewhere = [hiddenIf('notInstanceOf', 'primary-catalogue', 'cat-b')];
    const shared = rule('Shared Rule', { modifiers: elsewhere });
    const other = rule('Other Rule', { modifiers: elsewhere });
    const unit = sheet({
      infoLinks: [link(shared, 'rule'), link(other, 'rule')],
      profiles: [ability('Pick Text', 'pick', { modifiers: elsewhere })],
      entries: [upgrade('pick', { modifiers: elsewhere, profiles: [ability('Under a Pick')] })],
    });
    const index = indexOf([unit, shared, other], { 'a.cat': catalogueRoot('cat-a'), 'b.cat': catalogueRoot('cat-b') });
    const id = String(shared['@_id']);
    const rows = [{ catalogue: 'a.cat', files: ['b.cat'], rules: [id], reason: 'invented' }];
    const context = abilityContextFor(index, 'a.cat', 'base.cat', ['a.cat'], rows);
    const diagnostics = newDiagnostics();
    const listed = collectAbilities(index, unit, context, diagnostics, 'F / Unit').map((a) => a.name);
    expect(listed).toEqual(['Shared Rule']);
    expect(unusedJudgedRules(diagnostics.judgedRulesMet, rows)).toEqual([]);
    expect(unusedJudgedRules(diagnostics.judgedRulesMet, [{ ...rows[0], rules: [id, 'no-such-id'] }])).toEqual([
      'no-such-id',
    ]);
  });

  it('reports a row that names a catalogue that is not there', () => {
    const index = indexOf([], { 'a.cat': catalogueRoot('cat-a') });
    const rows = [{ catalogue: 'a.cat', files: ['gone.cat'], reason: 'invented' }];
    expect(judgedInProblems(index, rows)).toEqual(['gone.cat: catalogue not found']);
    expect(judgedInProblems(index, [{ ...rows[0], files: ['a.cat'] }])).toEqual([]);
  });

  it('lists a listed hidden profile, and reports a listed id that matches nothing', () => {
    const kept = ability('Kept', 'kept', { hidden: true });
    const unit = sheet({ profiles: [kept, ability('Gone', 'gone', { hidden: true })] });
    const index = indexOf([unit]);
    const context = abilityContextFor(index, 'a.cat', 'a.cat', ['a.cat']);
    const id = String(kept['@_id']);
    const diagnostics = newDiagnostics();
    const listing = { ...context, listedAlthoughHidden: new Set([id]) };
    expect(collectAbilities(index, unit, listing, diagnostics, 'F / Unit').map((a) => a.name)).toEqual(['Kept']);
    expect(unusedListedProfiles(diagnostics.listedHiddenProfiles, [id, 'no-such-id'])).toEqual(['no-such-id']);
  });

  it('takes an excluded model entry’s profiles and not its rules', () => {
    const lone = rule('Lone Operative');
    const pilot = model('pilot', {
      profiles: [ability('Using the Pilot')],
      infoLinks: [link(lone, 'rule')],
      rules: [rule('Written on the Pilot')],
    });
    const unit = sheet({ entries: [pilot] });
    const index = indexOf([unit, lone]);
    const context = abilityContextFor(index, 'a.cat', 'a.cat', ['a.cat']);
    const result = surveyAbilities(index, unit, { ...context, excludedModels: new Set(['pilot']) }, newDiagnostics());
    expect(result.abilities.map((a) => a.name)).toEqual(['Using the Pilot']);
    expect(result.candidates.filter((c) => c.left?.cause === 'excluded-model').map((c) => c.name)).toEqual([
      'Written on the Pilot',
      'Lone Operative',
    ]);
  });
});

describe('profile types of their own', () => {
  const [type, other] = CHOICE_ABILITY_PROFILES;
  const profile = (typeName: string, name: string, chars: string[], parts: Parts = {}): XmlNode => ({
    ...entry('c-' + name, name, parts),
    '@_typeName': typeName,
    characteristics: { characteristic: chars.map((text, i) => ({ '@_name': 'Words ' + String(i), '#text': text })) },
  });

  it('reads a listed type as an ability, under the rules of an Abilities profile', () => {
    const linked = profile(other, 'Linked Choice', ['linked words']);
    const library = entry('lib', 'Enhancements', { entries: [upgrade('e', { profiles: [profile(type, 'Gift', ['g'])] })] });
    const unit = sheet({
      profiles: [ability('Own'), profile(type, 'First Choice', ['first words']), profile(type, 'Gone', ['x'], { hidden: true })],
      infoLinks: [link(linked, 'profile')],
      infoGroups: [entry('g1', 'Box', { profiles: [profile(type, 'Grouped', ['grouped words'])], infoLinks: [link(rule('Note'), 'rule')] })],
      entries: [
        upgrade('gear', { profiles: [profile(type, 'Gear Choice', ['gear words'])], infoLinks: [link(rule('Hover'), 'rule')] }),
      ],
      links: [link(library)],
    });
    const result = survey(unit, [linked, library, rule('Note'), rule('Hover')]);
    expect(result.abilities).toEqual([
      { name: 'Own', description: 'Own text' },
      { name: 'First Choice', description: 'first words' },
      { name: 'Linked Choice', description: 'linked words' },
      { name: 'Grouped', description: 'grouped words' },
      { name: 'Gear Choice', description: 'gear words' },
    ]);
    expect(result.wargearRules).toEqual([]);
    expect(result.candidates.find((c) => c.name === 'Gift')?.left?.cause).toBe('enhancement');
  });

  it('does not report a wargear entry that has a choice profile as having only a rule link', () => {
    const unit = sheet({
      entries: [
        upgrade('gear', {
          profiles: [profile(type, 'Gear Choice', ['gear words'])],
          infoGroups: [entry('g1', 'Rules only', { infoLinks: [link(rule('Hover'), 'rule')] })],
        }),
      ],
    });
    expect(survey(unit, [rule('Hover')]).wargearRules).toEqual([]);
  });

  it('reports with their units the types it does not read, and a listed type it cannot read', () => {
    const unit = sheet({
      profiles: [
        profile('Sealed Box', 'Cargo', ['c']),
        profile('Unit', 'Body', ['b']),
        profile('Ranged Weapons', 'Gun', ['g']),
        profile('Melee Weapons', 'Fist', ['f']),
        profile(type, 'Two Texts', ['a', 'b']),
      ],
      infoLinks: [link(profile('Linked Box', 'Far', ['z']), 'profile')],
    });
    const index = indexOf([unit, profile('Linked Box', 'Far', ['z'])]);
    const diagnostics = newDiagnostics();
    const context = abilityContextFor(index, 'a.cat', 'a.cat', ['a.cat']);
    expect(collectAbilities(index, unit, context, diagnostics, 'F / One')).toEqual([]);
    collectAbilities(index, unit, context, diagnostics, 'F / Two');
    expect(unreadProfiles(diagnostics.profileTypes)).toEqual(
      [
        ['Linked Box', 2],
        ['Sealed Box', 2],
        [type + ' (not one characteristic)', 2],
      ].sort()
    );
    expect(unusedAbilityProfiles(diagnostics.profileTypes, [type, 'No Such Box'])).toEqual(['No Such Box']);
  });
});

describe('rule links that only explain another ability', () => {
  it('leaves out the links of the table without being told to', () => {
    const pain = rule('Guard');
    const unit = sheet({ infoLinks: EXPLAINING_RULE_LINKS.map((id) => ({ ...link(pain, 'rule'), '@_id': id })) });
    expect(names(unit, [pain])).toEqual([]);
    expect(causeOf(unit, [pain], 'Guard')).toBe('explains-another');
  });

  it('leaves out a listed link, keeps the ability and other links of the rule, and reports an unmatched id', () => {
    const pain = rule('Guard');
    const explaining = link(pain, 'rule');
    const id = String(explaining['@_id']);
    const unit = sheet({ profiles: [ability('Ward')], infoLinks: [explaining] });
    const index = indexOf([unit, pain]);
    const base = abilityContextFor(index, 'a.cat', 'a.cat', ['a.cat']);
    const diagnostics = newDiagnostics();
    const context = { ...base, explainingLinks: new Set([id]) };
    expect(collectAbilities(index, unit, context, diagnostics, 'F / Unit').map((a) => a.name)).toEqual(['Ward']);
    expect(Array.from(diagnostics.abilitiesLeftOut)).toEqual([['explains-another', new Set(['F / Unit | Guard'])]]);
    expect(unusedExplainingLinks(diagnostics.explainingLinksMet, [id, 'no-such-id'])).toEqual(['no-such-id']);

    const other = sheet({ profiles: [ability('Ward')], infoLinks: [{ ...explaining, '@_id': 'another-link' }] });
    expect(surveyAbilities(index, other, context, newDiagnostics()).abilities.map((a) => a.name)).toEqual(['Ward', 'Guard']);
  });
});
