/**
 * Task 6.6 — BattleScribe (BSData) → OpenForge data pipeline.
 *
 * Reads the BSData `wh40k-10e` community catalogues from `raw-data/` (gitignored)
 * and emits 10th-edition-shaped JSON that conforms to the Task 6.4 schema in
 * `src/types/army.ts` (`Unit` / `ModelGroup` / `UnitPointTier`).
 *
 * Output goes to `src/data/factions-v3/`, the live dataset the app runs on. This script
 * never writes to `src/data/factions-v2/` or `src/data/factions/`, which are history.
 *
 * Usage:
 *   npm run parse:bsdata              parse + write + validate
 *   npm run parse:bsdata -- --validate   validate the existing factions-v3 output only
 *
 * Honest scope notes (see also the report emitted at the end of a run):
 *  - `entryLink` targets are resolved through a single global id index built from
 *    every `.cat` and the `.gst`. BSData ids are GUID-unique across catalogues, so
 *    this resolves cross-catalogue library links without modelling `catalogueLink`.
 *    The one place `catalogueLink` is read is the chapter overlay step (task 6.12):
 *    chapter catalogues that import the base Space Marines roster get an entry in
 *    `src/data/chapterOverlays.json` listing base units hidden for that chapter.
 *  - `modifier` elements are only interpreted for point costs, and only the simple
 *    `set` / `increment` / `decrement` forms driven by an `atLeast` / `greaterThan`
 *    `selections` condition. Conditional-on-anything-else and `repeats`-driven cost
 *    modifiers are counted and reported as UNSUPPORTED rather than guessed at.
 *  - Nothing is invented. Ability text is copied verbatim. Where a schema field has
 *    no source (e.g. the 9th-edition-era `Weapon.type`), the fallback used is stated
 *    in the report.
 */

import * as fs from 'fs';
import * as path from 'path';
import { XMLParser } from 'fast-xml-parser';

import type { ModelGroup, Unit, UnitOption, UnitPointTier, UnitRole, UnitStats, Weapon } from '../src/types/army';
import {
  RANGED_PROFILE,
  MELEE_PROFILE,
  META_SUBTREES,
  asArray,
  attr,
  isNode,
  listOf,
  newDiagnostics,
  profilesOf,
  resolve,
  selectionBounds,
  slug,
  textOf,
  toNumber,
  uniqueId,
} from './bsdata/common';
import type { Bounds, Catalogue, IndexedNode, RunDiagnostics, SourceIndex, XmlNode } from './bsdata/common';
import { attachLimits } from './bsdata/limits';
import type { LimitModelInput } from './bsdata/limits';
import { assignModelTypes } from './bsdata/modelTypes';
import type { ModelProfile } from './bsdata/modelTypes';
import { buildWargear } from './bsdata/wargear';

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Paths & constants                                                   */
/* ------------------------------------------------------------------ */

const REPO_ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(REPO_ROOT, 'raw-data');
const OUT_DIR = path.join(REPO_ROOT, 'src', 'data', 'factions-v3');
const V2_DIR = path.join(REPO_ROOT, 'src', 'data', 'factions-v2');

const UNIT_PROFILE = 'Unit';
const ABILITY_PROFILE = 'Abilities';

/**
 * BSData catalogue file -> canonical faction string from SUPPORTED_FACTIONS
 * (src/utils/unitUtils.ts). Only these files produce output files.
 */
const FACTION_CATALOGUES: { file: string; faction: string }[] = [
  { file: 'Imperium - Space Marines.cat', faction: 'Space Marines' },
  { file: 'Imperium - Adepta Sororitas.cat', faction: 'Adepta Sororitas' },
  { file: 'Imperium - Adeptus Custodes.cat', faction: 'Adeptus Custodes' },
  { file: 'Imperium - Adeptus Mechanicus.cat', faction: 'Adeptus Mechanicus' },
  { file: 'Aeldari - Craftworlds.cat', faction: 'Aeldari' },
  { file: 'Imperium - Agents of the Imperium.cat', faction: 'Agents of the Imperium' },
  { file: 'Imperium - Astra Militarum.cat', faction: 'Astra Militarum' },
  { file: 'Imperium - Black Templars.cat', faction: 'Black Templars' },
  { file: 'Imperium - Blood Angels.cat', faction: 'Blood Angels' },
  { file: 'Chaos - Chaos Daemons.cat', faction: 'Chaos Daemons' },
  { file: 'Chaos - Chaos Knights.cat', faction: 'Chaos Knights' },
  { file: 'Chaos - Chaos Space Marines.cat', faction: 'Chaos Space Marines' },
  { file: 'Imperium - Dark Angels.cat', faction: 'Dark Angels' },
  { file: 'Chaos - Death Guard.cat', faction: 'Death Guard' },
  { file: 'Imperium - Deathwatch.cat', faction: 'Deathwatch' },
  { file: 'Aeldari - Drukhari.cat', faction: 'Drukhari' },
  { file: "Chaos - Emperor's Children.cat", faction: "Emperor's Children" },
  { file: 'Genestealer Cults.cat', faction: 'Genestealer Cults' },
  { file: 'Imperium - Grey Knights.cat', faction: 'Grey Knights' },
  { file: 'Imperium - Imperial Fists.cat', faction: 'Imperial Fists' },
  { file: 'Imperium - Imperial Knights.cat', faction: 'Imperial Knights' },
  { file: 'Imperium - Iron Hands.cat', faction: 'Iron Hands' },
  { file: 'Leagues of Votann.cat', faction: 'Leagues of Votann' },
  { file: 'Necrons.cat', faction: 'Necrons' },
  { file: 'Orks.cat', faction: 'Orks' },
  { file: 'Imperium - Raven Guard.cat', faction: 'Raven Guard' },
  { file: 'Imperium - Salamanders.cat', faction: 'Salamanders' },
  { file: 'Imperium - Space Wolves.cat', faction: 'Space Wolves' },
  { file: "T'au Empire.cat", faction: "T'au Empire" },
  { file: 'Chaos - Thousand Sons.cat', faction: 'Thousand Sons' },
  { file: 'Tyranids.cat', faction: 'Tyranids' },
  { file: 'Imperium - Ultramarines.cat', faction: 'Ultramarines' },
  { file: 'Imperium - White Scars.cat', faction: 'White Scars' },
  { file: 'Chaos - World Eaters.cat', faction: 'World Eaters' },
];

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

/** Numeric when possible, otherwise the verbatim source string (e.g. "D6", "2D3"). */
const numberOrText = (raw: string | undefined): number | string => {
  const num = toNumber(raw);
  if (num !== undefined) return num;
  return raw === undefined ? 0 : raw.trim();
};

/** Faction JSON filename, matching the existing factions-v2 convention exactly. */
const factionFileName = (faction: string): string =>
  faction
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') + '.json';

/* ------------------------------------------------------------------ */
/* Global id index                                                     */
/* ------------------------------------------------------------------ */

const indexNode = (node: unknown, file: string, byId: Map<string, IndexedNode>): void => {
  if (Array.isArray(node)) {
    node.forEach((child) => indexNode(child, file, byId));
    return;
  }
  if (!isNode(node)) return;
  const id = attr(node, 'id');
  if (id !== undefined && !byId.has(id)) byId.set(id, { node, file });
  const keys = Object.keys(node);
  for (let i = 0; i < keys.length; i += 1) {
    if (keys[i].indexOf('@_') === 0) continue;
    indexNode(node[keys[i]], file, byId);
  }
};

const loadSources = (): SourceIndex => {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    parseAttributeValue: false,
    processEntities: true,
    trimValues: false,
  });

  const byId = new Map<string, IndexedNode>();
  const catalogues = new Map<string, Catalogue>();
  let ptsTypeId = '';

  const files = fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.endsWith('.cat') || f.endsWith('.gst'))
    .sort();

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const parsed: unknown = parser.parse(fs.readFileSync(path.join(RAW_DIR, file), 'utf8'));
    if (!isNode(parsed)) continue;
    const rootRaw = parsed.catalogue !== undefined ? parsed.catalogue : parsed.gameSystem;
    if (!isNode(rootRaw)) continue;
    catalogues.set(file, { file, name: attr(rootRaw, 'name') || file, root: rootRaw });
    indexNode(rootRaw, file, byId);

    const costTypes = listOf(rootRaw, 'costTypes', 'costType');
    for (let c = 0; c < costTypes.length; c += 1) {
      if (attr(costTypes[c], 'name') === 'pts') ptsTypeId = attr(costTypes[c], 'id') || ptsTypeId;
    }
  }

  return { byId, catalogues, ptsTypeId };
};

/* ------------------------------------------------------------------ */
/* Statistics / diagnostics collected during a run                     */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Profile extraction                                                  */
/* ------------------------------------------------------------------ */

const characteristics = (profile: XmlNode): Map<string, string> => {
  const map = new Map<string, string>();
  const chars = listOf(profile, 'characteristics', 'characteristic');
  for (let i = 0; i < chars.length; i += 1) {
    const name = attr(chars[i], 'name');
    if (name !== undefined) map.set(name, textOf(chars[i]).trim());
  }
  return map;
};

