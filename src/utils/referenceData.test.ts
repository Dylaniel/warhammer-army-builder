import { describe, it, expect } from 'vitest';
import type { ReferenceEntry, ReferenceSection, StratagemEntry } from '../types/reference';
import { REFERENCE_NOTE, getReferenceGuide, searchReferenceEntries } from './referenceData';

const EDITIONS = ['10th', '11th'] as const;
const PHASES = ['Command', 'Movement', 'Shooting', 'Charge', 'Fight'];

const allEntries = (sections: ReferenceSection[]): ReferenceEntry[] =>
  sections.flatMap((section): ReferenceEntry[] => section.entries);
const stratagemsOf = (sections: ReferenceSection[]) =>
  sections.flatMap((section) => (section.kind === 'stratagems' ? section.entries : []));
const abilitiesOf = (sections: ReferenceSection[]) =>
  sections.flatMap((section) => (section.kind === 'abilities' ? section.entries : []));

describe.each(EDITIONS)('the %s guide', (edition) => {
  const { sections, edition: own } = getReferenceGuide(edition);

  it('is that edition’s, with entries in every section', () => {
    expect(own).toBe(edition);
    expect(sections.length).toBeGreaterThan(0);
    for (const section of sections) expect(section.entries.length).toBeGreaterThan(0);
  });

  it('has unique ids', () => {
    const sectionIds = sections.map((section) => section.id);
    const entryIds = allEntries(sections).map((item) => item.id);
    expect(new Set(sectionIds).size).toBe(sectionIds.length);
    expect(new Set(entryIds).size).toBe(entryIds.length);
  });

  it('has no empty text', () => {
    const texts = sections.flatMap((section) => [
      section.title,
      ...(section.footnote === undefined ? [] : [section.footnote]),
      ...section.entries.flatMap((item: ReferenceEntry) => [
        item.heading,
        item.body,
        ...(item.bullets ?? []),
      ]),
    ]);
    for (const text of texts) expect(text.trim()).not.toBe('');
  });

  it('keeps card titles short enough for one line on a phone', () => {
    for (const { title } of sections) expect(title.length).toBeLessThanOrEqual(28);
  });

  it('gives every stratagem a CP cost, a timing and phases', () => {
    for (const { cpCost, timing, phases } of stratagemsOf(sections)) {
      expect([1, 2]).toContain(cpCost);
      expect(timing.trim()).not.toBe('');
      if (phases === 'Any') continue;
      expect(phases.length).toBeGreaterThan(0);
      for (const phase of phases) expect(PHASES).toContain(phase);
    }
  });
});

describe('the note above either guide', () => {
  it('says the official rules decide, in one short line', () => {
    expect(REFERENCE_NOTE).toContain('official rules decide');
    expect(REFERENCE_NOTE.length).toBeLessThanOrEqual(60);
  });
});

describe('the 11th guide', () => {
  const { sections } = getReferenceGuide('11th');

  it('has all five phases in turn order between the start and end of turn', () => {
    const turn = sections.find((section) => section.id === 'turn-sequence');
    const headings = turn?.entries.map((item: ReferenceEntry) => item.heading).slice(1);
    expect(headings).toEqual([
      '1. Start of Turn:',
      '2. Command Phase:',
      '3. Movement Phase:',
      '4. Shooting Phase:',
      '5. Charge Phase:',
      '6. Fight Phase:',
      '7. End of Turn:',
    ]);
  });

  it('has exactly 10 Core Stratagems with their costs and phases', () => {
    expect(stratagemsOf(sections).map((s) => [s.heading, s.cpCost, s.phases])).toEqual([
      ['Command Re-Roll', 1, 'Any'],
      ['Epic Challenge', 1, ['Fight']],
      ['Insane Bravery', 1, ['Command']],
      ['Crushing Impact', 1, ['Charge']],
      ['Explosives', 1, ['Shooting']],
      ['Rapid Ingress', 1, ['Movement']],
      ['Fire Overwatch', 1, ['Movement']],
      ['Smokescreen', 1, ['Shooting']],
      ['Heroic Intervention', 1, ['Charge']],
      ['Counteroffensive', 2, ['Fight']],
    ]);
  });

  it('says whose turn each Core Stratagem is used in', () => {
    expect(stratagemsOf(sections).map((s) => [s.heading, s.turn])).toEqual([
      ['Command Re-Roll', 'either'],
      ['Epic Challenge', 'either'],
      ['Insane Bravery', 'yours'],
      ['Crushing Impact', 'yours'],
      ['Explosives', 'yours'],
      ['Rapid Ingress', 'enemy'],
      ['Fire Overwatch', 'enemy'],
      ['Smokescreen', 'enemy'],
      ['Heroic Intervention', 'enemy'],
      ['Counteroffensive', 'enemy'],
    ]);
  });

  it('has exactly 37 Core Abilities: 22 weapon and 15 unit or model', () => {
    const abilities = abilitiesOf(sections);
    expect(abilities).toHaveLength(37);
    expect(abilities.filter((a) => a.group === 'Weapon')).toHaveLength(22);
    expect(abilities.filter((a) => a.group === 'Unit/Model')).toHaveLength(15);
  });

  it('says what happens to the units aboard a destroyed TRANSPORT', () => {
    const found = searchReferenceEntries(allEntries(sections), 'emergency disembark');
    expect(found.map((item) => item.id)).toEqual(['destroyed-transport']);
    expect(found[0].citation).toContain('18.05');
  });

  it('cites a section on every entry', () => {
    for (const { citation } of allEntries(sections)) {
      expect(citation).toMatch(/^Core Rules v1\.7 §\d\d\.\d\d/);
    }
  });
});

