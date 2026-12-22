import { describe, expect, it } from 'vitest';
import { parseGwPage } from './gwPage';
import { collectOfficial } from './official';
import { costBlock, pageHtml, unitCard } from './pageFixture';
import type { PageSpec } from './pageFixture';

const card = (id: string, name: string, points: number, key = 'k'): unknown =>
  unitCard(id, name, costBlock('YOUR UNIT COSTS', [['1 model', `${points} pts`]], key));
const page = (slug: string, spec: PageSpec): ReturnType<typeof parseGwPage> =>
  parseGwPage(pageHtml(spec), slug);

describe('collectOfficial', () => {
  it('gives the shared unit to Space Marines, once, and keeps every listing', () => {
    const data = collectOfficial([
      page('black-templars', {
        units: [card('id-own', 'Own Knight', 20)],
        // Render keys differ between pages; only prices must agree.
        sections: [['SPACE MARINES', [card('id-shared', 'Shared Tank', 30, 'other')]]],
      }),
      page('space-marines', { units: [card('id-shared', 'Shared Tank', 30)] }),
    ]);
    expect(data.problems).toEqual([]);
    expect(data.units.map((u) => [u.faction, u.id, u.listings.map((l) => l.page)])).toEqual([
      ['black-templars', 'id-own', ['black-templars']],
      ['space-marines', 'id-shared', ['space-marines', 'black-templars']],
    ]);
  });

  it('reports a shared section that differs in price or is not on the Space Marines page', () => {
    const data = collectOfficial([
      page('black-templars', {
        sections: [
          [
            'SPACE MARINES',
            [card('id-shared', 'Shared Tank', 35), card('id-lost', 'Lost Bike', 5)],
          ],
        ],
      }),
      page('space-marines', { units: [card('id-shared', 'Shared Tank', 30)] }),
    ]);
    expect(data.problems.map((p) => p.message)).toEqual([
      'Shared Tank (id-shared) is priced differently here and on space-marines',
      'Lost Bike (id-lost) is in the shared section but not on the Space Marines page',
    ]);
  });

  it('lists a unit priced differently in two sections, its own section first', () => {
    const data = collectOfficial([
      page('imperial-agents', {
        units: [card('id-a', 'Hired Blade', 40)],
        sections: [['ALLIES', [card('id-a', 'Hired Blade', 50)]]],
      }),
    ]);
    expect(data.units).toHaveLength(1);
    expect(data.units[0].listings.map((l) => l.section)).toEqual(['', 'ALLIES']);
    expect(data.sectionPrices).toEqual([
      { id: 'id-a', name: 'Hired Blade', page: 'imperial-agents', sections: ['', 'ALLIES'] },
    ]);
  });
});