/** `-` is BattleScribe's "characteristic does not apply"; encoded as 0, never guessed. */
const statCharacteristic = (raw: string | undefined): number | undefined => {
  if (raw === undefined) return undefined;
  if (raw.trim() === '-' || raw.trim() === 'N/A') return 0;
  return toNumber(raw);
};

const statsFromProfile = (profile: XmlNode): UnitStats | undefined => {
  const c = characteristics(profile);
  const movement = statCharacteristic(c.get('M'));
  const toughness = statCharacteristic(c.get('T'));
  const wounds = statCharacteristic(c.get('W'));
  const objectiveControl = statCharacteristic(c.get('OC'));
  const save = c.get('SV');
  const leadership = c.get('LD');
  if (
    movement === undefined ||
    toughness === undefined ||
    wounds === undefined ||
    objectiveControl === undefined ||
    save === undefined ||
    leadership === undefined
  ) {
    return undefined;
  }
  return { movement, toughness, save, wounds, leadership, objectiveControl };
};

/* ------------------------------------------------------------------ */
/* Subtree traversal (entryLink-resolving, cycle-safe)                 */
/* ------------------------------------------------------------------ */

/**
 * Yields every selectionEntry / selectionEntryGroup reachable beneath `root`,
 * following `entryLink`s through the global index. Stops at META_SUBTREES and at
 * `maxDepth` so Crusade bookkeeping and weapon-modification hooks stay out.
 */
const walkSubtree = (
  index: SourceIndex,
  root: XmlNode,
  diagnostics: RunDiagnostics,
  maxDepth: number,
  visit: (node: XmlNode, depth: number) => void
): void => {
  const seen = new Set<string>();

  const step = (node: XmlNode, depth: number): void => {
    if (depth > maxDepth) return;
    const name = attr(node, 'name');
    if (name !== undefined && META_SUBTREES.indexOf(name) !== -1) return;
    const id = attr(node, 'id');
    if (id !== undefined) {
      if (seen.has(id)) return;
      seen.add(id);
    }
    visit(node, depth);

    const children = listOf(node, 'selectionEntries', 'selectionEntry')
      .concat(listOf(node, 'selectionEntryGroups', 'selectionEntryGroup'))
      .concat(listOf(node, 'sharedSelectionEntries', 'selectionEntry'));
    for (let i = 0; i < children.length; i += 1) step(children[i], depth + 1);

    const links = listOf(node, 'entryLinks', 'entryLink');
    for (let i = 0; i < links.length; i += 1) {
      const linkName = attr(links[i], 'name');
      if (linkName !== undefined && META_SUBTREES.indexOf(linkName) !== -1) continue;
      const target = resolve(index, attr(links[i], 'targetId'));
      if (target === undefined) {
        diagnostics.unresolvedEntryLinks += 1;
        continue;
      }
      step(target, depth + 1);
    }
  };

  step(root, 0);
};

/* ------------------------------------------------------------------ */
/* Weapons                                                             */
/* ------------------------------------------------------------------ */

const WEAPON_TYPE_KEYWORDS: { keyword: string; type: Weapon['type'] }[] = [
  { keyword: 'pistol', type: 'Pistol' },
  { keyword: 'grenade', type: 'Grenade' },
  { keyword: 'rapid fire', type: 'Rapid Fire' },
  { keyword: 'assault', type: 'Assault' },
  { keyword: 'heavy', type: 'Heavy' },
];

const weaponFromProfile = (
  profile: XmlNode,
  melee: boolean,
  diagnostics: RunDiagnostics
): Weapon | undefined => {
  const name = attr(profile, 'name');
  if (name === undefined) return undefined;
  diagnostics.totalWeaponProfiles += 1;
  const c = characteristics(profile);

  const rawKeywords = c.get('Keywords');
  const abilities =
    rawKeywords === undefined || rawKeywords === '-' || rawKeywords === ''
      ? []
      : rawKeywords
          .split(',')
          .map((k) => k.trim())
          .filter((k) => k !== '' && k !== '-');

  let type: Weapon['type'];
  if (melee) {
    type = 'Melee';
  } else {
    const lower = abilities.join(', ').toLowerCase();
    let matched: Weapon['type'] | undefined;
    for (let i = 0; i < WEAPON_TYPE_KEYWORDS.length && matched === undefined; i += 1) {
      if (lower.indexOf(WEAPON_TYPE_KEYWORDS[i].keyword) !== -1) matched = WEAPON_TYPE_KEYWORDS[i].type;
    }
    if (matched === undefined) {
      // 10th edition has no weapon "type"; the schema field is a 9th-edition
      // holdover. When the source carries no type-like keyword we fall back to
      // 'Assault' and count it rather than inventing a classification.
      diagnostics.weaponTypeFallbacks += 1;
      type = 'Assault';
    } else {
      type = matched;
    }
  }

  const strength = toNumber(c.get('S'));
  if (strength === undefined) diagnostics.nonNumericStrength += 1;
  const ap = toNumber(c.get('AP'));
  if (ap === undefined) diagnostics.nonNumericAp += 1;

  const rangeRaw = c.get('Range');
  const rangeNum = toNumber(rangeRaw);
  const range: number | 'Melee' = melee || rangeNum === undefined ? 'Melee' : rangeNum;

  const weapon: Weapon = {
    id: slug(name),
    name,
    type,
    range,
    attacks: numberOrText(c.get('A')),
    strength: strength === undefined ? 0 : strength,
    armourPenetration: ap === undefined ? 0 : ap,
    damage: numberOrText(c.get('D')),
    abilities,
  };

  const skill = toNumber(c.get(melee ? 'WS' : 'BS'));
  if (skill !== undefined) {
    if (melee) weapon.weaponSkill = skill;
    else weapon.ballisticSkill = skill;
  }
  return weapon;
};

const collectWeapons = (
  index: SourceIndex,
  datasheet: XmlNode,
  diagnostics: RunDiagnostics
): Weapon[] => {
  const byId = new Map<string, Weapon>();
  walkSubtree(index, datasheet, diagnostics, 8, (node) => {
    const ranged = profilesOf(node, RANGED_PROFILE, index);
    for (let i = 0; i < ranged.length; i += 1) {
      const w = weaponFromProfile(ranged[i], false, diagnostics);
      if (w !== undefined && !byId.has(w.id)) byId.set(w.id, w);
    }
    const melee = profilesOf(node, MELEE_PROFILE, index);
    for (let i = 0; i < melee.length; i += 1) {
      const w = weaponFromProfile(melee[i], true, diagnostics);
      if (w !== undefined && !byId.has(w.id)) byId.set(w.id, w);
    }
  });
  return Array.from(byId.values());
};

/* ------------------------------------------------------------------ */
/* Abilities (verbatim)                                                */
/* ------------------------------------------------------------------ */

interface NamedAbility {
  name: string;
  description: string;
}

const collectAbilities = (
  index: SourceIndex,
  datasheet: XmlNode,
  diagnostics: RunDiagnostics
): NamedAbility[] => {
  const out = new Map<string, NamedAbility>();

  const addProfile = (profile: XmlNode): void => {
    const name = attr(profile, 'name');
    if (name === undefined || out.has(name)) return;
    const description = characteristics(profile).get('Description');
    if (description === undefined || description.trim() === '') return;
    out.set(name, { name, description: description.trim() });
  };

  // Abilities declared on the datasheet itself and on its model entries.
  walkSubtree(index, datasheet, diagnostics, 3, (node) => {
    const profiles = profilesOf(node, ABILITY_PROFILE, index);
    for (let i = 0; i < profiles.length; i += 1) addProfile(profiles[i]);
  });

  // Core / faction rules referenced by infoLink; `rule` nodes carry <description>.
  const infoLinks = listOf(datasheet, 'infoLinks', 'infoLink');
  for (let i = 0; i < infoLinks.length; i += 1) {
    const link = infoLinks[i];
    const target = resolve(index, attr(link, 'targetId'));
    if (target === undefined) {
      diagnostics.unresolvedInfoLinks += 1;
      continue;
    }
    const name = attr(target, 'name') || attr(link, 'name');
    if (name === undefined || out.has(name)) continue;
    const rawDescription = target.description;
    if (typeof rawDescription === 'string' && rawDescription.trim() !== '') {
      out.set(name, { name, description: rawDescription.trim() });
      continue;
    }
    if (attr(target, 'typeName') === ABILITY_PROFILE) addProfile(target);
  }

  return Array.from(out.values());
};

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Model groups                                                        */
/* ------------------------------------------------------------------ */

/** A statline and the Unit profile node it was read from (the model-type rule needs the profile's name). */
interface StatSource {
  stats: UnitStats;
  profile: XmlNode;
}

