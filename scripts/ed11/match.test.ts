import { describe, expect, it } from 'vitest';
import type { Alias } from './aliases';
import { matchUnits } from './match';
import type { OfficialUnit } from './official';
import { normaliseName } from './text';
import type { OtherSource, SourceRecordRef } from './types';

const official = (id: string, faction: string, name: string, legends = false): OfficialUnit => ({
  id,
  name,
  faction,
  legends,
  listings: [],
});

const record = (
  source: OtherSource,
  ref: string,
  faction: string,
  name: string,
  officialIds: string[] = []
): SourceRecordRef => ({ source, ref, name, faction, filedUnder: faction, officialIds });

const none = { kdc: [], gdc: [], wahapedia: [] };

describe('normaliseName', () => {
  it('ignores case, accents, apostrophes and punctuation', () => {
    expect(normaliseName('THE LAMP\u2019S GRAV\u2011WÂRDEN')).toBe(
      normaliseName("the Lamps' Grav-Warden")
    );
  });
});

describe('matchUnits', () => {
  it('matches 40kdc by official id alone, whatever the record is called', () => {
    const result = matchUnits(
      [official('o1', 'orks', 'Lamp Wardens'), official('o2', 'orks', 'Moth Rider')],
      {
        ...none,
        kdc: [
          record('kdc', 'k/renamed', 'orks', 'Other Name', ['o1']),
          record('kdc', 'k/moth', 'orks', 'Moth Rider', ['zz']),
        ],
      },
      []
    );
    expect(result.units[0].matches.kdc).toMatchObject({ status: 'matched', refs: ['k/renamed'] });
    expect(result.units[1].matches.kdc).toMatchObject({ status: 'unmatched', refs: [] });
    expect(result.units[1].matches.kdc.reason).toBe(
      'no record carries its official id; a record of this name is filed under orks'
    );
    expect(result.unmatchedRecords.kdc.map((u) => [u.record.ref, u.reason])).toEqual([
      ['k/moth', 'no official unit has an id it carries; an official unit has this name'],
    ]);
  });

  it('matches the others by faction and name, and lists what matches nothing', () => {
    const result = matchUnits(
      [official('o1', 'orks', 'LAMP WARDENS'), official('o2', 'orks', 'Old Beacon', true)],
      {
        ...none,
        gdc: [
          record('gdc', 'orks:1', 'orks', 'Lamp Wardens'),
          record('gdc', 'necrons:2', 'necrons', 'Old Beacon'),
        ],
      },
      []
    );
    expect(result.units[0].matches.gdc).toMatchObject({ status: 'matched', refs: ['orks:1'] });
    expect(result.units[1].matches.gdc.reason).toBe(
      'Legends unit; no record of this name in the faction; a record of this name is filed under necrons'
    );
    expect(result.unmatchedRecords.gdc.map((u) => u.record.ref)).toEqual(['necrons:2']);
  });

  it('pairs each chapter version of a shared unit with the version for that faction', () => {
    const result = matchUnits(
      [official('bt', 'black-templars', 'Glow Tank'), official('sm', 'space-marines', 'Glow Tank')],
      {
        ...none,
        gdc: [
          record('gdc', 'sm:1', 'space-marines', 'Glow Tank'),
          record('gdc', 'bt:1', 'black-templars', 'Glow Tank'),
        ],
      },
      []
    );
    expect(result.units.map((u) => u.matches.gdc.refs)).toEqual([['bt:1'], ['sm:1']]);
  });

  it('never gives a chapter version the shared record when Space Marines have the unit too', () => {
    const result = matchUnits(
      [official('bt', 'black-templars', 'Glow Tank'), official('sm', 'space-marines', 'Glow Tank')],
      { ...none, gdc: [record('gdc', 'sm:1', 'space-marines', 'Glow Tank')] },
      []
    );
    expect(result.units.map((u) => u.matches.gdc.status)).toEqual(['unmatched', 'matched']);
  });

  it('lets a chapter unit with no shared namesake take a record filed under Space Marines', () => {
    const result = matchUnits(
      [official('bt', 'black-templars', 'Lone Knight')],
      { ...none, wahapedia: [record('wahapedia', '7', 'space-marines', 'Lone Knight')] },
      []
    );
    expect(result.units[0].matches.wahapedia).toMatchObject({ status: 'matched', refs: ['7'] });
  });

  it('takes a chapter\u2019s own record before a shared one Space Marines have no unit for', () => {
    const result = matchUnits(
      [official('bt', 'black-templars', 'Lone Knight')],
      {
        ...none,
        gdc: [
          record('gdc', 'sm:1', 'space-marines', 'Lone Knight'),
          record('gdc', 'bt:1', 'black-templars', 'Lone Knight'),
        ],
      },
      []
    );
    expect(result.units[0].matches.gdc).toMatchObject({ status: 'matched', refs: ['bt:1'] });
  });

  it('calls two records for one unit, or one record for two units, ambiguous', () => {
    const two = matchUnits(
      [official('o1', 'orks', 'Lamp Wardens')],
      {
        ...none,
        gdc: [
          record('gdc', 'a', 'orks', 'Lamp Wardens'),
          record('gdc', 'b', 'orks', 'Lamp-Wardens'),
        ],
      },
      []
    );
    expect(two.units[0].matches.gdc).toMatchObject({ status: 'ambiguous', refs: ['a', 'b'] });
    expect(two.unmatchedRecords.gdc).toEqual([]);

    const shared = matchUnits(
      [official('o1', 'orks', 'Lamp Wardens'), official('o2', 'orks', 'Lamp Wardens', true)],
      { ...none, gdc: [record('gdc', 'a', 'orks', 'Lamp Wardens')] },
      []
    );
    expect(shared.units.map((u) => u.matches.gdc.status)).toEqual(['ambiguous', 'ambiguous']);
  });

  it('uses an alias only for its own source and faction, and reports unused ones', () => {
    const alias: Alias = {
      faction: 'orks',
      source: 'wahapedia',
      official: 'LAMP WARDENS',
      sourceName: 'Lamp Warden',
      reason: 'singular',
    };
    const unused: Alias = { ...alias, faction: 'necrons' };
    const result = matchUnits(
      [official('o1', 'orks', 'Lamp Wardens')],
      {
        ...none,
        gdc: [record('gdc', 'g', 'orks', 'Lamp Warden')],
        wahapedia: [record('wahapedia', 'w', 'orks', 'Lamp Warden')],
      },
      [alias, unused]
    );
    expect(result.units[0].matches.wahapedia).toMatchObject({
      status: 'matched',
      refs: ['w'],
      alias: true,
    });
    expect(result.units[0].matches.gdc.status).toBe('unmatched');
    expect(result.aliasesUsed).toEqual([alias]);
    expect(result.unusedAliases).toEqual([unused]);
  });

  it('says when a source lacks the faction altogether', () => {
    const result = matchUnits([official('o1', 'chaos-titan-legions', 'Tall Engine')], none, []);
    expect(result.units[0].matches.gdc.reason).toBe('the source does not have this faction');
  });
});

