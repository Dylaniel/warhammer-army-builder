// What the three source readers make of the marks and fields the rules are about.

import { describe, expect, it } from 'vitest';
import { gdcSheet } from './fromGdc';
import { kdcSheet } from './fromKdc';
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