interface RawModelEntry {
  node: XmlNode;
  stats: UnitStats;
  /** The BSData Unit profile `stats` came from: the entry's own, one inherited from a wrapper group, or the datasheet's. */
  profile: XmlNode;
  bounds: Bounds;
  /** id of the selectionEntryGroup that wraps this model ('' when ungrouped). */
  wrapperId: string;
  /** ids of every selectionEntryGroup above this model, outermost first (the last is `wrapperId`). */
  wrapperPath: string[];
  /** Constraints of the selectionEntryGroup that wraps this model, if any. */
  wrapperBounds: Bounds;
  /** `pts` declared on the model entry itself (BSData's per-model pricing form). */
  ownCost: number;
  /** The entryLink that reached the model entry, when it was found through one (`node` is then a merged copy). */
  linkNode?: XmlNode;
}

const ptsCostOf = (node: XmlNode): number => {
  const costs = listOf(node, 'costs', 'cost');
  for (let i = 0; i < costs.length; i += 1) {
    if (attr(costs[i], 'name') !== 'pts') continue;
    const value = toNumber(attr(costs[i], 'value'));
    if (value !== undefined) return value;
  }
  return 0;
};

/**
 * A model group is a nested `selectionEntry type="model"` that carries its own
 * `Unit` profile plus its own min/max selection constraints. Single-model
 * datasheets (characters) are themselves `type="model"` and yield one group.
 */
const collectModelEntries = (index: SourceIndex, datasheet: XmlNode, diagnostics: RunDiagnostics): RawModelEntry[] => {
  const entries: RawModelEntry[] = [];
  const seen = new Set<string>();

  const ownProfile = profilesOf(datasheet, UNIT_PROFILE, index)[0];
  const datasheetType = attr(datasheet, 'type');

  /** Statline declared on `node` itself, if any, with the profile it came from. */
  const ownStats = (node: XmlNode): StatSource | undefined => {
    const profile = profilesOf(node, UNIT_PROFILE, index)[0];
    if (profile === undefined) return undefined;
    const stats = statsFromProfile(profile);
    return stats === undefined ? undefined : { stats, profile };
  };

  const descend = (
    node: XmlNode,
    depth: number,
    wrapperId: string,
    wrapperBounds: Bounds,
    inherited: StatSource | undefined,
    wrapperPath: string[]
  ): void => {
    if (depth > 4) return;
    const name = attr(node, 'name');
    if (name !== undefined && META_SUBTREES.indexOf(name) !== -1) return;

    const children = listOf(node, 'selectionEntries', 'selectionEntry');
    const groups = listOf(node, 'selectionEntryGroups', 'selectionEntryGroup');
    const links = listOf(node, 'entryLinks', 'entryLink');

    for (let i = 0; i < children.length; i += 1) {
      consider(children[i], depth + 1, wrapperId, wrapperBounds, inherited, wrapperPath);
    }
    for (let i = 0; i < links.length; i += 1) {
      const linkName = attr(links[i], 'name');
      if (linkName !== undefined && META_SUBTREES.indexOf(linkName) !== -1) continue;
      const target = resolve(index, attr(links[i], 'targetId'));
      if (target === undefined) {
        diagnostics.unresolvedEntryLinks += 1;
        continue;
      }
      if (attr(target, 'type') !== 'model') continue;
      // Constraints declared on the link override the shared entry's own.
      const merged: XmlNode = { ...target };
      if (isNode(links[i].constraints)) merged.constraints = links[i].constraints;
      consider(merged, depth + 1, wrapperId, wrapperBounds, inherited, wrapperPath, links[i]);
    }
    for (let i = 0; i < groups.length; i += 1) {
      const groupName = attr(groups[i], 'name');
      if (groupName !== undefined && META_SUBTREES.indexOf(groupName) !== -1) continue;
      // Several datasheets hang the shared statline on the wrapping group rather
      // than on each model entry (e.g. Space Wolves Wulfen); inherit it downward.
      const groupStats = ownStats(groups[i]);
      descend(
        groups[i],
        depth + 1,
        attr(groups[i], 'id') || '',
        selectionBounds(groups[i]),
        groupStats === undefined ? inherited : groupStats,
        wrapperPath.concat(attr(groups[i], 'id') || '')
      );
    }
  };

  const consider = (
    node: XmlNode,
    depth: number,
    wrapperId: string,
    wrapperBounds: Bounds,
    inherited: StatSource | undefined,
    wrapperPath: string[],
    linkNode?: XmlNode
  ): void => {
    if (attr(node, 'type') !== 'model') {
      descend(node, depth, wrapperId, wrapperBounds, inherited, wrapperPath);
      return;
    }
    const declared = ownStats(node);
    const source = declared === undefined ? inherited : declared;
    if (source === undefined) {
      descend(node, depth, wrapperId, wrapperBounds, inherited, wrapperPath);
      return;
    }
    const id = attr(node, 'id');
    if (id !== undefined) {
      if (seen.has(id)) return;
      seen.add(id);
    }
    const entry: RawModelEntry = {
      node,
      stats: source.stats,
      profile: source.profile,
      bounds: selectionBounds(node),
      wrapperId,
      wrapperPath,
      wrapperBounds,
      ownCost: ptsCostOf(node),
    };
    if (linkNode !== undefined) entry.linkNode = linkNode;
    entries.push(entry);
  };

  if (datasheetType === 'model' && ownProfile !== undefined) {
    const stats = statsFromProfile(ownProfile);
    if (stats !== undefined) {
      entries.push({
        node: datasheet,
        stats,
        profile: ownProfile,
        bounds: { min: 1, max: 1 },
        wrapperId: '',
        wrapperPath: [],
        wrapperBounds: {},
        ownCost: 0,
      });
    }
  }
  const ownStatsOfDatasheet = ownProfile === undefined ? undefined : statsFromProfile(ownProfile);
  descend(
    datasheet,
    0,
    '',
    {},
    ownProfile === undefined || ownStatsOfDatasheet === undefined ? undefined : { stats: ownStatsOfDatasheet, profile: ownProfile },
    []
  );

  // A unit-typed datasheet with no nested model entries but its own Unit profile
  // (e.g. most vehicles) is a single implicit model group.
  if (entries.length === 0 && ownProfile !== undefined) {
    const stats = statsFromProfile(ownProfile);
    if (stats !== undefined) {
      entries.push({
        node: datasheet,
        stats,
        profile: ownProfile,
        bounds: { min: 1, max: 1 },
        wrapperId: '',
        wrapperPath: [],
        wrapperBounds: {},
        ownCost: 0,
      });
    }
  }
  return entries;
};


/* ------------------------------------------------------------------ */
/* Point tiers                                                         */
/* ------------------------------------------------------------------ */

interface CostModifier {
  kind: 'set' | 'increment' | 'decrement';
  value: number;
  threshold: number;
}

const gatherModifiers = (node: XmlNode): XmlNode[] => {
  let out = listOf(node, 'modifiers', 'modifier');
  const groups = listOf(node, 'modifierGroups', 'modifierGroup');
  for (let i = 0; i < groups.length; i += 1) {
    out = out.concat(listOf(groups[i], 'modifiers', 'modifier'));
  }
  return out;
};

/**
 * Reads the datasheet's point cost modifiers. Only the simple shape
 * `<modifier type="set|increment|decrement" field="<ptsTypeId>">` gated by a single
 * `atLeast` / `greaterThan` `selections` condition is understood. Everything else
 * (repeat-driven per-model costs, multi-condition groups) is counted as unsupported.
 */