describe('searchReferenceEntries', () => {
  const entries: ReferenceEntry[] = [
    { id: 'a', heading: '[ASSAULT]', body: 'Shoot after advancing.' },
    { id: 'b', heading: 'Stealth', body: 'Cover.', bullets: ['Ranged only'] },
    { id: 'c', heading: 'Smoke', body: 'Beside an [assault] unit.' },
  ];
  const ids = (query: string) => searchReferenceEntries(entries, query).map((e) => e.id);

  it('ignores case', () => {
    expect(ids('STEALTH')).toEqual(['b']);
  });

  it('ignores surrounding spaces', () => {
    expect(ids('  stealth ')).toEqual(['b']);
  });

  it('reads brackets literally', () => {
    expect(ids('[ASSAULT]')).toEqual(['a', 'c']);
    expect(ids('[')).toEqual(['a', 'c']);
  });

  it('looks in bodies and bullets', () => {
    expect(ids('advancing')).toEqual(['a']);
    expect(ids('ranged')).toEqual(['b']);
  });

  it('gives nothing for no match', () => {
    expect(ids('torrent')).toEqual([]);
  });

  it('gives everything for an empty or blank search', () => {
    expect(ids('')).toEqual(['a', 'b', 'c']);
    expect(ids('   ')).toEqual(['a', 'b', 'c']);
  });

  it('searches stratagems across heading, body, bullets, timing, and "<n> CP"', () => {
    const stratagems: StratagemEntry[] = [
      {
        id: 's1',
        heading: 'Overwatch Fire',
        body: 'React to movement.',
        bullets: ['Hits on unmodified 6s'],
        cpCost: 1,
        timing: 'Opponent Movement phase',
        phases: ['Movement'],
        turn: 'enemy',
      },
      {
        id: 's2',
        heading: 'Counter-Strike',
        body: 'Fight next.',
        bullets: ['Select an eligible unit'],
        cpCost: 2,
        timing: 'Fight phase after enemy attack',
        phases: ['Fight'],
        turn: 'enemy',
      },
    ];
    const matchIds = (query: string) =>
      searchReferenceEntries(stratagems, query).map((entry) => entry.id);

    expect(matchIds('overwatch')).toEqual(['s1']);
    expect(matchIds('react to')).toEqual(['s1']);
    expect(matchIds('unmodified')).toEqual(['s1']);
    expect(matchIds('opponent movement')).toEqual(['s1']);
    expect(matchIds('1 CP')).toEqual(['s1']);
    expect(matchIds('2 CP')).toEqual(['s2']);
    expect(matchIds('2 cp')).toEqual(['s2']);
    expect(matchIds('after enemy attack')).toEqual(['s2']);
    expect(matchIds('3 CP')).toEqual([]);
  });
});

describe('spelling in reference guides', () => {
  const allText = (sections: ReferenceSection[]): string =>
    sections
      .flatMap((section) => [
        section.title,
        ...(section.footnote === undefined ? [] : [section.footnote]),
        ...section.entries.flatMap((entry) => [
          entry.heading,
          entry.body,
          ...(entry.bullets ?? []),
          ...('timing' in entry && typeof entry.timing === 'string' ? [entry.timing] : []),
        ]),
      ])
      .join('\n');

  it('does not contain "Munitorium" in either guide and spells "Munitorum" in 11th', () => {
    for (const edition of EDITIONS) {
      expect(allText(getReferenceGuide(edition).sections)).not.toContain('Munitorium');
    }
    expect(allText(getReferenceGuide('11th').sections)).toContain('Munitorum');
  });
});
