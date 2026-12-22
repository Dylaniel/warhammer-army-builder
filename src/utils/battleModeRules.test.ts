import { describe, it, expect } from 'vitest';
import type { Army, DetachmentBonus, GamePhase, Unit } from '../types/army';
import { getBattleModeRules, type BattleModeRule } from './battleModeRules';

// Every name and text here is invented.
const unit = (name: string, extra: Partial<Unit> = {}): Unit => ({
  id: name,
  name,
  faction: 'Test Guild',
  role: 'TROOPS',
  basePoints: 0,
  stats: {
    movement: 0,
    toughness: 0,
    save: 0,
    wounds: 0,
    leadership: 0,
    objectiveControl: 0,
  },
  options: [],
  weapons: [],
  abilities: [],
  ...extra,
});

const army = (units: Unit[], extra: Partial<Army> = {}): Army => ({
  id: 'a',
  armyName: 'Test army',
  edition: '10th',
  faction: 'Test Guild',
  detachment: 'Bakers',
  points: 2000,
  characters: [],
  battleline: units,
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
  ...extra,
});

const bonus = (name: string, key: string, description = 'Sturdy boots.'): DetachmentBonus => ({
  validationKeys: [key],
  name,
  description,
  phase: [],
});

const names = (rules: BattleModeRule[]): string[] => rules.map((rule) => rule.ruleName);

const cooks = unit('Soup Cooks', {
  abilities: [
    { name: 'Ladle', description: 'In your Shooting phase, serve soup.' },
    { name: 'Apron', description: 'This crew has a stout apron.' },
    { name: 'Both', description: 'In your Shooting phase or the Fight phase, stir.' },
  ],
});

describe('getBattleModeRules by phase', () => {
  it('lists every rule for "All", in order, with nothing set aside', () => {
    const result = getBattleModeRules(army([cooks]), 'All');
    expect(names(result.forPhase)).toEqual(['Ladle', 'Apron', 'Both']);
    expect(result.noPhase).toEqual([]);
  });

  it('separates the rules for the phase from those with none', () => {
    const result = getBattleModeRules(army([cooks]), 'Shooting');
    expect(names(result.forPhase)).toEqual(['Ladle', 'Both']);
    expect(names(result.noPhase)).toEqual(['Apron']);
  });

  it('lists a rule of several phases in each, and keeps the no-phase group in every phase', () => {
    const result = getBattleModeRules(army([cooks]), 'Fight');
    expect(names(result.forPhase)).toEqual(['Both']);
    expect(names(result.noPhase)).toEqual(['Apron']);
    const charge = getBattleModeRules(army([cooks]), 'Charge');
    expect(charge.forPhase).toEqual([]);
    expect(names(charge.noPhase)).toEqual(['Apron']);
  });

  it('does not take a phase from words that only say how long something lasts', () => {
    const lamps = unit('Lamp Lighters', {
      abilities: [{ name: 'Glow', description: 'Glows until the end of the Fight phase.' }],
    });
    expect(names(getBattleModeRules(army([lamps]), 'Fight').noPhase)).toEqual(['Glow']);
  });

  it('treats "any phase" as no phase', () => {
    const bells = unit('Bell Ringers', {
      abilities: [{ name: 'Peal', description: 'At the start of any phase, ring.' }],
    });
    const result = getBattleModeRules(army([bells]), 'Command');
    expect(result.forPhase).toEqual([]);
    expect(names(result.noPhase)).toEqual(['Peal']);
  });

  it('lets an explicit phase win over the text', () => {
    const clerks = unit('Clerks', {
      abilities: [
        { name: 'Stamp', description: 'In your Shooting phase, stamp.', phase: ['Command'] },
      ],
    });
    expect(names(getBattleModeRules(army([clerks]), 'Command').forPhase)).toEqual(['Stamp']);
    expect(getBattleModeRules(army([clerks]), 'Shooting').forPhase).toEqual([]);
    expect(getBattleModeRules(army([clerks]), 'Shooting').noPhase).toEqual([]);
  });

  it('lets an explicit "Any" win over a phase in the text', () => {
    // The data can say "Any", which the `GamePhase` type leaves out.
    const any = ['Any'] as unknown as GamePhase[];
    const clerks = unit('Clerks', {
      abilities: [{ name: 'Seal', description: 'In your Shooting phase, seal.', phase: any }],
    });
    const result = getBattleModeRules(army([clerks]), 'Shooting');
    expect(result.forPhase).toEqual([]);
    expect(names(result.noPhase)).toEqual(['Seal']);
  });

  it('shows a string ability as one with no phase', () => {
    const porters = unit('Porters', { abilities: ['Heavy Lifting'] });
    const [rule] = getBattleModeRules(army([porters]), 'Movement').noPhase;
    expect(rule).toMatchObject({
      ruleName: 'Heavy Lifting',
      description: 'See datasheet for details.',
      phases: [],
    });
  });

  it('shows nothing for a unit whose datasheet is missing', () => {
    const stub = unit('Lost Crew', { abilities: ['Old'], missingDatasheet: true });
    const result = getBattleModeRules(army([stub]), 'All');
    expect(result.forPhase).toEqual([]);
  });
});

