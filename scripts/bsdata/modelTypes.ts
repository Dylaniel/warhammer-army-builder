/**
 * Model types (task 8.02; design: tasks/designs/8.00-wargear-by-model-type.md, section 1).
 *
 * BSData builds one model entry per *loadout* ("Sternguard Veteran w/ Bolt Rifle", "Sternguard
 * Veteran w/ Special Weapon"), and the parser emits one ModelGroup for each. A *model type* is
 * what the printed datasheet calls a model ("Sternguard Veteran"): one or more ModelGroups that
 * the unit screen will show as one block. This module decides which groups are one type.
 * It is pure (no XML, no files), so tests can import it; `parse-bsdata.ts` calls it once per
 * unit, after the point tiers exist, and writes `typeId` / `typeName` onto every ModelGroup.
 *
 * Naming: "profile" always means a BSData `Unit` profile (its `name` attribute and the six
 * characteristics). Do not confuse the ModelGroup field `typeName` (the display name of a model
 * type) with BSData's profile attribute `typeName` ("Unit", "Ranged Weapons"), which the parser
 * reads with `profilesOf(node, typeName)`.
 *
 * Rule R: two ModelGroups of one unit are the same model type iff
 *  1. they carry the same BSData Unit profile (profile name plus M, T, SV, W, LD, OC), and
 *  2. they have the same model name once the loadout tail is removed (`stemOf`; compared
 *     lower-cased, spaces collapsed, plural "s" of the last word folded), where
 *  3. an entry named only by its loadout ("Accursed weapon and Combi-bolter"; every part of the
 *     stem is a choice-group name, a "...weapon(s)" phrase, an item name, or contains a
 *     4+ character item name as a whole word) counts as the profile's own name
 *     (`isLoadoutNamed`), and
 *  4. refinement R2: a type that no point tier uses (so it can never be the pool's base) merges
 *     into the same-profile type that has a pool member and whose name is a word-subset of its
 *     own (or the reverse).
 * Hand-made exceptions go in `MODEL_TYPE_OVERRIDES`.
 */

import type { ModelGroup } from '../../src/types/army';
import { slug, uniqueId } from './common';

/** The BSData Unit profile a model entry carries (inline or through an infoLink). */
export interface ModelProfile {
  /** The profile's `name` attribute (e.g. "Battle Sister"). */
  name: string;
  /** The raw characteristic strings. They are compared as text, so "6\"" and "6" differ. */
  M: string;
  T: string;
  SV: string;
  W: string;
  LD: string;
  OC: string;
}

/** What the rule reads from one ModelGroup, plus the profile BSData gave its entry. */
export type ModelTypeGroup = Pick<
  ModelGroup,
  'id' | 'name' | 'maxQuantity' | 'availableOptions' | 'wargearNames' | 'wargearGroups'
> & { profile: ModelProfile };

/** One model type of a unit: the values the parser writes on each member as `typeId` / `typeName`. */
export interface ModelType {
  /** Unique within the unit. */
  typeId: string;
  /** Display name. */
  typeName: string;
  /** Ids of the member ModelGroups, in data order. */
  groupIds: string[];
}

/**
 * A hand-made exception to the rule for one datasheet, naming ModelGroup ids of that unit.
 * `together`: each list's groups become one type (the types holding them merge; the merged type
 * is named like the earliest of them). `apart`: no two groups of a list may share a type (the
 * first of a clashing pair in data order stays, each other one is split into its own type).
 * Applied after the rule, `together` first. An id the unit doesn't have throws, so a stale entry
 * fails the parse instead of being ignored; so does a pair listed in both.
 */
export interface ModelTypeOverride {
  together?: string[][];
  apart?: string[][];
}

/**
 * Overrides keyed by the BSData datasheet id (the `id` attribute of the unit's entry, which is
 * what `parse-bsdata.ts` passes). Add an entry only where the rule is plainly wrong, and say why
 * next to it (the diff of this table is what a reviewer reads). For named models that share a
 * statline: check the printed datasheet first, use `apart` when each model has its own loadout,
 * and leave one block when any of them may take the option. An id that matches no parsed
 * datasheet fails the run (`unusedModelTypeOverrides`).
 *
 * Checked and left as one block: Canoptek Tomb Crawlers, where either model may take the swap.
 * Don't add them.
 */
