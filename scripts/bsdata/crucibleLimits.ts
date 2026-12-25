/**
 * The limits of one model of a [Crucible] character (task 20.10): the bounds of its groups, and
 * for each pick its copies and `limitModifiers` (shared limits, weapons that go together or
 * instead of each other, required picks, every "only with X"). `crucible.ts` reads the picks,
 * judges when each can be taken, and writes the options from the answer. Pure.
 */

import type { LimitModifier, LimitWhen } from '../../src/types/army';
import { slug } from './common';
import { SLOTS } from './crucibleRead';
import type { Pick, Slot } from './crucibleRead';
import { express } from './crucibleExpress';
import type { OptionRef, Variable } from './crucibleExpress';
import { USUAL_LIMITS } from './crucibleTable';
import type { CrucibleDatasheet, CrucibleJoint, CrucibleLimits } from './crucibleTable';

/** The groups with the same bounds on every datasheet: one pick, required or not. */
const FIXED_BOUNDS: Partial<Record<Slot, { min: number; max: number }>> = {
  'weapon-arm-1': { min: 1, max: 1 },
  'weapon-arm-2': { min: 1, max: 1 },
  'aux-weapons': { min: 1, max: 1 },
  'icarus-rocket-pod': { min: 0, max: 1 },
  'psychic-weapon': { min: 0, max: 1 },
  'ravenwing-weapons': { min: 1, max: 1 },
};

/** Groups that are shut, and ask for nothing, while none of their picks can be taken. */
const CLOSABLE: readonly Slot[] = [
  'weapon-arm-2',
  'icarus-rocket-pod',
  'psychic-weapon',
  'ravenwing-weapons',
];

const set = (field: 'min' | 'max', value: number, when?: LimitWhen): LimitModifier =>
  when === undefined ? { field, op: 'set', value } : { field, op: 'set', value, when };

const countOf = (refs: OptionRef[]): { kind: 'option'; refs: OptionRef[] } => ({
  kind: 'option',
  refs,
});
const held = (refs: OptionRef[]): LimitWhen => ({ count: countOf(refs), op: 'atLeast', value: 1 });

const both = (a: LimitWhen | true, b: LimitWhen): LimitWhen => (a === true ? b : { all: [a, b] });

/** Every full assignment of the variables. */
const assignmentsOf = (variables: Variable[]): string[][] =>
  variables.reduce<string[][]>(
    (list, variable) => list.flatMap((a) => variable.values.map((v) => a.concat([v]))),
    [[]]
  );

/** The state of the character's picks, as far as the limits ask about it. */
export interface LimitJudge {
  /** The variables of the state, in the order of an assignment. */
  variables: Variable[];
  /** The held picks of an assignment, as far as they can be held in it. */
  held: (values: string[]) => Pick[];
  /** Whether the pick can be chosen in this assignment, its own variable cleared. */
  available: (pick: Pick, values: string[]) => boolean;
}

/** What is the same for every model of the character. */
export interface CharacterRules {
  context: string;
  datasheet: CrucibleDatasheet;
  modelGroupIds: string[];
  judge: LimitJudge;
  /** When a pick can't be taken; `false` where it always can. */
  whenNot: Map<Pick, LimitWhen | false>;
  /** Picks one copy of which is the most. */
  once: Set<Pick>;
  required: Set<Pick>;
  /** The datasheet's own ranged weapons that are taken instead of the others. */
  insteadOwn: Set<Pick>;
  joints: { joint: CrucibleJoint; members: Pick[] }[];
  /** A weapon and the one it needs beside it; absent where the datasheet doesn't list one. */
  companions: { weapon: Pick | undefined; other: Pick | undefined }[];
}

export interface GroupLimit {
  min: number;
  max: number;
  modifiers: LimitModifier[];
}

export interface ModelLimits {
  /** Every group of the model's picks has one. */
  groups: Map<Slot, GroupLimit>;
  /** The copies of a pick, where it has a number of its own. */
  maxOf: Map<Pick, number>;
  modifiers: Map<Pick, LimitModifier[]>;
  /** The paired abilities' group, where its picks changed the limits. */
  paired?: string;
}