const readCostModifiers = (
  datasheet: XmlNode,
  ptsTypeId: string,
  diagnostics: RunDiagnostics
): CostModifier[] => {
  const out: CostModifier[] = [];
  const modifiers = gatherModifiers(datasheet);

  for (let i = 0; i < modifiers.length; i += 1) {
    const modifier = modifiers[i];
    if (attr(modifier, 'field') !== ptsTypeId) continue;
    const kindRaw = attr(modifier, 'type');
    if (kindRaw !== 'set' && kindRaw !== 'increment' && kindRaw !== 'decrement') {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const value = toNumber(attr(modifier, 'value'));
    if (value === undefined) {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    if (isNode(modifier.repeats)) {
      // Repeat-driven costs are per-N-models pricing. TABLETOP_RULES.md forbids
      // synthesising per-model pricing, so these are reported, not guessed.
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const conditions = listOf(modifier, 'conditions', 'condition');
    if (conditions.length !== 1) {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const condition = conditions[0];
    if (attr(condition, 'field') !== 'selections') {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const conditionValue = toNumber(attr(condition, 'value'));
    if (conditionValue === undefined) {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    const conditionType = attr(condition, 'type');
    let threshold: number;
    if (conditionType === 'atLeast') threshold = conditionValue;
    else if (conditionType === 'greaterThan') threshold = conditionValue + 1;
    else {
      diagnostics.unsupportedCostModifiers += 1;
      continue;
    }
    out.push({ kind: kindRaw, value, threshold });
  }
  return out;
};

const costAtTotal = (base: number, modifiers: CostModifier[], total: number): number => {
  let cost = base;
  const applicable = modifiers.filter((m) => total >= m.threshold);
  // `set` wins over increments; apply the highest-threshold `set` first.
  const sets = applicable.filter((m) => m.kind === 'set').sort((a, b) => a.threshold - b.threshold);
  if (sets.length > 0) cost = sets[sets.length - 1].value;
  for (let i = 0; i < applicable.length; i += 1) {
    if (applicable[i].kind === 'increment') cost += applicable[i].value;
    if (applicable[i].kind === 'decrement') cost -= applicable[i].value;
  }
  return cost;
};

/** Spreads `total` models across groups: each at min, surplus to the biggest headroom. */
const compositionFor = (groups: ModelGroup[], total: number): Record<string, number> => {
  const counts: Record<string, number> = {};
  let assigned = 0;
  for (let i = 0; i < groups.length; i += 1) {
    counts[groups[i].id] = groups[i].minQuantity;
    assigned += groups[i].minQuantity;
  }
  let remaining = total - assigned;
  if (remaining <= 0) return counts;

  const order = groups
    .slice()
    .sort((a, b) => b.maxQuantity - b.minQuantity - (a.maxQuantity - a.minQuantity));
  for (let i = 0; i < order.length && remaining > 0; i += 1) {
    const headroom = order[i].maxQuantity - order[i].minQuantity;
    const take = Math.min(headroom, remaining);
    counts[order[i].id] += take;
    remaining -= take;
  }
  return counts;
};

/* ------------------------------------------------------------------ */
/* Role                                                                */
/* ------------------------------------------------------------------ */

const roleFor = (categoryNames: string[]): UnitRole => {
  const has = (name: string): boolean => categoryNames.indexOf(name) !== -1;
  if (has('Aircraft')) return 'FLYER';
  if (has('Dedicated Transport')) return 'DEDICATED_TRANSPORT';
  if (has('Battleline')) return 'TROOPS';
  if (has('Character') || has('Epic Hero')) return 'HQ';
  if (has('Vehicle') || has('Monster') || has('Fortification') || has('Titanic')) {
    return 'HEAVY_SUPPORT';
  }
  if (has('Mounted') || has('Beast') || has('Swarm') || has('Drone')) return 'FAST_ATTACK';
  return 'ELITES';
};

/* ------------------------------------------------------------------ */
/* Datasheet -> Unit                                                   */
/* ------------------------------------------------------------------ */

/** The Unit profile of a model entry as the model-type rule reads it: the name and the six raw characteristics. */
const modelProfileOf = (profile: XmlNode): ModelProfile => {
  const c = characteristics(profile);
  const text = (key: string): string => c.get(key) ?? '';
  return {
    name: attr(profile, 'name') ?? '',
    M: text('M'),
    T: text('T'),
    SV: text('SV'),
    W: text('W'),
    LD: text('LD'),
    OC: text('OC'),
  };
};

const buildUnit = (
  index: SourceIndex,
  datasheet: XmlNode,
  faction: string,
  usedUnitIds: Set<string>,
  diagnostics: RunDiagnostics
): Unit | undefined => {
  const name = attr(datasheet, 'name');
  if (name === undefined) return undefined;

  const categoryNames = listOf(datasheet, 'categoryLinks', 'categoryLink')
    .map((c) => attr(c, 'name'))
    .filter((c): c is string => c !== undefined);

  const modelEntries = collectModelEntries(index, datasheet, diagnostics);
  const usedGroupIds = new Set<string>();
  const bareGroups = modelEntries.map((entry) => {
    const groupName = attr(entry.node, 'name') || name;
    return {
      entry,
      id: uniqueId(slug(groupName), usedGroupIds),
      name: groupName,
    };
  });

  const maxGroupSize = bareGroups.reduce(
    (acc, g) => Math.max(acc, g.entry.bounds.max === undefined ? 1 : g.entry.bounds.max),
    0
  );

  const modelGroups: Record<string, ModelGroup> = {};
  const orderedGroups: ModelGroup[] = [];
  const limitInputs: LimitModelInput[] = [];
  for (let i = 0; i < bareGroups.length; i += 1) {
    const { entry, id, name: groupName } = bareGroups[i];
    const min = entry.bounds.min === undefined ? (bareGroups.length === 1 ? 1 : 0) : entry.bounds.min;
    const max = entry.bounds.max === undefined ? Math.max(min, 1) : entry.bounds.max;
    // 'leader' only where the source structurally supports it: a max-1 group
    // sitting alongside a larger group in the same unit. Otherwise 'follower'.
    const category: ModelGroup['category'] =
      bareGroups.length > 1 && max === 1 && maxGroupSize > 1 ? 'leader' : 'follower';
    const wargear = buildWargear(index, entry.node, diagnostics, faction + ' / ' + name + ' / ' + groupName, attr(datasheet, 'id'));
    const group: ModelGroup = {
      id,
      name: groupName,
      category,
      stats: entry.stats,
      minQuantity: min,
      maxQuantity: max,
      availableOptions: wargear.options,
      equippedWargear: wargear.equipped,
    };
    if (wargear.groups.length > 0) group.wargearGroups = wargear.groups;
    if (wargear.equipped.length > 0) group.wargearNames = wargear.names;
    modelGroups[id] = group;
    orderedGroups.push(group);
    const limitInput: LimitModelInput = { group, node: entry.node, wrapperId: entry.wrapperId, wrapperPath: entry.wrapperPath, build: wargear };
    if (entry.linkNode !== undefined) limitInput.linkNode = entry.linkNode;
    limitInputs.push(limitInput);
  }
  attachLimits(index, datasheet, { name, faction }, limitInputs, diagnostics);

  const stats =
    orderedGroups.length > 0
      ? orderedGroups[0].stats
      : { movement: 0, toughness: 0, save: '-', wounds: 0, leadership: '-', objectiveControl: 0 };
  if (orderedGroups.length === 0) diagnostics.datasheetsWithoutStats.push(faction + ' / ' + name);

  const weapons = collectWeapons(index, datasheet, diagnostics);
  if (weapons.length === 0) diagnostics.datasheetsWithoutWeapons.push(faction + ' / ' + name);

  const abilities = collectAbilities(index, datasheet, diagnostics);

  // --- points -------------------------------------------------------
  const basePoints = ptsCostOf(datasheet);
  const costModifiers = readCostModifiers(datasheet, index.ptsTypeId, diagnostics);

  // Squad-size bounds come from the selectionEntryGroup that wraps each set of
  // model entries ("bucket"); ungrouped model entries form their own bucket. The
  // wrapper's own min/max is authoritative over the sum of its members'.
  const buckets = new Map<string, { min: number; max: number; wrapper: Bounds }>();
  for (let i = 0; i < bareGroups.length; i += 1) {
    const entry = bareGroups[i].entry;
    const key = entry.wrapperId === '' ? 'ungrouped:' + bareGroups[i].id : entry.wrapperId;
    const group = modelGroups[bareGroups[i].id];
    const current = buckets.get(key);
    if (current === undefined) {
      buckets.set(key, {
        min: group.minQuantity,
        max: group.maxQuantity,
        wrapper: entry.wrapperBounds,
      });
    } else {
      current.min += group.minQuantity;
      current.max += group.maxQuantity;
    }
  }
  let totalMin = 0;
  let totalMax = 0;
  Array.from(buckets.values()).forEach((bucket) => {
    totalMin += bucket.wrapper.min === undefined ? bucket.min : bucket.wrapper.min;
    totalMax +=
      bucket.wrapper.max === undefined ? bucket.max : Math.min(bucket.wrapper.max, bucket.max);
  });
  totalMin = Math.max(1, totalMin);
  totalMax = Math.max(totalMin, totalMax);

  // Some datasheets (mostly 1-3 identical walkers/bikes) price per model in the
  // source: unit cost 0, each model entry carries its own `pts`. That is the
  // source's own pricing, not a per-model formula we invented, so it is evaluated
  // per composition — and every such unit is listed in the diagnostics.
  const groupCosts: Record<string, number> = {};
  let hasPerModelCost = false;
  for (let i = 0; i < bareGroups.length; i += 1) {
    groupCosts[bareGroups[i].id] = bareGroups[i].entry.ownCost;
    if (bareGroups[i].entry.ownCost > 0) hasPerModelCost = true;
  }
  const usePerModelCost = basePoints === 0 && hasPerModelCost;
  if (usePerModelCost) diagnostics.perModelCostedUnits.push(faction + ' / ' + name);

  // Candidate totals: the declared bounds plus each cost threshold and the model
  // count immediately below it. Nothing between thresholds is interpolated —
  // except for per-model-costed units, where every legal size has its own cost.
  const candidates: number[] = [totalMin, totalMax];
  for (let i = 0; i < costModifiers.length; i += 1) {
    candidates.push(costModifiers[i].threshold - 1, costModifiers[i].threshold);
  }
  if (usePerModelCost) {
    for (let t = totalMin; t <= Math.min(totalMax, 60); t += 1) candidates.push(t);
  }
  const totals = Array.from(new Set(candidates.filter((t) => t >= totalMin && t <= totalMax))).sort(
    (a, b) => a - b
  );

  const pointsForTotal = (total: number, composition: Record<string, number>): number => {
    let points = costAtTotal(basePoints, costModifiers, total);
    if (!usePerModelCost) return points;
    const ids = Object.keys(composition);
    for (let i = 0; i < ids.length; i += 1) {
      points += composition[ids[i]] * (groupCosts[ids[i]] === undefined ? 0 : groupCosts[ids[i]]);
    }
    return points;
  };

  // Collapse to one tier per distinct cost, keeping the largest legal model count
  // for that cost — that is the real 10th-edition tier breakpoint.
  const byCost = new Map<number, Record<string, number>>();
  for (let i = 0; i < totals.length; i += 1) {
    const composition = compositionFor(orderedGroups, totals[i]);
    byCost.set(pointsForTotal(totals[i], composition), composition);
  }
  const pointTiers: UnitPointTier[] = Array.from(byCost.entries())
    .map(([points, composition]) => ({ composition, points }))
    .sort((a, b) => a.points - b.points);

  // --- model types (task 8.02) ----------------------------------------
  // Which loadout groups are one model type on the printed datasheet; needs the tiers (rule R2).
  // `typeId` / `typeName` are the ModelGroup fields; not BSData's profile attribute `typeName`.
  const datasheetId = attr(datasheet, 'id');
  if (datasheetId === undefined) throw new Error('datasheet without id: ' + faction + ' / ' + name);
  const modelTypes = assignModelTypes(
    datasheetId,
    orderedGroups.map((group, i) => Object.assign({}, group, { profile: modelProfileOf(bareGroups[i].entry.profile) })),
    pointTiers.map((tier) => tier.composition)
  );
  modelTypes.forEach((type) => {
    type.groupIds.forEach((groupId) => {
      modelGroups[groupId].typeId = type.typeId;
      modelGroups[groupId].typeName = type.typeName;
    });
  });

  // --- costed upgrades ---------------------------------------------
  const options: UnitOption[] = [];
  const usedOptionIds = new Set<string>();
  walkSubtree(index, datasheet, diagnostics, 4, (node) => {
    if (attr(node, 'type') !== 'upgrade') return;
    const optionName = attr(node, 'name');
    if (optionName === undefined) return;
    const optionCosts = listOf(node, 'costs', 'cost');
    for (let i = 0; i < optionCosts.length; i += 1) {
      if (attr(optionCosts[i], 'name') !== 'pts') continue;
      const value = toNumber(attr(optionCosts[i], 'value'));
      if (value === undefined || value === 0) continue;
      options.push({ id: uniqueId(slug(optionName), usedOptionIds), name: optionName, points: value });
    }
  });

  // `basePoints` is the legacy flat fallback; the lowest real tier is the honest
  // value when the datasheet itself carries no unit-level cost.
  const effectiveBasePoints =
    basePoints > 0 ? basePoints : pointTiers.length > 0 ? pointTiers[0].points : 0;
  if (effectiveBasePoints <= 0) diagnostics.datasheetsWithoutPoints.push(faction + ' / ' + name);

  return {
    id: uniqueId(slug(name), usedUnitIds),
    name,
    faction,
    role: roleFor(categoryNames),
    basePoints: effectiveBasePoints,
    stats,
    options,
    weapons,
    abilities,
    modelGroups,
    pointTiers,
  };
};

/* ------------------------------------------------------------------ */
/* Datasheet discovery                                                 */
/* ------------------------------------------------------------------ */

const discoverDatasheets = (index: SourceIndex, catalogue: Catalogue, diagnostics: RunDiagnostics): XmlNode[] => {
  const out: XmlNode[] = [];
  const seen = new Set<string>();

  const consider = (node: XmlNode): void => {
    const type = attr(node, 'type');
    if (type !== 'unit' && type !== 'model') return;
    const id = attr(node, 'id');
    if (id === undefined || seen.has(id)) return;
    seen.add(id);
    out.push(node);
  };

  const links = listOf(catalogue.root, 'entryLinks', 'entryLink');
  for (let i = 0; i < links.length; i += 1) {
    const target = resolve(index, attr(links[i], 'targetId'));
    if (target === undefined) {
      diagnostics.unresolvedEntryLinks += 1;
      continue;
    }
    consider(target);
  }
  const inline = listOf(catalogue.root, 'selectionEntries', 'selectionEntry');
  for (let i = 0; i < inline.length; i += 1) consider(inline[i]);

  return out;
};

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

interface FactionReport {
  faction: string;
  file: string;
  units: number;
  completeStats: number;
  withWeapons: number;
  withAbilities: number;
  withPointTiers: number;
  multiGroup: number;
  leaderGroups: number;
  zeroPoints: number;
  badStats: number;
  badWeapons: number;
  schemaErrors: string[];
}

const isValidStats = (value: unknown): boolean => {
  if (!isNode(value)) return false;
  const s = value as unknown as UnitStats;
  return (
    typeof s.movement === 'number' &&
    Number.isFinite(s.movement) &&
    typeof s.toughness === 'number' &&
    Number.isFinite(s.toughness) &&
    typeof s.wounds === 'number' &&
    Number.isFinite(s.wounds) &&
    typeof s.objectiveControl === 'number' &&
    Number.isFinite(s.objectiveControl) &&
    (typeof s.save === 'number' || typeof s.save === 'string') &&
    (typeof s.leadership === 'number' || typeof s.leadership === 'string')
  );
};

/**
 * Names of selectionEntryGroups that nest other groups ("Wargear Options", "Wargear"):
 * wrappers of slots, never items. No emitted option may carry one of these names (the
 * fake "Wargear Options" option of the first 6.9a cut). Groups are not checked: real
 * slots share names such as "Weapon 2" with wrappers elsewhere. Set before validating,
 * from the BSData sources; undefined skips the check.
 */
let WRAPPER_GROUP_NAMES: Set<string> | undefined;

const collectWrapperNames = (index: SourceIndex): Set<string> => {
  const names = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!isNode(node)) return;
    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i].indexOf('@_') === 0) continue;
      if (keys[i] === 'selectionEntryGroup') {
        const groups = asArray(node[keys[i]]);
        for (let g = 0; g < groups.length; g += 1) {
          const name = attr(groups[g], 'name');
          if (name !== undefined && listOf(groups[g], 'selectionEntryGroups', 'selectionEntryGroup').length > 0) names.add(name);
        }
      }
      walk(node[keys[i]]);
    }
  };
  index.catalogues.forEach((c) => walk(c.root));
  return names;
};

const validateUnit = (unit: Unit, errors: string[]): void => {
  const where = unit.faction + ' / ' + unit.name + ': ';
  if (typeof unit.id !== 'string' || unit.id === '') errors.push(where + 'missing id');
  if (typeof unit.name !== 'string' || unit.name === '') errors.push(where + 'missing name');
  if (typeof unit.faction !== 'string' || unit.faction === '') errors.push(where + 'missing faction');
  const roles: UnitRole[] = [
    'HQ',
    'TROOPS',
    'ELITES',
    'FAST_ATTACK',
    'HEAVY_SUPPORT',
    'FLYER',
    'DEDICATED_TRANSPORT',
  ];
  if (roles.indexOf(unit.role) === -1) errors.push(where + 'invalid role ' + String(unit.role));
  if (typeof unit.basePoints !== 'number' || !Number.isFinite(unit.basePoints)) {
    errors.push(where + 'basePoints is not a finite number');
  }
  if (!isValidStats(unit.stats)) errors.push(where + 'malformed stats');
  if (!Array.isArray(unit.options)) errors.push(where + 'options is not an array');
  if (!Array.isArray(unit.weapons)) errors.push(where + 'weapons is not an array');
  if (!Array.isArray(unit.abilities)) errors.push(where + 'abilities is not an array');

  const weaponTypes: Weapon['type'][] = ['Pistol', 'Assault', 'Rapid Fire', 'Heavy', 'Melee', 'Grenade'];
  for (let i = 0; i < unit.weapons.length; i += 1) {
    const w = unit.weapons[i];
    if (weaponTypes.indexOf(w.type) === -1) errors.push(where + 'weapon ' + w.name + ' invalid type');
    if (typeof w.strength !== 'number' || !Number.isFinite(w.strength)) {
      errors.push(where + 'weapon ' + w.name + ' invalid strength');
    }
    if (typeof w.armourPenetration !== 'number' || !Number.isFinite(w.armourPenetration)) {
      errors.push(where + 'weapon ' + w.name + ' invalid AP');
    }
    if (!Array.isArray(w.abilities)) errors.push(where + 'weapon ' + w.name + ' abilities not array');
  }

  const groups = unit.modelGroups;
  if (groups === undefined || Object.keys(groups).length === 0) {
    errors.push(where + 'no modelGroups');
  } else {
    const ids = Object.keys(groups);
    for (let i = 0; i < ids.length; i += 1) {
      const g = groups[ids[i]];
      if (g.id !== ids[i]) errors.push(where + 'modelGroup key/id mismatch on ' + ids[i]);
      if (g.category !== 'leader' && g.category !== 'follower') {
        errors.push(where + 'modelGroup ' + g.id + ' invalid category');
      }
      if (!isValidStats(g.stats)) errors.push(where + 'modelGroup ' + g.id + ' malformed stats');
      if (typeof g.minQuantity !== 'number' || typeof g.maxQuantity !== 'number') {
        errors.push(where + 'modelGroup ' + g.id + ' invalid quantities');
      } else if (g.minQuantity > g.maxQuantity) {
        errors.push(where + 'modelGroup ' + g.id + ' min > max');
      }
      if (!Array.isArray(g.availableOptions)) errors.push(where + 'modelGroup ' + g.id + ' options not array');
      if (!Array.isArray(g.equippedWargear)) errors.push(where + 'modelGroup ' + g.id + ' wargear not array');
      if (Array.isArray(g.availableOptions) && Array.isArray(g.equippedWargear)) {
        const groupIds = new Set<string>((g.wargearGroups || []).map((w) => w.id));
        if (groupIds.size !== (g.wargearGroups || []).length) errors.push(where + 'modelGroup ' + g.id + ' has duplicate wargear group ids');
        const optionIds = new Set<string>(g.availableOptions.map((o) => o.id));
        if (optionIds.size !== g.availableOptions.length) errors.push(where + 'modelGroup ' + g.id + ' has duplicate option ids');
        const wrappers = WRAPPER_GROUP_NAMES;
        for (let o = 0; o < g.availableOptions.length; o += 1) {
          const option = g.availableOptions[o];
          if (option.name === undefined || option.name === '') errors.push(where + 'option ' + option.id + ' has no name');
          if (wrappers !== undefined && option.name !== undefined && wrappers.has(option.name)) {
            errors.push(where + 'option ' + option.id + ' is named like a wrapper group (' + option.name + ')');
          }
          const excl = option.exclusiveWith || [];
          for (let x = 0; x < excl.length; x += 1) {
            if (!optionIds.has(excl[x])) errors.push(where + 'option ' + option.id + ' exclusiveWith dangling ' + excl[x]);
          }
          if (option.unitMax !== undefined && !(Number.isInteger(option.unitMax) && option.unitMax > 0)) {
            errors.push(where + 'option ' + option.id + ' has invalid unitMax');
          }
          if (option.groupId === undefined || !groupIds.has(option.groupId)) {
            errors.push(where + 'option ' + option.id + ' has unresolved groupId');
          }
        }
        const choiceGroups = g.wargearGroups || [];
        for (let w = 0; w < choiceGroups.length; w += 1) {
          // A group's min must be reachable: its options' caps (own max, else the group's) must sum to it.
          // An option whose max a modifier can raise (limitModifiers) counts at the group's cap: its own max is only the base.
          const cg = choiceGroups[w];
          if (cg.min > 0 && cg.max !== null) {
            let capSum = 0;
            for (let o = 0; o < g.availableOptions.length; o += 1) {
              if (g.availableOptions[o].groupId !== cg.id) continue;
              const own = g.availableOptions[o].max;
              const raised = (g.availableOptions[o].limitModifiers || []).some((m) => m.field === 'max' && (m.op === 'add' || m.value > 0));
              capSum += own !== undefined && !raised ? own : cg.max;
            }
            if (cg.min > capSum) errors.push(where + 'group ' + cg.id + ' min ' + String(cg.min) + ' exceeds option caps ' + String(capSum));
          }
          for (let d = 0; d < cg.defaultOptionIds.length; d += 1) {
            const hit = g.availableOptions.filter((o) => o.id === cg.defaultOptionIds[d]);
            if (hit.length === 0) errors.push(where + 'group ' + cg.id + ' default is not an option');
            else if (hit[0].groupId !== cg.id) errors.push(where + 'group ' + cg.id + ' default belongs to another group');
          }
          const replaced = cg.replaces || [];
          for (let r = 0; r < replaced.length; r += 1) {
            if (g.equippedWargear.indexOf(replaced[r]) === -1) errors.push(where + 'group ' + cg.id + ' replaces ' + replaced[r] + ' which is not equipped');
          }
        }
        for (let e = 0; e < g.equippedWargear.length; e += 1) {
          if (g.wargearNames === undefined || g.wargearNames[g.equippedWargear[e]] === undefined) {
            errors.push(where + 'equipped ' + g.equippedWargear[e] + ' has no wargearNames entry');
          }
        }
      }
    }
  }

  const tiers = unit.pointTiers;
  if (tiers === undefined || tiers.length === 0) {
    errors.push(where + 'no pointTiers');
  } else {
    for (let i = 0; i < tiers.length; i += 1) {
      if (typeof tiers[i].points !== 'number' || !Number.isFinite(tiers[i].points) || tiers[i].points <= 0) {
        errors.push(where + 'pointTier ' + String(i) + ' has non-positive/NaN points');
      }
      const compKeys = Object.keys(tiers[i].composition);
      if (compKeys.length === 0) errors.push(where + 'pointTier ' + String(i) + ' empty composition');
      for (let k = 0; k < compKeys.length; k += 1) {
        if (groups === undefined || groups[compKeys[k]] === undefined) {
          errors.push(where + 'pointTier references unknown group ' + compKeys[k]);
        }
      }
    }
  }
};

const reportFor = (faction: string, file: string, units: Unit[]): FactionReport => {
  const report: FactionReport = {
    faction,
    file,
    units: units.length,
    completeStats: 0,
    withWeapons: 0,
    withAbilities: 0,
    withPointTiers: 0,
    multiGroup: 0,
    leaderGroups: 0,
    zeroPoints: 0,
    badStats: 0,
    badWeapons: 0,
    schemaErrors: [],
  };

  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i];
    if (isValidStats(unit.stats)) report.completeStats += 1;
    else report.badStats += 1;
    if (unit.weapons.length > 0) report.withWeapons += 1;
    if (unit.abilities.length > 0) report.withAbilities += 1;
    if (unit.pointTiers !== undefined && unit.pointTiers.length > 0) report.withPointTiers += 1;
    if (unit.modelGroups !== undefined && Object.keys(unit.modelGroups).length > 1) report.multiGroup += 1;
    if (unit.modelGroups !== undefined) {
      const ids = Object.keys(unit.modelGroups);
      for (let g = 0; g < ids.length; g += 1) {
        if (unit.modelGroups[ids[g]].category === 'leader') {
          report.leaderGroups += 1;
          break;
        }
      }
    }
    if (!Number.isFinite(unit.basePoints) || unit.basePoints <= 0) report.zeroPoints += 1;
    for (let w = 0; w < unit.weapons.length; w += 1) {
      const weapon = unit.weapons[w];
      if (!Number.isFinite(weapon.strength) || !Number.isFinite(weapon.armourPenetration)) {
        report.badWeapons += 1;
        break;
      }
    }
    validateUnit(unit, report.schemaErrors);
  }
  return report;
};

