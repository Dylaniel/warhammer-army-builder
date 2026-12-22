import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import { voteKeywords } from './lists';
import type { Sheet } from './sheet';

const sheet = (source: Sheet['source'], keywords: string[]): Sheet => ({
  source,
  name: 'Keeper Watch',
  statlines: [],
  weapons: [],
  models: [],
  keywords,
  factionKeywords: [],
  abilities: [],
  options: [],
  loadout: [],
});

const vote = (...sheets: Sheet[]) => {
  const findings = new Findings();
  return { out: voteKeywords(sheets, 'keywords', findings), findings: findings.list };
};

describe('voteKeywords', () => {
  it('keeps what most list, drops what most lack and leaves a tie unresolved', () => {
    const three = vote(
      sheet('gdc', ['Lamp', 'Moth']),
      sheet('wahapedia', ['lamp']),
      sheet('kdc', ['LAMP'])
    );
    expect(three.out).toEqual({ agreed: ['Lamp'], unresolved: [] });
    const two = vote(sheet('gdc', ['Kite', 'Moth']), sheet('wahapedia', ['Kite']));
    expect(two.out).toEqual({ agreed: ['Kite'], unresolved: ['Moth'] });
  });

  it('treats a source with no readable keyword as silent', () => {
    const { out, findings } = vote(
      sheet('gdc', ['Lamp']),
      sheet('wahapedia', ['Lamp']),
      sheet('kdc', ['', ' '])
    );
    expect(out).toEqual({ agreed: ['Lamp'], unresolved: [] });
    expect(findings).toEqual([]);
  });

  it('reports a unit no source lists any for', () => {
    const { out, findings } = vote(sheet('gdc', []), sheet('wahapedia', ['']));
    expect(out).toEqual({ agreed: [], unresolved: [] });
    expect(findings.map((f) => `${f.category}:${f.kind}`)).toEqual(['gap:no-keywords']);
  });
});