export const refTo = (modelGroupId: string, pick: Pick): OptionRef => ({
  modelGroupId,
  optionId: pick.id,
});

/** The limits of the model `modelGroupId`, whose picks are `mine`, in their shown order. */
export const modelLimits = (
  rules: CharacterRules,
  modelGroupId: string,
  mine: Pick[]
): ModelLimits => {
  const {
    context,
    datasheet,
    modelGroupIds,
    judge,
    whenNot,
    once,
    required,
    insteadOwn,
    joints,
    companions,
  } = rules;
  const split = modelGroupIds.length > 1;
  const modifiers = new Map<Pick, LimitModifier[]>(mine.map((p) => [p, []]));
  const maxOf = new Map<Pick, number>();
  let usedPaired: string | undefined;
  const push = (pick: Pick, modifier: LimitModifier): void => {
    modifiers.get(pick)?.push(modifier);
  };
  const refs = (picks: Pick[]): OptionRef[] => picks.map((p) => refTo(modelGroupId, p));
  const mineIn = (slot: Slot): Pick[] => mine.filter((p) => p.slot === slot);
  once.forEach((pick) => maxOf.set(pick, 1));

  const limitsOf = (values: string[]): CrucibleLimits => {
    const limits = { ...USUAL_LIMITS, ...datasheet.limits };
    judge.held(values).forEach((pick) => {
      Object.entries(datasheet.specialismLimits ?? {})
        .filter(([name]) => slug(name) === slug(pick.name))
        .forEach(([, change]) => Object.assign(limits, change));
    });
    return limits;
  };
  const specialismSets = (values: string[], key: keyof CrucibleLimits): boolean =>
    judge
      .held(values)
      .some((pick) =>
        Object.entries(datasheet.specialismLimits ?? {}).some(
          ([name, change]) => slug(name) === slug(pick.name) && change[key] !== undefined
        )
      );

  // --- the group limits -------------------------------------------------
  const groupLimit = new Map<Slot, GroupLimit>();
  /** A group maximum that the state changes: the highest, lowered where it is lower. */
  const stateMax = (
    variables: Variable[],
    maxIn: (values: string[]) => number
  ): { max: number; modifiers: LimitModifier[] } => {
    const found = Array.from(new Set(assignmentsOf(variables).map(maxIn))).sort((a, b) => b - a);
    const lower = found.slice(1).map((value) => {
      const when = express(variables, (values) => maxIn(values) === value);
      return set('max', value, typeof when === 'boolean' ? undefined : when);
    });
    return { max: found[0], modifiers: lower };
  };

  mine.forEach((pick) => {
    const bounds = FIXED_BOUNDS[pick.slot];
    if (bounds === undefined || groupLimit.has(pick.slot)) return;
    let modifiers: LimitModifier[] = [];
    if (CLOSABLE.includes(pick.slot)) {
      const theirs = mineIn(pick.slot);
      const shut = express(judge.variables, (values) =>
        theirs.every((p) => !judge.available(p, values))
      );
      if (shut !== false && shut !== true) {
        modifiers = [set('max', 0, shut)].concat(bounds.min > 0 ? [set('min', 0, shut)] : []);
      }
    }
    groupLimit.set(pick.slot, { ...bounds, modifiers });
  });

  groupLimit.set('god', { min: 1, max: 1, modifiers: [] });
  groupLimit.set('specialisms', { min: 0, max: 1, modifiers: [] });
  groupLimit.set('pistols', { min: 0, ...stateMax(judge.variables, (v) => limitsOf(v).pistols) });
  groupLimit.set('melee-weapons', {
    min: 1,
    ...stateMax(judge.variables, (v) => limitsOf(v).melee),
  });

  // Abilities: one; a paired group allows two of its own instead.
  const abilities = mineIn('abilities');
  const paired = datasheet.pairedAbilities;
  groupLimit.set('abilities', { min: 1, max: 1, modifiers: [] });
  if (paired !== undefined) {
    const pair = abilities.filter((p) =>
      p.sources.some((s) => slug(s.subgroup ?? '') === slug(paired))
    );
    const single = abilities.filter((p) => !pair.includes(p));
    if (pair.length > 1) {
      usedPaired = paired;
      groupLimit.set('abilities', {
        min: 1,
        max: 2,
        modifiers: single.length === 0 ? [] : [set('max', 1, held(refs(single)))],
      });
      pair.forEach((pick) => {
        maxOf.set(pick, 1);
        if (single.length > 0) push(pick, set('max', 0, held(refs(single))));
      });
      single.forEach((pick) => {
        maxOf.set(pick, 1);
        push(pick, set('max', 0, held(refs(abilities.filter((p) => p !== pick)))));
      });
    }
  }

  // Ranged weapons: a companion takes a slot of its own, and "instead" swaps the limit.
  const ranged = mineIn('ranged-weapons');
  const instead = datasheet.instead;
  const companion = companions.find(
    (c) =>
      c.weapon !== undefined &&
      c.other !== undefined &&
      ranged.includes(c.weapon) &&
      ranged.includes(c.other)
  );
  const flag = (flagRefs: OptionRef[]): Variable => ({
    values: ['', 'held'],
    refs: () => flagRefs,
  });
  if (instead !== undefined && insteadOwn.size > 0) {
    const theirs = ranged.filter((p) => insteadOwn.has(p));
    const others = ranged.filter((p) => !insteadOwn.has(p));
    const usual = { ...USUAL_LIMITS, ...datasheet.limits }.ranged;
    groupLimit.set('ranged-weapons', {
      min: 0,
      max: instead.max,
      modifiers: others.length === 0 ? [] : [set('max', usual, held(refs(others)))],
    });
    theirs.forEach((pick) => {
      if (others.length > 0) push(pick, set('max', 0, held(refs(others))));
    });
    others.forEach((pick) => {
      if (theirs.length > 0) push(pick, set('max', 0, held(refs(theirs))));
    });
  } else if (companion !== undefined) {
    const weapon = companion.weapon as Pick;
    const other = companion.other as Pick;
    if ({ ...USUAL_LIMITS, ...datasheet.limits }.ranged !== 1) {
      throw new Error(
        context + ': a companion weapon beside more than one ranged weapon is not read'
      );
    }
    const pair = refs([weapon, other]);
    const state = judge.variables.concat([flag(pair)]);
    /** The group's maximum: two while either of the pair is held, unless a specialism set it. */
    const maxIn = (values: string[]): number => {
      const picks = values.slice(0, judge.variables.length);
      const extra =
        values[judge.variables.length] === 'held' && !specialismSets(picks, 'ranged') ? 1 : 0;
      return limitsOf(picks).ranged + extra;
    };
    const limit = stateMax(state, maxIn);
    const withWeapon = held(refs([weapon]));
    const rest = ranged.filter((p) => p !== other);
    // While it is held, the group keeps one slot for the companion.
    groupLimit.set('ranged-weapons', {
      min: 0,
      max: limit.max,
      modifiers: [
        ...limit.modifiers,
        set('min', 1, withWeapon),
        { field: 'min', op: 'add', value: 1, when: withWeapon, perCount: countOf(refs(rest)) },
      ],
    });
    ranged.forEach((pick) => {
      if (maxOf.has(pick))
        throw new Error(context + ': a companion weapon limit beside another: ' + pick.name);
      maxOf.set(pick, limit.max);
    });
    // Under a specialism that sets the limit: copies as usual, one place kept for the companion.
    const raised = express(judge.variables, (values) => specialismSets(values, 'ranged'));
    if (raised !== false) {
      const room = (values: string[]): number | undefined =>
        specialismSets(values, 'ranged') ? limitsOf(values).ranged - 1 : undefined;
      const rooms = Array.from(new Set(assignmentsOf(judge.variables).map(room)));
      rest.forEach((pick) => {
        // The companion weapon itself is gated even before it is held so others leave room for `other`.
        const gate = (base: LimitWhen | true): LimitWhen | undefined => {
          if (pick === weapon) return base === true ? undefined : base;
          return both(base, withWeapon);
        };
        rooms.forEach((value) => {
          if (value === undefined) return;
          const when = express(judge.variables, (values) => room(values) === value);
          if (when !== false) push(pick, set('max', value, gate(when)));
        });
        const theirs = rest.filter((p) => p !== pick);
        if (theirs.length > 0) {
          const when = gate(raised);
          push(pick, {
            field: 'max',
            op: 'add',
            value: -1,
            ...(when === undefined ? {} : { when }),
            perCount: countOf(refs(theirs)),
          });
        }
      });
    }
    // Otherwise one of each of the pair, and nothing else beside either of them.
    const usual = express(judge.variables, (values) => !specialismSets(values, 'ranged'));
    if (usual !== false) {
      [weapon, other].forEach((pick) => {
        if (usual === true) maxOf.set(pick, 1);
        else push(pick, set('max', 1, usual));
      });
      ranged
        .filter((p) => p !== weapon && p !== other)
        .forEach((pick) => push(pick, set('max', 0, both(usual, held(pair)))));
    }
    push(other, set('min', 1, withWeapon));
  } else {
    groupLimit.set('ranged-weapons', {
      min: 0,
      ...stateMax(judge.variables, (v) => limitsOf(v).ranged),
    });
  }

  required.forEach((pick) => {
    maxOf.set(pick, 1);
    push(pick, set('min', 1));
  });
  // The app warns by group: each other pick in the group asks for one more, so it can't stand in.
  SLOTS.forEach((slot) => {
    const needed = mineIn(slot).filter((p) => required.has(p));
    const limit = groupLimit.get(slot);
    if (needed.length === 0 || limit === undefined) return;
    const theirs = mineIn(slot).filter((p) => !required.has(p));
    limit.min = Math.max(limit.min, needed.length);
    if (theirs.length > 0) {
      limit.modifiers = limit.modifiers.concat([
        { field: 'min', op: 'add', value: 1, perCount: countOf(refs(theirs)) },
      ]);
    }
  });

  // One of a weapon listed in two groups.
  mine
    .filter((p) => once.has(p))
    .forEach((pick) => {
      const twins = mine.filter(
        (p) => p.slot !== pick.slot && once.has(p) && slug(p.name) === slug(pick.name)
      );
      if (twins.length > 0) push(pick, set('max', 0, held(refs(twins))));
    });

  // Each model of a split unit has a different ability.
  if (split) {
    abilities.forEach((pick) => {
      const theirs = modelGroupIds.filter((id) => id !== modelGroupId).map((id) => refTo(id, pick));
      push(pick, set('max', 0, held(theirs)));
    });
  }

  // "Not more than N of these options". Last of the counts: an option can't have more copies
  // than its group, so where N is above the group's maximum the steps are written out.
  joints.forEach(({ joint, members }) => {
    members.forEach((pick) => {
      const rest = refs(members.filter((p) => p !== pick));
      const inGroup = groupLimit.get(pick.slot)?.max ?? joint.max;
      const max = Math.min(joint.once === true ? 1 : joint.max, inGroup);
      maxOf.set(pick, max);
      if (rest.length === 0) return;
      if (joint.once !== true && max === joint.max) {
        push(pick, { field: 'max', op: 'add', value: -1, perCount: countOf(rest) });
        return;
      }
      for (let left = max - 1; left >= 0; left -= 1) {
        push(
          pick,
          set('max', left, { count: countOf(rest), op: 'atLeast', value: joint.max - left })
        );
      }
    });
  });

  // Only with what gives it: last, so that it wins over every other limit.
  mine.forEach((pick) => {
    const when = whenNot.get(pick);
    if (when !== false && when !== undefined) push(pick, set('max', 0, when));
  });

  return { groups: groupLimit, maxOf, modifiers, paired: usedPaired };
};