const readJsonUnits = (file: string): Unit[] => {
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed) ? (parsed as Unit[]) : [];
};

const v2Counts = (): Map<string, number> => {
  const counts = new Map<string, number>();
  if (!fs.existsSync(V2_DIR)) return counts;
  const files = fs.readdirSync(V2_DIR).filter((f) => f.endsWith('.json'));
  for (let i = 0; i < files.length; i += 1) {
    counts.set(files[i], readJsonUnits(path.join(V2_DIR, files[i])).length);
  }
  return counts;
};

const printReports = (reports: FactionReport[]): void => {
  const v2 = v2Counts();
  const pad = (value: string | number, width: number): string => {
    const s = String(value);
    return s.length >= width ? s : s + ' '.repeat(width - s.length);
  };
  const padLeft = (value: string | number, width: number): string => {
    const s = String(value);
    return s.length >= width ? s : ' '.repeat(width - s.length) + s;
  };

  console.log('');
  console.log('FACTION                     v3   v2  stats  weap  abil  tiers  >1grp  ldr  0pts  errs');
  console.log('-'.repeat(88));
  let totals = { v3: 0, v2: 0, stats: 0, weap: 0, abil: 0, tiers: 0, multi: 0, ldr: 0, zero: 0, err: 0 };
  for (let i = 0; i < reports.length; i += 1) {
    const r = reports[i];
    const legacy = v2.get(r.file) === undefined ? 0 : (v2.get(r.file) as number);
    totals = {
      v3: totals.v3 + r.units,
      v2: totals.v2 + legacy,
      stats: totals.stats + r.completeStats,
      weap: totals.weap + r.withWeapons,
      abil: totals.abil + r.withAbilities,
      tiers: totals.tiers + r.withPointTiers,
      multi: totals.multi + r.multiGroup,
      ldr: totals.ldr + r.leaderGroups,
      zero: totals.zero + r.zeroPoints,
      err: totals.err + r.schemaErrors.length,
    };
    console.log(
      pad(r.faction, 24) +
        padLeft(r.units, 5) +
        padLeft(legacy, 5) +
        padLeft(r.completeStats, 7) +
        padLeft(r.withWeapons, 6) +
        padLeft(r.withAbilities, 6) +
        padLeft(r.withPointTiers, 7) +
        padLeft(r.multiGroup, 7) +
        padLeft(r.leaderGroups, 5) +
        padLeft(r.zeroPoints, 6) +
        padLeft(r.schemaErrors.length, 6)
    );
  }
  console.log('-'.repeat(88));
  console.log(
    pad('TOTAL', 24) +
      padLeft(totals.v3, 5) +
      padLeft(totals.v2, 5) +
      padLeft(totals.stats, 7) +
      padLeft(totals.weap, 6) +
      padLeft(totals.abil, 6) +
      padLeft(totals.tiers, 7) +
      padLeft(totals.multi, 7) +
      padLeft(totals.ldr, 5) +
      padLeft(totals.zero, 6) +
      padLeft(totals.err, 6)
  );

  const allErrors: string[] = [];
  for (let i = 0; i < reports.length; i += 1) {
    for (let e = 0; e < reports[i].schemaErrors.length; e += 1) allErrors.push(reports[i].schemaErrors[e]);
  }
  if (allErrors.length > 0) {
    console.log('');
    console.log('SCHEMA / DATA ERRORS (' + String(allErrors.length) + ' total, first 40 shown):');
    for (let i = 0; i < Math.min(40, allErrors.length); i += 1) console.log('  - ' + allErrors[i]);
  }
};

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

