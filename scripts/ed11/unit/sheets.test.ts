// What the three source readers make of the marks and fields the rules are about.

import { describe, expect, it } from 'vitest';
import { gdcSheet } from './fromGdc';
import { kdcCount, kdcSheet } from './fromKdc';
import { wahaSheet } from './fromWaha';
import { gdcUnit, kdcUnit, wahaUnit } from './unitFixture';

const marked = 'Keeper - EPIC HERO*';
const none = (): void => undefined;

describe('model and statline names', () => {
  it('are cleaned in every source, and movement keeps its "+"', () => {
    const stats = { name: marked, m: '20+"', t: '3' };
    const gdc = gdcSheet(gdcUnit({ stats: [stats], composition: [`1 ${marked}`] }), none);
    const waha = wahaUnit();
    const wahapedia = wahaSheet({
      ...waha,
      models: [{ name: marked, M: '20+"' }],
      composition: [{ description: `1 ${marked}` }],
    });
    const kdc = kdcSheet(
      kdcUnit({
        profiles: [{ name: marked, M: '20+' }],
        compositions: [{ models: [{ name: marked, min: 1, max: 1 }] }],
      }),
      none
    );
    for (const sheet of [gdc, wahapedia, kdc]) {
      expect(sheet.statlines.map((s) => [s.name, s.stats.movement])).toEqual([['Keeper', '20+']]);
      expect(sheet.models.map((m) => m.name)).toEqual(['Keeper']);
    }
  });
});

describe('a 40kdc model count', () => {
  it('is a finite number, or a string that is one, 0 included', () => {
    expect([0, 3, '0', '3', ' 3 '].map(kdcCount)).toEqual([0, 3, 0, 3, 3]);
  });

  it('is unknown for anything else, and never 0', () => {
    const odd = [null, undefined, '', ' ', 'two', 'Infinity', NaN, Infinity];
    for (const value of [...odd, true, false, [], [3], {}])
      expect(kdcCount(value), JSON.stringify(value)).toBeNull();
  });
});

describe('text fields', () => {
  it('takes "None." for no option sentence', () => {
    expect(gdcSheet(gdcUnit({ wargear: ['None.'] }), none).options).toEqual([]);
    const waha = wahaUnit({ options: [{ description: 'None.' }] });
    expect(wahaSheet(waha).options).toEqual([]);
  });

  it('trims a rating parameter, and drops one that is only spaces', () => {
    const value = (parameter: string) => {
      const row = { type: 'Core', name: 'Glow', description: 'x', parameter };
      return wahaSheet(wahaUnit({ abilities: [{ row, ability: null }] })).abilities[0].value;
    };
    expect(value(' 6" ')).toBe('6"');
    expect(value('  ')).toBeUndefined();
  });
});

describe('composition lines in the loadout', () => {
  const equipped = 'Every Keeper is equipped with: 1 Staff.';
  const footnote = '**Only with a full watch.*';

  it('are read with those of the composition, footnotes kept', () => {
    const gdc = gdcSheet(
      gdcUnit({
        composition: ['1 Warden'],
        loadout: `\u25a0 **2-4 Keepers**\n${footnote}\n**Every Keeper is equipped with:** 1 Staff.`,
      }),
      none
    );
    const waha = wahaUnit({ composition: [{ description: '1 Warden' }] });
    const wahapedia = wahaSheet({
      ...waha,
      sheet: { ...waha.sheet, loadout: `2-4 Keepers<br>${footnote}<br>${equipped}` },
    });
    for (const sheet of [gdc, wahapedia]) {
      expect(sheet.models.map((m) => `${m.min}-${m.max} ${m.name}`)).toEqual([
        '1-1 Warden',
        '2-4 Keepers',
      ]);
      expect(sheet.unread).toEqual([footnote]);
      expect(sheet.loadout).toEqual([equipped]);
    }
  });

  it('are not read again where they repeat the composition', () => {
    const gdc = gdcSheet(gdcUnit({ composition: ['2 Keepers'], loadout: '2 Keepers' }), none);
    const waha = wahaUnit({ composition: [{ description: '2 Keepers' }] });
    const wahapedia = wahaSheet({ ...waha, sheet: { ...waha.sheet, loadout: '2 Keepers' } });
    for (const sheet of [gdc, wahapedia]) expect(sheet.models.map((m) => m.max)).toEqual([2]);
  });
});

describe('printed option sentences', () => {
  const printed = 'A Staff can be replaced with 1 Wand.**';

  it('lose markup and doubled spaces, and keep their footnote marks', () => {
    const gdc = gdcSheet(
      gdcUnit({ wargear: [' A <b>Staff</b> can be  replaced with 1 Wand.** '] }),
      none
    );
    const waha = wahaSheet(
      wahaUnit({ options: [{ description: 'A Staff can be  replaced with 1 <b>Wand</b>.**' }] })
    );
    expect(gdc.options).toEqual([printed]);
    expect(waha.options).toEqual([printed]);
  });

  it('are listed once when only their spaces differ', () => {
    const twice = ['A Staff can be replaced with 1 Wand.', 'A Staff can be  replaced with 1 Wand.'];
    const gdc = gdcSheet(gdcUnit({ wargear: twice }), none);
    const waha = wahaUnit({ options: twice.map((description) => ({ description })) });
    expect(gdc.options).toEqual([twice[0]]);
    expect(wahaSheet(waha).options).toEqual([twice[0]]);
  });

  it('keep a Wahapedia list in one sentence', () => {
    const list = 'Pick one:<ul><li>1 Wand</li><li>1 Hook</li></ul>';
    const waha = wahaSheet(wahaUnit({ options: [{ description: list }] }));
    expect(waha.options).toEqual(['Pick one: \u25ab 1 Wand \u25ab 1 Hook']);
  });
});

describe('a roll to hit of "N/A"', () => {
  it('is "-" in both text sources', () => {
    const profile = { name: 'Staff', range: '9"', skill: 'N/A', attacks: '1' };
    const gdc = gdcSheet(gdcUnit({ rangedWeapons: [{ profiles: [profile] }] }), none);
    const waha = wahaSheet(
      wahaUnit({ wargear: [{ name: 'Staff', type: 'Ranged', BS_WS: 'n/a', description: '' }] })
    );
    expect(gdc.weapons[0].values.skill).toBe('-');
    expect(waha.weapons[0].values.skill).toBe('-');
  });
});

describe('a Wahapedia ability type', () => {
  it('is read by its leading word, and is "special" when the word is not a type', () => {
    const type = (written: string) => {
      const row = { type: written, name: 'Glow', description: 'x' };
      return wahaSheet(wahaUnit({ abilities: [{ row, ability: null }] })).abilities[0].type;
    };
    expect(['Damaged (side)', 'Psychic', 'Wargear profile'].map(type)).toEqual([
      'damaged',
      'special',
      'wargear',
    ]);
  });
});

describe('starting equipment sentences', () => {
  it('are listed once, and a numbered list ends their lines too', () => {
    const sentence = 'Every Keeper is equipped with: 1 Staff.';
    const waha = wahaUnit();
    const sheet = { ...waha.sheet, loadout: `<ol><li>${sentence}</li></ol>${sentence}` };
    expect(wahaSheet({ ...waha, sheet }).loadout).toEqual([sentence]);
  });
});