export const MODEL_TYPE_OVERRIDES: Readonly<Record<string, ModelTypeOverride>> = {
  // Sanctifiers (Adepta Sororitas): the two Missionaries are armed differently and only one has swaps.
  'eade-6ec7-7236-bfdb': { apart: [['missionary-w-plasma-gun', 'missionary-w-flamer']] },
  // Sanctifiers (Agents of the Imperium): the same two Missionaries on its own datasheet.
  '4e74-3710-7a66-9d6c': { apart: [['missionary-w-plasma-gun', 'missionary-w-flamer']] },
  // Servitor Battleclade: each of the two Gun Servitors carries its own gun.
  'a523-606f-b05c-851e': { apart: [['gun-servitor-w-heavy-arc-rifle', 'gun-servitor-w-heavy-bolter']] },
  // Aquila Kill Team: each Veteran loadout has its own swap.
  'b040-ce24-7e1a-c903': {
    apart: [
      [
        'deathwatch-veteran-w-stalker-bolt-rifle',
        'deathwatch-veteran-w-heavy-thunder-hammer',
        'deathwatch-veteran-w-carbine',
        'deathwatch-veteran-w-xenophase-blade',
      ],
    ],
  },
  // Decimus Kill Team: the same four Veteran loadouts as the Aquila team.
  'b169-ff89-b05e-3884': {
    apart: [
      [
        'deathwatch-veteran-w-stalker-bolt-rifle',
        'deathwatch-veteran-w-heavy-thunder-hammer',
        'deathwatch-veteran-w-carbine',
        'deathwatch-veteran-w-xenophase-blade',
      ],
    ],
  },
  // Cadian Command Squad (also Genestealer Cults): each of the four veterans has its own kit and options.
  '4d28-f2a7-67c1-eb2e': {
    apart: [
      [
        'cadian-veteran-guardsman',
        'cadian-veteran-guardsman-w-master-vox',
        'cadian-veteran-guardsman-w-medi-pack',
        'cadian-veteran-guardsman-w-regimental-standard',
      ],
    ],
  },
  // Krieg Command Squad (also Genestealer Cults): each of the five veterans has its own kit and options.
  'fbcd-274b-0196-b4f6': {
    apart: [
      [
        'veteran-guardsman-w-alchemyk-counteragents',
        'veteran-guardsman-w-boltgun',
        'veteran-guardsman-w-chainsword',
        'veteran-guardsman-w-master-vox',
        'veteran-guardsman-w-regimental-standard',
      ],
    ],
  },
  // Gaunt's Ghosts: five different fixed loadouts.
  '653d-80-d715-7d55': {
    apart: [
      [
        'tanith-ghost-w-corbecs-hot-shot-lascarbine',
        'tanith-ghost-w-larkins-long-las',
        'tanith-ghost-w-mkolls-straight-silver-knife',
        'tanith-ghost-w-rawnes-lascarbine',
        'tanith-ghost-w-braggs-autocannon',
      ],
    ],
  },
  // Hell's Last: four different fixed loadouts under one model name.
  '2408-cf76-fe11-c6da': { apart: [['lesks-hero', 'lesks-hero-2', 'lesks-hero-3', 'lesks-hero-4']] },
  // Company Heroes: each of the two Company Veterans carries its own gun.
  '2f2e-d99b-b235-163a': { apart: [['company-veteran-w-bolt-rifle', 'company-veteran-w-heavy-bolter']] },
};

/** The datasheet ids of `table` that no parsed unit had. */
export const unusedModelTypeOverrides = (
  table: Readonly<Record<string, ModelTypeOverride>>,
  parsedDatasheetIds: ReadonlySet<string>
): string[] => Object.keys(table).filter((id) => !parsedDatasheetIds.has(id));

/* ------------------------------------------------------------------ */
/* Names                                                               */
/* ------------------------------------------------------------------ */

/** Lower-case, every non-alphanumeric run becomes one space. */
const norm = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The model name of a group: the entry name with its loadout tail removed. The tail is a trailing
 * "(...)", then " w/ ..." or " with ..." (the "w/" may have no space after it).
 */
export const stemOf = (name: string): string =>
  name
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s+(w\/\s*|with\s+).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Folds the plural "s" of the last word of an already normalised name ("scouts" is "scout"). */
const foldPlural = (normalised: string): string => {
  const words = normalised.split(' ');
  words[words.length - 1] = words[words.length - 1].replace(/s$/, '');
  return words.join(' ');
};

/** Normalised names of a group's equipped items and options. */
const itemNamesOf = (group: ModelTypeGroup): string[] => {
  const names = new Set<string>();
  const equipped = group.wargearNames === undefined ? [] : Object.keys(group.wargearNames).map((id) => (group.wargearNames as Record<string, string>)[id]);
  equipped.forEach((n) => names.add(norm(n)));
  group.availableOptions.forEach((o) => names.add(norm(o.name !== undefined ? o.name : o.description)));
  names.delete('');
  return Array.from(names);
};