const runValidateOnly = (): void => {
  if (!fs.existsSync(OUT_DIR)) {
    console.error('No staging output at ' + OUT_DIR + '. Run without --validate first.');
    process.exitCode = 1;
    return;
  }
  if (fs.existsSync(RAW_DIR)) {
    console.log('Reading BSData for the wrapper-name check...');
    WRAPPER_GROUP_NAMES = collectWrapperNames(loadSources());
  } else {
    console.log('raw-data/ not found: wrapper-name check skipped.');
  }
  const files = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith('.json'));
  const reports: FactionReport[] = [];
  for (let i = 0; i < files.length; i += 1) {
    const units = readJsonUnits(path.join(OUT_DIR, files[i]));
    reports.push(reportFor(units.length > 0 ? units[0].faction : files[i], files[i], units));
  }
  printReports(reports);
};

/* ------------------------------------------------------------------ */
/* Chapter overlays (task 6.12)                                        */
/* ------------------------------------------------------------------ */

/** The base roster that chapter catalogues import via `catalogueLink`. */
const CHAPTER_BASE_FACTION = 'Space Marines';

interface ChapterOverlay {
  baseFaction: string;
  excludedBaseUnitIds: string[];
}

const OVERLAY_FILE = path.join(REPO_ROOT, 'src', 'data', 'chapterOverlays.json');

