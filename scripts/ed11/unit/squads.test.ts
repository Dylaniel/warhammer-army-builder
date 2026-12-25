import { describe, expect, it } from 'vitest';
import { Findings } from './findings';
import type { ModelType } from './models';
import { officialMinimums, parseSquad, squadSizes } from './squads';
import type { GwUnit } from '../gwPage';
import { gwCard } from './unitFixture';

const model = (id: string, min: number | null, max: number | null): ModelType => ({
  id,
  name: id,
  min,
  max,
  statlineId: null,
  keys: [id],
  names: {},
});

describe('parseSquad "N models"', () => {
  it('gives all of them to a lone model type', () => {
    expect(parseSquad('7 models', [model('keeper', null, null)])).toEqual({ keeper: 7 });
    expect(parseSquad('1 model', [model('keeper', 1, 1)])).toEqual({ keeper: 1 });
  });

  it('takes the fixed leader first and gives the rest to the one ranged type', () => {
    const models = [model('warden', 1, 1), model('keeper', 2, 4)];
    expect(parseSquad('5 models', models)).toEqual({ warden: 1, keeper: 4 });
    expect(parseSquad('3 models', models)).toEqual({ warden: 1, keeper: 2 });
  });

  it('handles several fixed types, with or without a ranged one', () => {
    const fixed = [model('warden', 1, 1), model('bearer', 2, 2)];
    expect(parseSquad('3 models', fixed)).toEqual({ warden: 1, bearer: 2 });
    expect(parseSquad('4 models', fixed)).toBeNull();
    expect(parseSquad('6 models', [...fixed, model('keeper', 2, 4)])).toEqual({
      warden: 1,
      bearer: 2,
      keeper: 3,
    });
  });

  it('refuses a rest outside the ranged type, two ranged types and an unknown bound', () => {
    const models = [model('warden', 1, 1), model('keeper', 2, 4)];
    expect(parseSquad('2 models', models)).toBeNull();
    expect(parseSquad('6 models', models)).toBeNull();
    expect(parseSquad('5 models', [model('bearer', 1, 6), model('keeper', 2, 4)])).toBeNull();
    expect(parseSquad('5 models', [model('warden', 1, 1), model('keeper', 2, null)])).toBeNull();
  });

  it('refuses a ranged type whose minimum is unknown', () => {
    const models = [model('warden', 1, 1), model('keeper', null, 4)];
    expect(parseSquad('5 models', models)).toBeNull();
  });

  it('records a split that cannot be decided as a gap', () => {
    const findings = new Findings();
    const card = gwCard({
      costBlocks: [
        {
          key: 'a',
          heading: 'ANY',
          copies: null,
          lines: [{ key: 'l', squad: '5 models', points: 10, change: null, price: '10 pts' }],
        },
      ],
    });
    const sizes = squadSizes(card, [model('bearer', 1, 6), model('keeper', 2, 4)], findings);
    expect(sizes).toEqual([{ printed: '5 models', composition: null }]);
    expect(findings.list.map((f) => [f.category, f.kind, f.path])).toEqual([
      ['gap', 'squad-composition', 'squadSizes[0].composition'],
    ]);
  });
});

describe('parseSquad named models', () => {
  const models = [model('warden', 1, 1), model('keeper', 2, 4)];

  it('refuses an uncounted part, an unknown name and a name given twice', () => {
    expect(parseSquad('2 Keepers, friends', models)).toBeNull();
    expect(parseSquad('1 Warden, 2 Moths', models)).toBeNull();
    expect(parseSquad('2 Keepers and 1 Keeper', models)).toBeNull();
  });

  it('refuses "N models" when a maximum is unknown, even with nothing left over', () => {
    const open = [model('warden', 1, 1), model('keeper', 0, null)];
    expect(parseSquad('1 model', open)).toBeNull();
  });
});

type Line = GwUnit['costBlocks'][number]['lines'][number];

const line = (squad: string, points: number | null = 10): Line => ({
  key: squad,
  squad,
  points,
  change: null,
  price: 'free?',
});

const card = (lines: Line[], copies: { from: number; to: number | null } | null = null) =>
  gwCard({ costBlocks: [{ key: 'a', heading: 'ANY', copies, lines }] });

const kinds = (findings: Findings) => findings.list.map((f) => `${f.kind} ${f.path}`);

