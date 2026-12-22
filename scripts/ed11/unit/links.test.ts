import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import { links, noteListingLinks, resolveTarget } from './links';
import type { GwUnit } from '../gwPage';
import { gwCard, officialUnit } from './unitFixture';

const unit = (id: string, faction: string, name = 'LAMP BEARERS') => ({
  ...officialUnit(),
  id,
  name,
  faction,
});

describe('resolveTarget', () => {
  const elsewhere = unit('n', 'necrons');
  const marine = unit('s', 'space-marines');

  it('looks among Space Marines for a chapter only', () => {
    const all = [elsewhere, marine];
    expect(resolveTarget('Lamp Bearers', 'black-templars', all)?.id).toBe('s');
    expect(resolveTarget('Lamp Bearers', 'orks', all)).toBeNull();
  });

  it('takes a single unit of the name from anywhere, else none', () => {
    const other = unit('o', 'necrons', 'MOTH');
    expect(resolveTarget('Lamp Bearers', 'black-templars', [other, elsewhere])?.id).toBe('n');
    expect(resolveTarget('Lamp Bearers', 'orks', [other])).toBeNull();
  });
});

describe('links', () => {
  const own = unit('o', 'orks');
  const card = gwCard({ leader: ['LAMP BEARERS'] });

  it('uses the slug index, else the slug of the name, and notes nothing for its own faction', () => {
    const findings = new Findings();
    const target = (slugs: Map<string, string>) =>
      links('leader', card, 'orks', [own], slugs, findings)[0].targetId;
    expect(target(new Map([['o', 'lamp-bearers-2']]))).toBe('lamp-bearers-2');
    expect(target(new Map())).toBe('lamp-bearers');
    expect(findings.list).toEqual([]);
  });
});

describe('resolveTarget among several units of a name', () => {
  const current = unit('a', 'orks');
  const old = { ...unit('b', 'orks'), legends: true };

  it('keeps those that are not Legends, and takes only a single one', () => {
    expect(resolveTarget('Lamp Bearers', 'orks', [current, old])?.id).toBe('a');
    expect(resolveTarget('Lamp Bearers', 'orks', [current, unit('c', 'orks'), old])).toBeNull();
    expect(resolveTarget('Lamp Bearers', 'orks', [old, { ...old, id: 'd' }])).toBeNull();
    expect(resolveTarget('Lamp Bearers', 'orks', [old])?.id).toBe('b');
  });

  it('does not look further when the first step finds only Legends units', () => {
    const marine = unit('s', 'space-marines');
    const own = { ...unit('t', 'black-templars'), legends: true };
    expect(resolveTarget('Lamp Bearers', 'black-templars', [own, marine])?.id).toBe('t');
  });
});

describe('noteListingLinks', () => {
  const notes = (...cards: GwUnit[]) => {
    const findings = new Findings();
    noteListingLinks(cards, findings);
    return findings.list.map((f) => `${f.path}: ${f.detail}`);
  };
  const main = gwCard({ leader: ['LAMP BEARERS', 'MOTH'], support: ['KITE'] });

  it('notes a list that differs, naming the page', () => {
    const other = gwCard({
      page: 'necrons',
      section: 'Allies',
      leader: ['MOTH'],
      support: ['KITE'],
    });
    expect(notes(main, other)).toEqual([
      'leader: the list on the necrons page (Allies) differs from the main card\u2019s'.replace(
        '\u2019',
        "'"
      ),
    ]);
    expect(notes(main, gwCard({ page: 'necrons', leader: main.leader }))).toHaveLength(1);
  });

  it('notes nothing for the same names in another order, or a single card', () => {
    expect(notes(main, gwCard({ leader: ['MOTH', 'LAMP BEARERS'], support: ['KITE'] }))).toEqual(
      []
    );
    expect(notes(main)).toEqual([]);
  });
});

describe('noteListingLinks and a repeated name', () => {
  it('compares which names a list holds, not how often', () => {
    const findings = new Findings();
    noteListingLinks(
      [gwCard({ leader: ['Keeper'] }), gwCard({ page: 'other', leader: ['Keeper', 'KEEPER'] })],
      findings
    );
    expect(findings.list).toEqual([]);
  });
});