/**
 * Three-valued evaluation of one BSData condition for a given primary catalogue.
 * Only `instanceOf` / `notInstanceOf` on `primary-catalogue` `selections` with value 1
 * are understood; anything else is `undefined` (cannot decide).
 */
const evalCondition = (cond: XmlNode, chapterId: string): boolean | undefined => {
  const type = attr(cond, 'type');
  if (attr(cond, 'scope') !== 'primary-catalogue' || attr(cond, 'field') !== 'selections') return undefined;
  if (attr(cond, 'value') !== '1') return undefined;
  const isChapter = attr(cond, 'childId') === chapterId;
  if (type === 'instanceOf') return isChapter;
  if (type === 'notInstanceOf') return !isChapter;
  return undefined;
};

/** Evaluates a container's `conditions` + `conditionGroups`. `mode` is how the children combine. */
const evalConditionContainer = (
  node: XmlNode,
  mode: 'and' | 'or',
  chapterId: string
): boolean | undefined => {
  const results: (boolean | undefined)[] = [];
  const conds = listOf(node, 'conditions', 'condition');
  for (let i = 0; i < conds.length; i += 1) results.push(evalCondition(conds[i], chapterId));
  const groups = listOf(node, 'conditionGroups', 'conditionGroup');
  for (let i = 0; i < groups.length; i += 1) {
    results.push(evalConditionContainer(groups[i], attr(groups[i], 'type') === 'or' ? 'or' : 'and', chapterId));
  }
  if (results.length === 0) return true;
  if (mode === 'and') {
    if (results.indexOf(false) !== -1) return false;
    return results.indexOf(undefined) !== -1 ? undefined : true;
  }
  if (results.indexOf(true) !== -1) return true;
  return results.indexOf(undefined) !== -1 ? undefined : false;
};

interface HideModifier {
  modifier: XmlNode;
  /** Enclosing modifierGroups (their conditions AND with the modifier's own). */
  groups: XmlNode[];
}

/** Every `set hidden=true` modifier on a node, including those in nested modifierGroups. */
const hideModifiersOf = (node: XmlNode, groups: XmlNode[]): HideModifier[] => {
  let out: HideModifier[] = [];
  const mods = listOf(node, 'modifiers', 'modifier');
  for (let i = 0; i < mods.length; i += 1) {
    const m = mods[i];
    if (attr(m, 'type') === 'set' && attr(m, 'field') === 'hidden' && attr(m, 'value') === 'true') {
      out.push({ modifier: m, groups });
    }
  }
  const nested = listOf(node, 'modifierGroups', 'modifierGroup');
  for (let i = 0; i < nested.length; i += 1) out = out.concat(hideModifiersOf(nested[i], groups.concat([nested[i]])));
  return out;
};

/**
 * Does this entry/link end up hidden for the chapter? `'ambiguous'` means a hide
 * modifier mentioning the chapter could not be fully evaluated (repeats, other scopes...).
 */
const hiddenFor = (node: XmlNode, chapterId: string): boolean | 'ambiguous' => {
  const hides = hideModifiersOf(node, []);
  let ambiguous = false;
  for (let i = 0; i < hides.length; i += 1) {
    const h = hides[i];
    if (JSON.stringify(h.modifier).indexOf(chapterId) === -1 && h.groups.every((g) => JSON.stringify(g).indexOf(chapterId) === -1)) {
      continue; // not chapter-specific
    }
    if (isNode(h.modifier.repeats) || (Array.isArray(h.modifier.repeats) && h.modifier.repeats.length > 0)) {
      ambiguous = true;
      continue;
    }
    const results = h.groups.map((g) => evalConditionContainer(g, 'and', chapterId));
    results.push(evalConditionContainer(h.modifier, 'and', chapterId));
    if (results.indexOf(false) !== -1) continue;
    if (results.indexOf(undefined) !== -1) {
      ambiguous = true;
      continue;
    }
    return true;
  }
  return ambiguous ? 'ambiguous' : false;
};

/**
 * For every mapped catalogue that `catalogueLink`s the base Space Marines catalogue with
 * `importRootEntries="true"`, list the base datasheets hidden for that chapter.
 * A base unit is excluded when its own entry hides for the chapter, or when every
 * root `entryLink` pointing at it does. Ambiguous cases are NOT excluded and are reported.
 */
const buildChapterOverlays = (
  index: SourceIndex,
  baseCatalogueFile: string,
  baseUnitIdByNodeId: Map<string, string>,
  baseUnitOrder: string[],
  ambiguities: string[]
): Record<string, ChapterOverlay> => {
  const out: Record<string, ChapterOverlay> = {};
  const base = index.catalogues.get(baseCatalogueFile);
  if (base === undefined) return out;
  const baseId = attr(base.root, 'id');
  const rootLinks = listOf(base.root, 'entryLinks', 'entryLink');

  for (let i = 0; i < FACTION_CATALOGUES.length; i += 1) {
    const mapping = FACTION_CATALOGUES[i];
    if (mapping.file === baseCatalogueFile) continue;
    const chapter = index.catalogues.get(mapping.file);
    if (chapter === undefined) continue;
    const links = listOf(chapter.root, 'catalogueLinks', 'catalogueLink');
    const importsBase = links.some(
      (l) => attr(l, 'targetId') === baseId && attr(l, 'importRootEntries') === 'true'
    );
    if (!importsBase) continue;
    const chapterId = attr(chapter.root, 'id');
    if (chapterId === undefined) continue;

    const excluded = new Set<string>();
    baseUnitIdByNodeId.forEach((unitId, nodeId) => {
      const hit = index.byId.get(nodeId);
      if (hit === undefined) return;
      const own = hiddenFor(hit.node, chapterId);
      const linkVerdicts = rootLinks
        .filter((l) => attr(l, 'targetId') === nodeId)
        .map((l) => hiddenFor(l, chapterId));
      const label = mapping.faction + ': ' + (attr(hit.node, 'name') || nodeId);
      if (own === 'ambiguous' || linkVerdicts.indexOf('ambiguous') !== -1) ambiguities.push(label);
      const allLinksHide = linkVerdicts.length > 0 && linkVerdicts.every((v) => v === true);
      if (own === true || allLinksHide) excluded.add(unitId);
    });

    out[mapping.faction] = {
      baseFaction: CHAPTER_BASE_FACTION,
      excludedBaseUnitIds: baseUnitOrder.filter((id) => excluded.has(id)),
    };
  }
  return out;
};