describe('squadSizes outside the composition', () => {
  const notes = (printed: string, models: ModelType[]) => {
    const findings = new Findings();
    squadSizes(card([line(printed)]), models, findings);
    return findings.list.map((f) => f.detail);
  };
  const keeper = [model('keeper', 2, 4)];

  it('notes a count below the minimum or above the maximum, but not at either', () => {
    expect(notes('1 keeper', keeper)).toEqual([
      'official squad "1 keeper" has 1 of keeper, whose composition says 2-4',
    ]);
    expect(notes('5 keepers', keeper)).toHaveLength(1);
    expect(notes('2 keepers', keeper)).toEqual([]);
    expect(notes('4 keepers', keeper)).toEqual([]);
  });

  it('counts a model the squad leaves out as none, and skips unknown bounds', () => {
    const models = [model('warden', 1, 1), model('keeper', 2, 4)];
    expect(notes('2 keepers', models)).toEqual([
      'official squad "2 keepers" has 0 of warden, whose composition says 1-1',
    ]);
    expect(notes('2 wardens, 2 keepers', [model('warden', null, 1), ...keeper])).toEqual([]);
    expect(notes('2 keepers', [model('warden', 1, null), ...keeper])).toEqual([]);
  });
});

describe('parseSquad over several ranged types', () => {
  it('splits when exactly one choice of counts adds up', () => {
    const models = [model('warden', 1, 2), model('keeper', 9, 18)];
    expect(parseSquad('10 models', models)).toEqual({ warden: 1, keeper: 9 });
    expect(parseSquad('20 models', models)).toEqual({ warden: 2, keeper: 18 });
    expect(parseSquad('11 models', models)).toBeNull();
    expect(parseSquad('9 models', models)).toBeNull();
    expect(parseSquad('21 models', models)).toBeNull();
  });

  it('lists a type that gets none', () => {
    const models = [model('warden', 0, 1), model('keeper', 5, 5), model('bearer', 0, 0)];
    expect(parseSquad('5 models', models)).toEqual({ warden: 0, keeper: 5, bearer: 0 });
  });

  it('finds no choice for a type whose minimum is above its maximum', () => {
    expect(parseSquad('3 models', [model('warden', 1, 1), model('keeper', 3, 2)])).toBeNull();
  });
});

describe('parseSquad names', () => {
  it('reads "wolves" and "men" as their singulars', () => {
    const models = [model('lamp wolf', 1, 6), model('lamp man', 1, 6)];
    expect(parseSquad('3 Lamp Wolves, 2 Lamp Men', models)).toEqual({
      'lamp wolf': 3,
      'lamp man': 2,
    });
  });

  it('cannot tell which of two rows of one name is meant', () => {
    const rows = [model('keeper', 1, 1), { ...model('keeper-2', 1, 1), keys: ['keeper'] }];
    expect(parseSquad('2 Keepers', rows)).toBeNull();
  });
});

describe('officialMinimums', () => {
  const run = (squads: string[], rulings = new Map<string, unknown>()) => {
    const models = [
      { ...model('warden', 1, 1), mins: { gdc: '1', kdc: '1' } },
      model('keeper', 2, 4),
    ];
    const findings = new Findings(rulings);
    findings.settle('model-count', 'models[warden].min', { gdc: '1', kdc: '2' });
    officialMinimums(card(squads.map((s) => line(s))), models, findings);
    return { mins: models.map((m) => m.min), findings: findings.list };
  };

  it('gives a model that a squad naming its models leaves out a minimum of 0', () => {
    const { mins, findings } = run(['2 keepers', '1 warden, 4 keepers']);
    expect(mins).toEqual([0, 2]);
    // The vote could not settle it, so its gap goes and the disagreement says what is used.
    expect(findings.map((f) => `${f.category} ${f.kind}`)).toEqual([
      'disagreement model-count',
      'note min-from-official',
    ]);
    expect(findings[0].result).toBe('0');
    expect(findings[0].odd).toBeUndefined();
    expect(findings[1].detail).toBe(
      'the official squad "2 keepers" has none of warden; as a minimum the sources gave: ' +
        '40kdc 1, game-datacards 1'
    );
  });

  it('leaves the minimum for "N models", an unread name, an extra cost or a ruling', () => {
    expect(run(['4 models']).mins).toEqual([1, 2]);
    expect(run(['2 keepers, 1 moth']).mins).toEqual([1, 2]);
    expect(run(['+ 2 keepers', '1 warden, 4 keepers']).mins).toEqual([1, 2]);
    const findings = new Findings(new Map([['models[warden].min', '1']]));
    findings.ruling('models[warden].min');
    const models = [model('warden', 1, 1), model('keeper', 2, 4)];
    officialMinimums(card([line('2 keepers')]), models, findings);
    expect(models[0].min).toBe(1);
  });
});