describe('getBattleModeRules detachment bonuses', () => {
  const smiths = unit('Smiths', {
    detachmentBonuses: [
      bonus('Anvil', 'Bakers', 'At the start of the Fight phase, strike.'),
      bonus('Bellows', 'Brewers'),
    ],
    weapons: [
      {
        name: 'Hammer',
        range: 0,
        id: 'hammer',
        type: 'Melee',
        attacks: 1,
        weaponSkill: 3,
        strength: 4,
        armourPenetration: 0,
        damage: 1,
        abilities: [],
        detachmentBonuses: [bonus('Temper', 'Bakers'), bonus('Quench', 'Brewers')],
      },
    ],
  });

  it('lists the unit and weapon bonuses of the army’s detachment', () => {
    const rules = getBattleModeRules(army([smiths]), 'All').forPhase;
    expect(rules.map((rule) => [rule.ruleName, rule.source, rule.weaponName])).toEqual([
      ['Anvil', 'Unit Detachment Bonus', undefined],
      ['Temper', 'Weapon Detachment Bonus', 'Hammer'],
    ]);
  });

  it('places a bonus by its text, or by its own phase when it has one', () => {
    expect(names(getBattleModeRules(army([smiths]), 'Fight').forPhase)).toEqual(['Anvil']);
    const timed = unit('Coopers', {
      detachmentBonuses: [{ ...bonus('Hoop', 'Bakers'), phase: ['Charge'] }],
    });
    expect(names(getBattleModeRules(army([timed]), 'Charge').forPhase)).toEqual(['Hoop']);
  });

  it('matches one detachment key or several', () => {
    const one = getBattleModeRules(army([smiths]), 'All', 'Brewers').forPhase;
    expect(names(one)).toEqual(['Bellows', 'Quench']);
    const two = getBattleModeRules(army([smiths]), 'All', ['Bakers', 'Brewers']).forPhase;
    expect(names(two)).toEqual(['Anvil', 'Bellows', 'Temper', 'Quench']);
    expect(getBattleModeRules(army([smiths]), 'All', []).forPhase).toEqual([]);
  });
});

describe('getBattleModeRules Core Stratagems', () => {
  const eleventh = army([], { edition: '11th' });
  const headings = (phase: 'All' | 'Command' | 'Fight') =>
    getBattleModeRules(eleventh, phase).stratagems.map((entry) => entry.heading);

  it('lists all ten for "All"', () => {
    expect(headings('All')).toHaveLength(10);
  });

  it('lists those usable in the chosen phase, any-phase ones included', () => {
    expect(headings('Command')).toEqual(['Command Re-Roll', 'Insane Bravery']);
    expect(headings('Fight')).toEqual(['Command Re-Roll', 'Epic Challenge', 'Counteroffensive']);
  });

  it('lists none for a 10th edition army', () => {
    expect(getBattleModeRules(army([cooks]), 'All').stratagems).toEqual([]);
    expect(getBattleModeRules(army([cooks]), 'Fight').stratagems).toEqual([]);
  });
});
