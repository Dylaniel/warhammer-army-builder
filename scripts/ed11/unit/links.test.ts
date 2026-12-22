import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import { links, resolveTarget } from './links';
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