/**
 * Rule 3: the entry is named by its loadout, not by the model ("Accursed weapon and
 * Combi-bolter"). True when every part of the stem (split on "and", "," and "&") is one of: a
 * choice-group name of the group, a phrase ending in "weapon" / "weapons", an item name of the
 * group (equipped or option), or a phrase that contains an item name of 4+ characters as a whole
 * word ("Burna Boy" counts because "Burna" is an item). The containment clause is kept on
 * purpose: a strict "equals an item" test, re-run on the real data, changed no partition, only
 * 11 units' type names, and gave worse names in 9 of them ("Heavy Mortar Team [Legends]" instead
 * of "Heavy Mortar Team", "Burna Boy" instead of "Burna Boyz"). Such an entry takes the
 * profile's name as its model name. A name heuristic: it fires on 48 groups in 20 units today
 * (design appendix B2) and is not proven for data that doesn't exist yet.
 */
export const isLoadoutNamed = (group: ModelTypeGroup): boolean => {
  const parts = stemOf(group.name)
    .split(/\band\b|,|&/i)
    .map((p) => norm(p))
    .filter((p) => p !== '');
  if (parts.length === 0) return false;
  const items = itemNamesOf(group);
  const choiceGroups = new Set((group.wargearGroups === undefined ? [] : group.wargearGroups).map((w) => norm(w.name)));
  return parts.every(
    (p) =>
      choiceGroups.has(p) ||
      /\bweapons?$/.test(p) ||
      items.some((item) => item === p || (item.length >= 4 && (' ' + p + ' ').indexOf(' ' + item + ' ') !== -1))
  );
};

const profileKeyOf = (profile: ModelProfile): string =>
  [profile.name, profile.M, profile.T, profile.SV, profile.W, profile.LD, profile.OC].join('|');

/* ------------------------------------------------------------------ */
/* The rule                                                            */
/* ------------------------------------------------------------------ */

interface WorkType {
  /** Profile key (name and six characteristics). */
  profileKey: string;
  /** Display name so far. */
  name: string;
  /** Indexes into the unit's groups, in data order. */
  members: number[];
}

const firstMember = (t: WorkType): number => t.members[0];

/**
 * Splits a unit's ModelGroups into model types.
 *
 * @param datasheetId BSData id of the datasheet, the key into `overrides`.
 * @param groups The unit's ModelGroups in data order, each with its entry's Unit profile.
 * @param tiers The `composition` of every point tier of the unit (group id -> count); a group a
 *   tier gives a positive count is "used by a tier" (R2).
 * @returns The unit's types, ordered by their first member. Every group is in exactly one.
 */
export const assignModelTypes = (
  datasheetId: string,
  groups: ReadonlyArray<ModelTypeGroup>,
  tiers: ReadonlyArray<Readonly<Record<string, number>>>,
  overrides: Readonly<Record<string, ModelTypeOverride>> = MODEL_TYPE_OVERRIDES
): ModelType[] => {
  const loadoutNamed = groups.map((g) => isLoadoutNamed(g));
  /** The model name a group would carry on its own: its profile's name for a loadout-named entry. */
  const ownName = (i: number): string => (loadoutNamed[i] ? groups[i].profile.name : stemOf(groups[i].name));
  /** True when the group's whole name is its model name (no tail, not named by its loadout). */
  const isPlain = (i: number): boolean => !loadoutNamed[i] && groups[i].name === stemOf(groups[i].name);

  // Rules 1 to 3: same profile and same model name.
  const byKey = new Map<string, WorkType>();
  groups.forEach((g, i) => {
    const key = profileKeyOf(g.profile) + '||' + foldPlural(norm(ownName(i)));
    let type = byKey.get(key);
    if (type === undefined) {
      type = { profileKey: profileKeyOf(g.profile), name: ownName(i), members: [] };
      byKey.set(key, type);
    }
    type.members.push(i);
  });
  let types: WorkType[] = Array.from(byKey.values());
  // The display name is the stem of a member whose full name equals its stem, when there is one.
  types.forEach((t) => {
    const plain = t.members.filter(isPlain);
    if (plain.length > 0) t.name = groups[plain[0]].name;
  });

  // Rule 4 (R2): a type no tier uses joins the same-profile type that has a pool member and
  // whose name is a word-subset of its own, or the reverse.
  const used = (t: WorkType): boolean =>
    t.members.some((i) => tiers.some((tier) => (tier[groups[i].id] === undefined ? 0 : tier[groups[i].id]) > 0));
  const wordsOf = (t: WorkType): string[] => norm(t.name).split(' ').map((w) => w.replace(/s$/, ''));
  const subset = (a: string[], b: string[]): boolean => a.every((w) => b.indexOf(w) !== -1);
  const absorbed = new Set<WorkType>();
  types.forEach((t) => {
    if (absorbed.has(t) || used(t)) return;
    const target = types.find(
      (o) =>
        o !== t &&
        !absorbed.has(o) &&
        o.profileKey === t.profileKey &&
        used(o) &&
        (subset(wordsOf(t), wordsOf(o)) || subset(wordsOf(o), wordsOf(t))) &&
        o.members.some((i) => groups[i].maxQuantity > 1)
    );
    if (target !== undefined) {
      target.members = target.members.concat(t.members);
      absorbed.add(t);
    }
  });
  types = types.filter((t) => !absorbed.has(t));

  // Hand-made overrides.
  const override = Object.prototype.hasOwnProperty.call(overrides, datasheetId) ? overrides[datasheetId] : undefined;
  if (override !== undefined) types = applyOverride(datasheetId, groups, types, override, ownName);

  types.forEach((t) => t.members.sort((a, b) => a - b));
  types.sort((a, b) => firstMember(a) - firstMember(b));
  return nameTypes(groups, types);
};