describe('one 40kdc record for two official units', () => {
  const both = [
    official('o1', 'space-marines', 'Lamp Elder'),
    official('o2', 'space-wolves', 'Lamp Elder'),
  ];
  const match = (units: OfficialUnit[], chapters: string[]) => {
    const shared = {
      ...record('kdc', 'k/elder', 'space-marines', 'Lamp Elder', ['o1', 'o2']),
      chapters,
    };
    const result = matchUnits(units, { ...none, kdc: [shared] }, []);
    return { result, kdc: result.units.map((u) => u.matches.kdc) };
  };

  it('is used for the unit of the chapter it names', () => {
    const { kdc, result } = match(both, ['space-wolves']);
    expect(kdc.map((m) => m.status)).toEqual(['unmatched', 'matched']);
    expect(kdc[0].notUsed).toBe('k/elder describes the space-wolves unit "Lamp Elder"');
    expect(kdc[1].notUsed).toBeUndefined();
    expect(result.unmatchedRecords.kdc).toEqual([]);
    expect(result.notes[0].message).toContain('is used for Lamp Elder (space-wolves) only');
  });

  it('is used for the unit that is not a chapter’s when it names none', () => {
    expect(match(both, []).kdc.map((m) => m.status)).toEqual(['matched', 'unmatched']);
  });

  it('is used for neither when the keywords single out none', () => {
    const elsewhere = [
      official('o1', 'orks', 'Lamp Elder'),
      official('o2', 'necrons', 'Lamp Elder'),
    ];
    for (const [units, chapters] of [
      [elsewhere, []],
      [both, ['black-templars']],
    ] as const) {
      const { kdc, result } = match([...units], [...chapters]);
      expect(kdc.map((m) => [m.status, m.notUsed !== undefined])).toEqual([
        ['unmatched', true],
        ['unmatched', true],
      ]);
      expect(result.unmatchedRecords.kdc.map((u) => u.record.ref)).toEqual(['k/elder']);
    }
  });

  it('leaves a record with one official id to that unit, whatever its keywords', () => {
    const lone = { ...record('kdc', 'k/lone', 'orks', 'Moth', ['o1']), chapters: ['space-wolves'] };
    const result = matchUnits([official('o1', 'orks', 'Moth')], { ...none, kdc: [lone] }, []);
    expect(result.units[0].matches.kdc.status).toBe('matched');
  });
});