const run = (): void => {
  if (!fs.existsSync(RAW_DIR)) {
    console.error('raw-data/ not found. Clone the BSData wh40k-10e catalogues there first.');
    process.exitCode = 1;
    return;
  }

  console.log('Indexing BSData catalogues...');
  const index = loadSources();
  console.log(
    '  ' +
      String(index.catalogues.size) +
      ' catalogues, ' +
      String(index.byId.size) +
      ' addressable nodes, pts cost type = ' +
      index.ptsTypeId
  );

  WRAPPER_GROUP_NAMES = collectWrapperNames(index);
  const diagnostics = newDiagnostics();
  const reports: FactionReport[] = [];
  const missingCatalogues: string[] = [];
  const baseUnitIdByNodeId = new Map<string, string>();
  const baseUnitOrder: string[] = [];
  const baseCatalogueFile = 'Imperium - Space Marines.cat';

  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

  for (let i = 0; i < FACTION_CATALOGUES.length; i += 1) {
    const mapping = FACTION_CATALOGUES[i];
    const catalogue = index.catalogues.get(mapping.file);
    if (catalogue === undefined) {
      missingCatalogues.push(mapping.file + ' -> ' + mapping.faction);
      continue;
    }
    const datasheets = discoverDatasheets(index, catalogue, diagnostics);
    const usedUnitIds = new Set<string>();
    const units: Unit[] = [];
    for (let d = 0; d < datasheets.length; d += 1) {
      const unit = buildUnit(index, datasheets[d], mapping.faction, usedUnitIds, diagnostics);
      if (unit !== undefined) {
        units.push(unit);
        if (mapping.file === baseCatalogueFile) baseUnitIdByNodeId.set(attr(datasheets[d], 'id') || '', unit.id);
      }
    }
    units.sort((a, b) => a.name.localeCompare(b.name));

    if (mapping.file === baseCatalogueFile) units.forEach((u) => baseUnitOrder.push(u.id));
    const outFile = factionFileName(mapping.faction);
    fs.writeFileSync(path.join(OUT_DIR, outFile), JSON.stringify(units, null, 2) + '\n', {
      encoding: 'utf8',
    });
    reports.push(reportFor(mapping.faction, outFile, units));
  }

  const ambiguities: string[] = [];
  const overlays = buildChapterOverlays(index, baseCatalogueFile, baseUnitIdByNodeId, baseUnitOrder, ambiguities);
  fs.writeFileSync(OVERLAY_FILE, JSON.stringify(overlays, null, 2) + '\n', { encoding: 'utf8' });

  const mapped = FACTION_CATALOGUES.map((m) => m.file);
  const unmapped = Array.from(index.catalogues.keys()).filter(
    (f) => mapped.indexOf(f) === -1 && f.endsWith('.cat')
  );

  printReports(reports);

  console.log('');
  console.log('PARSER DIAGNOSTICS');
  console.log('  unresolved entryLinks      : ' + String(diagnostics.unresolvedEntryLinks));
  console.log('  unresolved infoLinks       : ' + String(diagnostics.unresolvedInfoLinks));
  console.log('  UNSUPPORTED cost modifiers : ' + String(diagnostics.unsupportedCostModifiers));
  console.log(
    '  weapon type fallbacks      : ' +
      String(diagnostics.weaponTypeFallbacks) +
      ' of ' +
      String(diagnostics.totalWeaponProfiles) +
      ' weapon profiles'
  );
  console.log('  per-model-costed units     : ' + String(diagnostics.perModelCostedUnits.length));
  console.log('  non-numeric weapon S       : ' + String(diagnostics.nonNumericStrength));
  console.log('  non-numeric weapon AP      : ' + String(diagnostics.nonNumericAp));
  console.log('  datasheets with no stats   : ' + String(diagnostics.datasheetsWithoutStats.length));
  console.log('  datasheets with no weapons : ' + String(diagnostics.datasheetsWithoutWeapons.length));
  console.log('  datasheets with 0 points   : ' + String(diagnostics.datasheetsWithoutPoints.length));
  console.log('  wargear groups with per-N  : ' + String(diagnostics.perModelsGroups));
  console.log('  per-N limits not emitted   : ' + String(diagnostics.perModelsSkipped.length));
  for (let i = 0; i < diagnostics.perModelsSkipped.length; i += 1) console.log('    - ' + diagnostics.perModelsSkipped[i]);
  console.log('  defaults matched by name   : ' + String(diagnostics.defaultsMatchedByName));
  console.log('  defaults from the group name: ' + String(diagnostics.defaultsMatchedByGroupName));
  console.log('  group links not carried     : ' + String(diagnostics.groupLinksNotCarried.length));
  for (let i = 0; i < diagnostics.groupLinksNotCarried.length; i += 1) console.log('    - ' + diagnostics.groupLinksNotCarried[i]);
  console.log('  carried items made defaults : ' + String(diagnostics.carriedItemDefaults.length));
  for (let i = 0; i < diagnostics.carriedItemDefaults.length; i += 1) console.log('    - ' + diagnostics.carriedItemDefaults[i]);
  console.log('  defaultAmount options      : ' + String(diagnostics.defaultAmountOptions.total) + ' (above 1: ' + String(diagnostics.defaultAmountOptions.above1.length) + ')');
  for (let i = 0; i < diagnostics.defaultAmountOptions.above1.length; i += 1) console.log('    - above 1: ' + diagnostics.defaultAmountOptions.above1[i]);
  console.log('  defaultAmount vs id default conflicts: ' + String(diagnostics.defaultConflicts.length));
  for (let i = 0; i < diagnostics.defaultConflicts.length; i += 1) console.log('    - ' + diagnostics.defaultConflicts[i]);
  console.log('  default counts over group max: ' + String(diagnostics.defaultsOverMax.length));
  for (let i = 0; i < diagnostics.defaultsOverMax.length; i += 1) console.log('    - ' + diagnostics.defaultsOverMax[i]);
  console.log('  options with unitMax       : ' + String(diagnostics.unitMaxOptions));
  console.log('  scoped constraints on emitted options/groups (not parent/self), by kind/scope/type:');
  Array.from(diagnostics.scopedConstraints.keys()).sort().forEach((k) => console.log('    ' + k + ' = ' + String(diagnostics.scopedConstraints.get(k))));
  console.log('  options holding nested choice groups (not exposed): ' + String(diagnostics.nestedChoiceOptions.length));
  for (let i = 0; i < diagnostics.nestedChoiceOptions.length; i += 1) console.log('    - ' + diagnostics.nestedChoiceOptions[i]);
  const printLimitStats = (title: string, map: Map<string, { mods: Set<unknown>; units: Set<string>; factions: Set<string>; examples: string[] }>): void => {
    let mods = 0;
    map.forEach((v) => (mods += v.mods.size));
    console.log('  ' + title + ': ' + String(mods) + ' distinct modifiers');
    Array.from(map.keys())
      .sort()
      .forEach((k) => {
        const v = map.get(k);
        if (v === undefined) return;
        console.log('    ' + k + ' = ' + String(v.mods.size) + ' mods, ' + String(v.units.size) + ' units, ' + String(v.factions.size) + ' factions');
        if (process.env.LIMIT_EXAMPLES === '1') v.examples.forEach((e) => console.log('        e.g. ' + e));
      });
  };
  printLimitStats('limit modifiers carried (limitModifiers) or baked', diagnostics.limits.carried);
  console.log('  group bounds with a static modifier baked in: ' + String(diagnostics.limits.baked.length));
  for (let i = 0; i < diagnostics.limits.baked.length; i += 1) console.log('    - ' + diagnostics.limits.baked[i]);
  printLimitStats('limit modifiers not carried (counted, by kind)', diagnostics.limits.notCarried);
  console.log('  groups with unusable default: ' + String(diagnostics.unusableDefaults.length));
  for (let i = 0; i < diagnostics.unusableDefaults.length; i += 1) console.log('    - ' + diagnostics.unusableDefaults[i]);

  if (missingCatalogues.length > 0) {
    console.log('');
    console.log('MAPPED FACTIONS WITH NO SOURCE CATALOGUE:');
    for (let i = 0; i < missingCatalogues.length; i += 1) console.log('  - ' + missingCatalogues[i]);
  }
  console.log('');
  console.log('UNMAPPED CATALOGUES (no SUPPORTED_FACTIONS equivalent, skipped):');
  for (let i = 0; i < unmapped.length; i += 1) console.log('  - ' + unmapped[i]);

  console.log('');
  console.log('CHAPTER OVERLAYS (' + OVERLAY_FILE + ')');
  Object.keys(overlays).forEach((name) => {
    console.log('  ' + name + ': ' + String(overlays[name].excludedBaseUnitIds.length) + ' base units excluded');
  });
  console.log('  ambiguous hide modifiers (not excluded): ' + String(ambiguities.length));
  ambiguities.forEach((a) => console.log('    - ' + a));
  console.log('');
  console.log('Wrote ' + String(reports.length) + ' faction files to ' + OUT_DIR);
};

const main = (): void => {
  if (process.argv.indexOf('--validate') !== -1) runValidateOnly();
  else run();
};

main();