const indexOfGroup = (datasheetId: string, groups: ReadonlyArray<ModelTypeGroup>, id: string): number => {
  const index = groups.findIndex((g) => g.id === id);
  if (index === -1) throw new Error('modelTypes override for ' + datasheetId + ' names unknown model group "' + id + '"');
  return index;
};

const applyOverride = (
  datasheetId: string,
  groups: ReadonlyArray<ModelTypeGroup>,
  typesIn: WorkType[],
  override: ModelTypeOverride,
  ownName: (i: number) => string
): WorkType[] => {
  let types = typesIn.slice();
  const together = (override.together === undefined ? [] : override.together).map((list) =>
    list.map((id) => indexOfGroup(datasheetId, groups, id))
  );
  const apart = (override.apart === undefined ? [] : override.apart).map((list) =>
    list.map((id) => indexOfGroup(datasheetId, groups, id))
  );
  for (const a of apart) {
    for (const t of together) {
      const clash = a.filter((i) => t.indexOf(i) !== -1);
      if (clash.length > 1) {
        throw new Error('modelTypes override for ' + datasheetId + ' lists "' + groups[clash[0]].id + '" and "' + groups[clash[1]].id + '" both together and apart');
      }
    }
  }

  const typeOf = (i: number): WorkType => types.find((t) => t.members.indexOf(i) !== -1) as WorkType;
  for (const list of together) {
    const holders = Array.from(new Set(list.map(typeOf))).sort((x, y) => Math.min.apply(null, x.members) - Math.min.apply(null, y.members));
    const keep = holders[0];
    for (let h = 1; h < holders.length; h += 1) {
      keep.members = keep.members.concat(holders[h].members);
      types = types.filter((t) => t !== holders[h]);
    }
  }
  for (const list of apart) {
    const ordered = list.slice().sort((x, y) => x - y);
    ordered.forEach((i, position) => {
      const holder = typeOf(i);
      // Keep the first listed group of a type there; split every later one off.
      const earlier = ordered.slice(0, position).some((j) => holder.members.indexOf(j) !== -1);
      if (!earlier) return;
      holder.members = holder.members.filter((m) => m !== i);
      types.push({ profileKey: holder.profileKey, name: ownName(i), members: [i] });
    });
  }
  return types;
};

/** Display names (collisions fall back to the single member's full name) and unique `typeId`s. */
const nameTypes = (groups: ReadonlyArray<ModelTypeGroup>, types: WorkType[]): ModelType[] => {
  const counts = new Map<string, number>();
  types.forEach((t) => counts.set(norm(t.name), (counts.get(norm(t.name)) || 0) + 1));
  const usedIds = new Set<string>();
  return types.map((t) => {
    const clash = (counts.get(norm(t.name)) || 0) > 1;
    const typeName = clash && t.members.length === 1 ? groups[t.members[0]].name : t.name;
    return {
      typeId: uniqueId(slug(typeName), usedIds),
      typeName,
      groupIds: t.members.map((i) => groups[i].id),
    };
  });
};
