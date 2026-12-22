import { describe, expect, it } from 'vitest';
import type { PrintedRule } from './combine';
import type { ModelType } from './models';
import { netRule } from './printedRules';
import { candidatesOf, joiner, statementOf } from './swapMatch';
import type { StructuredSwap } from './swapMatch';

const type = (name: string): ModelType => ({
  id: name,
  name,
  min: 1,
  max: 4,
  statlineId: null,
  keys: [name],
  names: {},
});

const join = joiner(['keeper', 'warden', 'moth'].map(type));
const rule = (model: string | null, gives = ['flag']) =>
  netRule(model, [], gives, { kind: 'free' });
const printed = (model: string | null, index: number): PrintedRule => ({
  rule: rule(model),
  sentence: `sentence ${index}`,
  index,
});

describe('statementOf', () => {
  const swap = (modelId: string, keeps: string[] = []): StructuredSwap => ({
    rule: netRule(modelId, keeps, [...keeps, 'flag'], { kind: 'free' }),
    option: { id: modelId, modelId, replaces: keeps, choices: [], constraint: {} },
    choice: [...keeps, 'flag'],
    takes: ['flag'],
  });

  it('joins the options no printed swap is the same as only with each other', () => {
    // The warden's is the printed one, which needs the bell it keeps and names no type.
    const needs = { ...rule(null), needs: ['bell'] };
    const structured = [swap('warden', ['bell']), swap('keeper'), swap('moth')];
    const unprinted = { rule: rule(null), from: {} };
    const mine = statementOf(unprinted, structured, structured.slice(1), [needs], join);
    expect(mine.map((s) => s.option.modelId)).toEqual(['keeper', 'moth']);
  });
});

describe('candidatesOf', () => {
  it('pairs one sentence of a source with at most one of the other', () => {
    const reads = [
      { source: 'gdc' as const, rules: [printed(null, 0)] },
      { source: 'wahapedia' as const, rules: [printed('keeper', 0), printed('warden', 1)] },
    ];
    expect(
      candidatesOf(reads, [], join).map((c) => [c.from.gdc?.index, c.from.wahapedia?.index])
    ).toEqual([
      [0, 0],
      [undefined, 1],
    ]);
  });
});