describe('squadSizes and the cap on a squad', () => {
  const run = (squads: string[], cap: number | null) => {
    const findings = new Findings();
    const out = squadSizes(
      card(squads.map((s) => line(s))),
      [model('keeper', 2, 9)],
      findings,
      cap
    );
    return { out, notes: findings.list.filter((f) => f.category === 'note') };
  };

  it('leaves an extra cost out of the squads', () => {
    expect(run(['2 keepers', '+ 1 keeper'], null).out.map((s) => s.printed)).toEqual(['2 keepers']);
  });

  it('notes a squad larger than the cap, but not one at it', () => {
    expect(run(['4 keepers'], 4).notes).toEqual([]);
    expect(run(['5 keepers'], null).notes).toEqual([]);
    expect(run(['5 keepers'], 4).notes.map((f) => f.detail)).toEqual([
      'official squad "5 keepers" has 5 models, and 40kdc allows at most 4 in all',
    ]);
    // Counted even when the squad's names cannot be told.
    expect(run(['3 moths, 2 kites'], 4).notes).toHaveLength(1);
    expect(run(['some moths'], 4).notes).toEqual([]);
  });
});

describe('a squad text with the common name of several rows', () => {
  const rows = [
    { ...model('warden', 0, 4), common: 'warden' },
    { ...model('warden-lamp', 0, 4), keys: ['warden lamp'], common: 'warden' },
  ];

  it('says nothing of which row is meant', () => {
    expect(parseSquad('4 Wardens', rows)).toBeNull();
    expect(parseSquad('1 Warden (lamp)', rows)).toEqual({ 'warden-lamp': 1 });
  });
});

describe('40kdc\u2019s cap on a squad', () => {
  it('is remarked on once for a unit, however many squads pass it', () => {
    const line = (squad: string) => ({ key: squad, squad, points: 10, change: null, price: '10' });
    const card = gwCard({
      costBlocks: [
        { key: 'a', heading: 'ANY', copies: null, lines: [line('5 models'), line('6 models')] },
      ],
    });
    const findings = new Findings();
    squadSizes(card, [model('keeper', 1, 9)], findings, 4);
    expect(findings.list.map((f) => [f.kind, f.path])).toEqual([
      ['squad-outside-composition', 'squadSizes[0].composition'],
    ]);
  });
});

describe('a squad text listed with "AND"', () => {
  const models = ['warden', 'keeper'].map((id) => model(id, 0, 9));
  const printed = '1 WARDEN AND 4 KEEPERS';

  it('names each of its models', () => {
    expect(parseSquad(printed, models)).toEqual({ warden: 1, keeper: 4 });
  });

  it('has a total where no model list splits it', () => {
    const card = gwCard({
      costBlocks: [
        { key: 'a', heading: 'ANY', lines: [{ squad: printed, points: 10 }] },
      ] as GwUnit['costBlocks'],
    });
    const findings = new Findings();
    squadSizes(card, [], findings, 4);
    expect(findings.list.map((f) => f.kind)).toContain('squad-outside-composition');
  });
});

describe('a squad text listed with ", and "', () => {
  it('has no empty part', () => {
    const models = ['warden', 'keeper', 'moth'].map((id) => model(id, 0, 9));
    const printed = '1 Warden, 4 Keepers, and 1 Moth';
    expect(parseSquad(printed, models)).toEqual({ warden: 1, keeper: 4, moth: 1 });
    const card = gwCard({
      costBlocks: [
        { key: 'a', heading: 'ANY', lines: [{ squad: printed, points: 10 }] },
      ] as GwUnit['costBlocks'],
    });
    // The total is counted also where no model list splits it, to compare with 40kdc's cap.
    const findings = new Findings();
    squadSizes(card, [], findings, 5);
    expect(findings.list.map((f) => f.kind)).toContain('squad-outside-composition');
  });
});
