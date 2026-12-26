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
 *  - Point cost `modifier` elements are read when their conditions count the unit's own
 *    models. Conditions on anything else, and `repeats`-driven costs, are counted and
 *    reported as UNSUPPORTED rather than guessed at. (Wargear limit modifiers:
 *    `bsdata/limits.ts`.)
 *  - Nothing is invented. Ability text is copied verbatim. Where a schema field has
 *    no source (e.g. the 9th-edition-era `Weapon.type`), the fallback used is stated
 *    in the report.
 */

import * as fs from 'fs';
import * as path from 'path';
import { XMLParser } from 'fast-xml-parser';

import type { ModelGroup, Unit, UnitOption } from '../src/types/army';
import {
  attr,
  isNode,
  listOf,
  newDiagnostics,
  slug,
  toNumber,
  uniqueId,
  walkSubtree,
} from './bsdata/common';
import type { Catalogue, IndexedNode, RunDiagnostics, SourceIndex, XmlNode } from './bsdata/common';
import {
  DATASHEET_LIBRARIES,
  categoryNamesOf,
  datasheetLibraryProblems,
  datasheetPointsOf,
  discoverDatasheets,
  importsRootEntries,
  modelCategoryNamesOf,
  roleFor,
  unusedUpgradeDatasheets,
  markInPlayOnly,
  unusedInPlayOnly,
} from './bsdata/datasheets';
import { unusedExcludedModels, withoutExcludedModels } from './bsdata/excludedModels';
import {
  LEFT_OUT_CAUSES,
  abilityContextFor,
  collectAbilities,
  recordAbilities,
  unreadProfiles,
  unusedAbilityProfiles,
  unusedExplainingLinks,
  judgedInProblems,
  unusedJudgedRules,
  unusedListedProfiles,
} from './bsdata/abilities';
import type { AbilityContext } from './bsdata/abilities';
import {
  CORRECTIONS_FILE_NAME,
  correctionProblems,
  correctProfiles,
  editHint,
  loadCorrections,
  newCorrectionRun,
} from './bsdata/corrections';
import type { CorrectionRun } from './bsdata/corrections';
import { attachLimits } from './bsdata/limits';
import type { LimitModelInput } from './bsdata/limits';
import {
  attachBranchGroupCaps,
  bindSquadTree,
  characteristics,
  collectSquadLayout,
  buildPointTiers,
  mainStatlineIndex,
  costModelOf,
  isLoneInWrapper,
  modelGroupBounds,
  readCostModifiers,
  sharedMaxLimits,
} from './bsdata/modelEntries';
import { assignModelTypes, MODEL_TYPE_OVERRIDES, unusedModelTypeOverrides } from './bsdata/modelTypes';
import type { ModelProfile } from './bsdata/modelTypes';
import { loadSchemaCheck } from './bsdata/schema';
import { STARTING_LOADOUTS, unusedStartingLoadouts } from './bsdata/startingLoadouts';
import type { SchemaCheck } from './bsdata/schema';
import { isValidStats, parseUnitsJson, validateUnit } from './bsdata/validate';
import {
  ADDED_GROUP_OPTIONS,
  attachSharedUnitCaps,
  DIRECT_OPTION_ENTRIES,
  MODEL_GROUP_LINKS,
  OPTION_NAME_OVERRIDES,
  UNIT_WEAPON_OPTIONS,
  unusedAddedGroupOptions,
  unusedDirectOptions,
  unusedModelGroupLinks,
  unusedOptionNameOverrides,
  unusedUnitWeaponOptions,
} from './bsdata/modelGroupLinks';
import type { CappedModel, ModelGroupLink } from './bsdata/modelGroupLinks';
import { buildWargear, optionPointsOf } from './bsdata/wargear';
import type { WargearBuild } from './bsdata/wargear';
import { applyCrucible, crucibleRowOf, newCrucibleRun, unusedCrucibleRows } from './bsdata/crucible';
import { chapterCopies } from './bsdata/crucibleChapters';
import type { BaseCrucibleUnit } from './bsdata/crucibleChapters';
import { collectWeapons } from './bsdata/weapons';
import type { CrucibleWeapons } from './bsdata/weapons';
import { partsOf } from './bsdata/crucibleEffects';
import { finishCrucible } from './bsdata/crucibleUnit';
import type { FinishedUnit } from './bsdata/crucibleUnit';
import { crucibleProfileReader } from './bsdata/crucibleProfiles';
import { wrapperNameLookup } from './bsdata/wrapperNames';

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Paths & constants                                                   */
/* ------------------------------------------------------------------ */

const REPO_ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(REPO_ROOT, 'raw-data');
const OUT_DIR = path.join(REPO_ROOT, 'src', 'data', 'factions-v3');
const V2_DIR = path.join(REPO_ROOT, 'src', 'data', 'factions-v2');
const CORRECTIONS_FILE = path.join(REPO_ROOT, 'src', 'data', CORRECTIONS_FILE_NAME);

/** The `MODEL_GROUP_LINKS` entries some model entry linked, over the whole run. */
const usedModelGroupLinks = new Set<ModelGroupLink>();

/** The `crucibleTable.ts` rows and names the run used. */
const crucibleRun = newCrucibleRun();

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
  catalogueId: string,
  usedUnitIds: Set<string>,
  abilityContext: AbilityContext,
  corrections: CorrectionRun,
  diagnostics: RunDiagnostics
): Unit | undefined => {
  const name = attr(datasheet, 'name');
  if (name === undefined) return undefined;

  const categoryNames = categoryNamesOf(datasheet);

  // What the unit's models, gear and points are read from. Abilities are read from the whole
  // datasheet: an entry left out as a model can still hold one of the unit's abilities.
  const sheet = withoutExcludedModels(datasheet, diagnostics.excludedModels);
  const squadLayout = collectSquadLayout(index, sheet, diagnostics);
  const modelEntries = squadLayout.entries;
  const usedGroupIds = new Set<string>();
  const bareGroups = modelEntries.map((entry) => {
    const groupName = attr(entry.node, 'name') || name;
    return {
      entry,
      id: uniqueId(slug(groupName), usedGroupIds),
      name: groupName,
      ...modelGroupBounds(entry, modelEntries.length, isLoneInWrapper(entry, modelEntries)),
    };
  });

  const maxGroupSize = bareGroups.reduce((acc, g) => Math.max(acc, g.max), 0);

  // A [Crucible] character's picks are built once its model groups and tiers exist (`applyCrucible`).
  const crucible = crucibleRowOf(datasheet, crucibleRun);

  const modelGroups: Record<string, ModelGroup> = {};
  const orderedGroups: ModelGroup[] = [];
  const limitInputs: LimitModelInput[] = [];
  const cappedModels: CappedModel[] = [];
  for (let i = 0; i < bareGroups.length; i += 1) {
    const { entry, id, name: groupName, min, max } = bareGroups[i];
    // 'leader' only where the source structurally supports it: a max-1 group
    // sitting alongside a larger group in the same unit. Otherwise 'follower'.
    const category: ModelGroup['category'] =
      bareGroups.length > 1 && max === 1 && maxGroupSize > 1 ? 'leader' : 'follower';
    const wargear: WargearBuild =
      crucible === undefined
        ? buildWargear(
            index,
            entry.node,
            diagnostics,
            faction + ' / ' + name + ' / ' + groupName,
            attr(datasheet, 'id'),
            undefined,
            undefined,
            undefined,
            sheet
          )
        : { options: [], equipped: [], groups: [], names: {}, followed: [], baked: [], sources: { options: {}, groups: {} } };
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
    wargear.followed.forEach((followed) => usedModelGroupLinks.add(followed.entry));
    cappedModels.push({ group, build: wargear });
  }
  if (crucible === undefined) attachLimits(index, sheet, { name, faction }, limitInputs, diagnostics, squadLayout.branchUpgradeMins);
  attachSharedUnitCaps(cappedModels, attr(datasheet, 'id'));
  const optionPoints = crucible === undefined ? optionPointsOf(limitInputs, faction + ' / ' + name) : undefined;

  // The unit's own line is the datasheet's main one, not that of a model named apart (its hounds).
  const main = mainStatlineIndex(bareGroups.map((b) => b.entry));
  const stats =
    orderedGroups.length > 0
      ? orderedGroups[main].stats
      : { movement: 0, toughness: 0, save: '-', wounds: 0, leadership: '-', objectiveControl: 0 };
  if (orderedGroups.length === 0) diagnostics.datasheetsWithoutStats.push(faction + ' / ' + name);

  // A [Crucible] character's are read once its picks are known.
  let abilities =
    crucible === undefined
      ? collectAbilities(index, datasheet, abilityContext, diagnostics, faction + ' / ' + name)
      : [];

  // --- points -------------------------------------------------------
  const basePoints = datasheetPointsOf(datasheet, abilityContext.rootLinks.get(attr(datasheet, 'id') ?? '') ?? []);
  const costModifiers = readCostModifiers(index, sheet, diagnostics, {
    models: bareGroups.map((b) => costModelOf(b.entry, b.id)),
    branchUpgradeMins: squadLayout.branchUpgradeMins,
  });

  const squadTree = bindSquadTree(
    squadLayout.draftTree,
    bareGroups.map((b) => b.id),
    modelGroups
  );

  const groupCosts: Record<string, number> = {};
  for (let i = 0; i < bareGroups.length; i += 1) groupCosts[bareGroups[i].id] = bareGroups[i].entry.ownCost;
  const boundInputs = bareGroups.map((b) => ({
    id: b.id,
    minQuantity: modelGroups[b.id].minQuantity,
    maxQuantity: modelGroups[b.id].maxQuantity,
    wrapperId: b.entry.wrapperId,
    wrapperBounds: b.entry.wrapperBounds,
    wrapperPath: b.entry.wrapperPath,
    wrapperBoundsPath: b.entry.wrapperBoundsPath,
  }));
  const { pointTiers, usePerModelCost, unsupported, leftOut } = buildPointTiers({
    groups: orderedGroups,
    boundInputs,
    tree: squadTree,
    basePoints,
    costModifiers,
    groupCosts,
    extraTotals: squadLayout.branchCandidateTotals,
  });
  if (usePerModelCost) diagnostics.perModelCostedUnits.push(faction + ' / ' + name);
  diagnostics.unsupportedCostModifiers += unsupported;
  leftOut.forEach((what) => diagnostics.leftOutAtSearchBounds.push(faction + ' / ' + name + ': ' + what));
  // A size raised by a limit modifier can pass a wrapper group's shared max.
  if (crucible === undefined) {
    const sizes = pointTiers.map((t) => Object.values(t.composition).reduce((sum, n) => sum + n, 0));
    const shared = sharedMaxLimits(orderedGroups, boundInputs, squadTree, Math.max(0, ...sizes));
    shared.limits.forEach(({ groupId, modifier }) => {
      modelGroups[groupId].limitModifiers = [...(modelGroups[groupId].limitModifiers ?? []), modifier];
    });
    shared.uncarried.forEach((u) =>
      diagnostics.uncarriedSharedMax.push(`${faction} / ${name}: group ${u.wrapperId}, max ${u.max}`)
    );
    attachBranchGroupCaps(squadTree, modelGroups);
  }

  // --- model types (task 8.02) ----------------------------------------
  // Which loadout groups are one model type on the printed datasheet; needs the tiers (rule R2).
  // `typeId` / `typeName` are the ModelGroup fields; not BSData's profile attribute `typeName`.
  const datasheetId = attr(datasheet, 'id');
  if (datasheetId === undefined) throw new Error('datasheet without id: ' + faction + ' / ' + name);
  diagnostics.datasheetIds.add(datasheetId);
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

  const character =
    crucible === undefined
      ? undefined
      : applyCrucible(
          { index, catalogueId, row: crucible, run: crucibleRun, context: faction + ' / ' + name },
          sheet,
          { modelGroups, pointTiers }
        );
  const built = character ?? { modelGroups, pointTiers, added: [] };

  const corrected = { run: corrections, unit: faction + ' / ' + name };
  const reading: CrucibleWeapons =
    crucible === undefined ? {} : { datasheetId, read: crucibleProfileReader(index, sheet, faction + ' / ' + name) };
  let weapons = collectWeapons(index, sheet, diagnostics, corrected, built.added, reading);
  if (weapons.length === 0) diagnostics.datasheetsWithoutWeapons.push(faction + ' / ' + name);

  let finished: FinishedUnit | undefined;
  if (crucible !== undefined && character !== undefined) {
    const skip = new Set(character.sheet.picks.flatMap((pick) => partsOf(pick).map((part) => part.node)));
    // Each chapter has its own copy of a character, so none of them lends the base copy a rule.
    const own: AbilityContext = { ...abilityContext, catalogueIds: abilityContext.ownCatalogueIds };
    const survey = recordAbilities(index, datasheet, own, diagnostics, faction + ' / ' + name, skip);
    finished = finishCrucible({
      index,
      catalogueId,
      context: faction + ' / ' + name,
      datasheet: sheet,
      row: crucible,
      run: crucibleRun,
      built: character,
      survey,
      weapons,
      ruleCatalogueIds: abilityContext.ruleCatalogueIds,
      weaponsOf: (part) =>
        collectWeapons(index, part.node, newDiagnostics(), corrected, part.link ? [part.link] : [], reading),
    });
    abilities = finished.abilities;
    weapons = finished.weapons;
  }

  // --- costed upgrades ---------------------------------------------
  const options: UnitOption[] = [];
  const usedOptionIds = new Set<string>();
  // A [Crucible] character's priced picks are wargear (`wargearPoints`), not options.
  walkSubtree(index, sheet, diagnostics, crucible === undefined ? 4 : 0, (node) => {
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

  const unit: Unit = {
    id: uniqueId(slug(name), usedUnitIds),
    name,
    faction,
    role: roleFor(
      categoryNames,
      modelCategoryNamesOf(modelEntries)
    ),
    basePoints: effectiveBasePoints,
    stats: finished?.stats ?? stats,
    options,
    weapons,
    abilities,
    modelGroups: finished?.modelGroups ?? built.modelGroups,
    pointTiers: built.pointTiers,
  };
  const wargearPoints = finished?.wargearPoints ?? optionPoints;
  if (wargearPoints !== undefined) unit.wargearPoints = wargearPoints;
  if (crucible !== undefined) unit.crucible = true;
  markInPlayOnly(unit, datasheetId);
  return unit;
};

/** `buildUnit` with the datasheet's statline and ability rows applied while it is built. */
const buildCorrectedUnit = (...args: Parameters<typeof buildUnit>): Unit | undefined => {
  const [index, datasheet, , , , , corrections] = args;
  const corrected = correctProfiles(corrections, attr(datasheet, 'id'), index);
  try {
    const unit = buildUnit(...args);
    if (unit !== undefined) corrected.settle(unit);
    return unit;
  } finally {
    corrected.restore();
  }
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
  ajvSchemaErrors: string[];
}

/**
 * The wrapper group names a unit's options may not carry (`bsdata/wrapperNames.ts`): a wrapper
 * is a slot holder, never an item (the fake "Wargear Options" option of the first 6.9a cut).
 * Groups are not checked: real slots share names such as "Weapon 2" with wrappers elsewhere.
 * Set before validating, from the BSData sources; undefined skips the check.
 */
let WRAPPER_NAMES_OF: ((faction: string, unitName: string) => Set<string>) | undefined;

/** Set by `main()` before anything is read or written. */
let SCHEMA_CHECK: SchemaCheck;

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
    ajvSchemaErrors: [],
  };

  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i];
    const unitIsObject = isNode(unit);
    if (unitIsObject) {
      // Guarded so a malformed list, group or weapon reaches the report instead of crashing it.
      const unitWeapons = Array.isArray(unit.weapons) ? unit.weapons : [];
      if (isValidStats(unit.stats)) report.completeStats += 1;
      else report.badStats += 1;
      if (unitWeapons.length > 0) report.withWeapons += 1;
      if (Array.isArray(unit.abilities) && unit.abilities.length > 0) report.withAbilities += 1;
      if (Array.isArray(unit.pointTiers) && unit.pointTiers.length > 0) report.withPointTiers += 1;
      const groups = isNode(unit.modelGroups) ? Object.values(unit.modelGroups) : [];
      if (groups.length > 1) report.multiGroup += 1;
      if (groups.some((group) => group?.category === 'leader')) report.leaderGroups += 1;
      if (!Number.isFinite(unit.basePoints) || unit.basePoints <= 0) report.zeroPoints += 1;
      for (let w = 0; w < unitWeapons.length; w += 1) {
        const weapon = unitWeapons[w];
        if (!Number.isFinite(weapon?.strength) || !Number.isFinite(weapon?.armourPenetration)) {
          report.badWeapons += 1;
          break;
        }
      }
    } else {
      report.badStats += 1;
      report.zeroPoints += 1;
    }
    const before = report.schemaErrors.length;
    const schemaCount = validateUnit(
      unit,
      report.schemaErrors,
      SCHEMA_CHECK,
      unitIsObject ? WRAPPER_NAMES_OF?.(unit.faction, unit.name) : undefined
    );
    for (let e = 0; e < schemaCount; e += 1) {
      report.ajvSchemaErrors.push(report.schemaErrors[before + e]);
    }
  }
  return report;
};

const readJsonUnits = (file: string): Unit[] =>
  parseUnitsJson(fs.readFileSync(file, 'utf8'), file);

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
    WRAPPER_NAMES_OF = wrapperNameLookup(loadSources(), FACTION_CATALOGUES);
  } else {
    console.log('raw-data/ not found: wrapper-name check skipped.');
  }
  const files = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith('.json'));
  const reports: FactionReport[] = [];
  for (let i = 0; i < files.length; i += 1) {
    const units = readJsonUnits(path.join(OUT_DIR, files[i]));
    const firstFaction =
      units.length > 0 && isNode(units[0]) && typeof units[0].faction === 'string'
        ? units[0].faction
        : files[i];
    reports.push(reportFor(firstFaction, files[i], units));
  }
  printReports(reports);
  if (reports.some((r) => r.ajvSchemaErrors.length > 0)) {
    process.exitCode = 1;
  }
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
    if (baseId === undefined || !importsRootEntries(chapter, baseId)) continue;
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

/** What `collectAbilities` left out, per cause, and what it could not decide. */
const printAbilityStats = (diagnostics: RunDiagnostics): void => {
  console.log('  abilities left out, per cause (unit and ability name pairs):');
  LEFT_OUT_CAUSES.forEach((cause) => {
    console.log('    ' + cause + ' = ' + String(diagnostics.abilitiesLeftOut.get(cause)?.size ?? 0));
  });
  const unread = unreadProfiles(diagnostics.profileTypes);
  console.log('  profile types on datasheets that are not read, with units: ' + String(unread.length));
  unread.forEach(([type, units]) => console.log('    - ' + type + ' = ' + String(units)));
  console.log('  wargear entries with only a rule link (not listed): ' + String(diagnostics.wargearRuleLinks.size));
  Array.from(diagnostics.wargearRuleLinks).sort().forEach((entry) => console.log('    - ' + entry));
  const unknown = diagnostics.abilityUnknownConditions;
  console.log('  ability conditions that could not be evaluated (node kept), distinct: ' + String(unknown.size));
  Array.from(unknown.keys())
    .sort()
    .forEach((condition) => console.log('    - ' + condition + ' = ' + String(unknown.get(condition))));
};

const run = (): void => {
  if (!fs.existsSync(RAW_DIR)) {
    console.error('raw-data/ not found. Clone the BSData wh40k-10e catalogues there first.');
    process.exitCode = 1;
    return;
  }

  // Read before anything else: without the corrections the run would quietly undo them.
  let corrections: CorrectionRun;
  try {
    corrections = newCorrectionRun(loadCorrections(CORRECTIONS_FILE, OUT_DIR, REPO_ROOT));
  } catch (error) {
    console.error('Stat corrections cannot be read (nothing written):');
    console.error(error instanceof Error ? error.message : String(error));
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

  const libraryProblems = datasheetLibraryProblems(index);
  if (libraryProblems.length > 0) {
    console.error('Datasheet libraries that cannot be read (nothing written):');
    libraryProblems.forEach((problem) => console.error('  - ' + problem));
    process.exitCode = 1;
    return;
  }
  const judgedProblems = judgedInProblems(index);
  if (judgedProblems.length > 0) {
    console.error('Catalogues that datasheets are also judged in, not found (nothing written):');
    judgedProblems.forEach((problem) => console.error('  - ' + problem));
    process.exitCode = 1;
    return;
  }
  WRAPPER_NAMES_OF = wrapperNameLookup(index, FACTION_CATALOGUES);
  const diagnostics = newDiagnostics();
  const missingCatalogues: string[] = [];
  const baseUnitIdByNodeId = new Map<string, string>();
  const baseUnitOrder: string[] = [];
  const baseCatalogueFile = 'Imperium - Space Marines.cat';
  const baseCrucibleUnits: BaseCrucibleUnit[] = [];
  const chapterBuilds = new Map<string, (datasheet: XmlNode) => Unit | undefined>();

  // Written only once every faction is built, so a failed run leaves the data as it was.
  const outputs: { faction: string; outFile: string; units: Unit[] }[] = [];

  for (let i = 0; i < FACTION_CATALOGUES.length; i += 1) {
    const mapping = FACTION_CATALOGUES[i];
    const catalogue = index.catalogues.get(mapping.file);
    if (catalogue === undefined) {
      missingCatalogues.push(mapping.file + ' -> ' + mapping.faction);
      continue;
    }
    const datasheets = discoverDatasheets(index, catalogue, diagnostics);
    const usedUnitIds = new Set<string>();
    const abilityContext = abilityContextFor(
      index,
      mapping.file,
      baseCatalogueFile,
      FACTION_CATALOGUES.map((m) => m.file)
    );
    const units: Unit[] = [];
    for (let d = 0; d < datasheets.length; d += 1) {
      const unit = buildCorrectedUnit(
        index,
        datasheets[d],
        mapping.faction,
        attr(catalogue.root, 'id') ?? '',
        usedUnitIds,
        abilityContext,
        corrections,
        diagnostics
      );
      if (unit !== undefined) {
        units.push(unit);
        if (mapping.file === baseCatalogueFile) {
          baseUnitIdByNodeId.set(attr(datasheets[d], 'id') || '', unit.id);
          if (/\[Crucible\]/i.test(unit.name)) baseCrucibleUnits.push({ datasheet: datasheets[d], unit });
        }
      }
    }
    units.sort((a, b) => a.name.localeCompare(b.name));

    if (mapping.file === baseCatalogueFile) units.forEach((u) => baseUnitOrder.push(u.id));
    outputs.push({ faction: mapping.faction, outFile: factionFileName(mapping.faction), units });
    // A second build of a datasheet the base faction counted: its diagnostics are not counted again.
    chapterBuilds.set(mapping.faction, (datasheet) =>
      buildCorrectedUnit(
        index,
        datasheet,
        mapping.faction,
        attr(catalogue.root, 'id') ?? '',
        new Set<string>(),
        abilityContext,
        corrections,
        newDiagnostics()
      )
    );
  }

  const ambiguities: string[] = [];
  const overlays = buildChapterOverlays(index, baseCatalogueFile, baseUnitIdByNodeId, baseUnitOrder, ambiguities);
  outputs.forEach((output) => {
    const overlay = overlays[output.faction];
    const build = chapterBuilds.get(output.faction);
    if (overlay === undefined || build === undefined) return;
    const copies = chapterCopies(baseCrucibleUnits, overlay.excludedBaseUnitIds, output.units, build);
    output.units = output.units.concat(copies).sort((a, b) => a.name.localeCompare(b.name));
  });
  const reports = outputs.map((output) => reportFor(output.faction, output.outFile, output.units));

  const badCorrections = correctionProblems(corrections);
  if (badCorrections.length > 0) {
    console.error('Stat corrections that cannot be applied (nothing written):');
    badCorrections.forEach((problem) => console.error('  - ' + problem));
    console.error(editHint(OUT_DIR, REPO_ROOT));
    process.exitCode = 1;
    return;
  }
  const unusedUpgrades = unusedUpgradeDatasheets(diagnostics.upgradeDatasheets);
  if (unusedUpgrades.length > 0) {
    console.error('Upgrade datasheets that no catalogue reaches as an `upgrade` entry (nothing written):');
    unusedUpgrades.forEach((id) => console.error('  - ' + id));
    process.exitCode = 1;
    return;
  }
  const unusedGroupLinks = unusedModelGroupLinks(MODEL_GROUP_LINKS, usedModelGroupLinks);
  if (unusedGroupLinks.length > 0) {
    console.error('Model group link entries that no model entry links (nothing written):');
    unusedGroupLinks.forEach((entry) => console.error('  - ' + entry.groupId));
    process.exitCode = 1;
    return;
  }
  const unusedDirect = unusedDirectOptions(DIRECT_OPTION_ENTRIES, diagnostics.directOptions);
  if (unusedDirect.length > 0) {
    console.error('Direct option entries that no model offers (nothing written):');
    unusedDirect.forEach((id) => console.error('  - ' + id));
    process.exitCode = 1;
    return;
  }
  const unusedUnitOpts = unusedUnitWeaponOptions(UNIT_WEAPON_OPTIONS, diagnostics.unitWeaponOptions);
  if (unusedUnitOpts.length > 0) {
    console.error('Unit weapon options that no unit offers (nothing written):');
    unusedUnitOpts.forEach((u) => console.error('  - ' + u.entryId + ' -> ' + u.modelId));
    process.exitCode = 1;
    return;
  }
  const unusedAddedOpts = unusedAddedGroupOptions(ADDED_GROUP_OPTIONS, diagnostics.addedGroupOptions);
  if (unusedAddedOpts.length > 0) {
    console.error('Added group options whose group was not reached (nothing written):');
    unusedAddedOpts.forEach((g) => console.error('  - ' + g.groupId));
    process.exitCode = 1;
    return;
  }
  const unusedNameOverrides = unusedOptionNameOverrides(OPTION_NAME_OVERRIDES, diagnostics.optionNameOverrides);
  if (unusedNameOverrides.length > 0) {
    console.error('Option name overrides that matched nothing (nothing written):');
    unusedNameOverrides.forEach((o) => console.error('  - ' + o.entryId));
    process.exitCode = 1;
    return;
  }
  const unusedRows = unusedCrucibleRows(crucibleRun);
  if (unusedRows.length > 0) {
    console.error('crucibleTable.ts rows that match nothing (nothing written):');
    unusedRows.forEach((row) => console.error('  - ' + row));
    process.exitCode = 1;
    return;
  }
  const unused = unusedStartingLoadouts(STARTING_LOADOUTS, diagnostics.startingLoadouts);
  if (unused.length > 0) {
    console.error('Starting loadout entries that match no wargear group (nothing written):');
    unused.forEach((entry) => console.error('  - ' + entry.groupId));
    process.exitCode = 1;
    return;
  }
  const unusedHelpers = unusedInPlayOnly(diagnostics.datasheetIds);
  if (unusedHelpers.length > 0) {
    console.error('In-play-only datasheets that match no datasheet (nothing written):');
    unusedHelpers.forEach((id) => console.error('  - ' + id));
    process.exitCode = 1;
    return;
  }
  const unusedOverrides = unusedModelTypeOverrides(MODEL_TYPE_OVERRIDES, diagnostics.datasheetIds);
  if (unusedOverrides.length > 0) {
    console.error('Model type overrides that match no datasheet (nothing written):');
    unusedOverrides.forEach((id) => console.error('  - ' + id));
    process.exitCode = 1;
    return;
  }
  const unusedModels = unusedExcludedModels(diagnostics.excludedModels);
  if (unusedModels.length > 0) {
    console.error('Excluded model entries that match nothing (nothing written):');
    unusedModels.forEach((id) => console.error('  - ' + id));
    process.exitCode = 1;
    return;
  }
  const unusedProfiles = unusedListedProfiles(diagnostics.listedHiddenProfiles);
  if (unusedProfiles.length > 0) {
    console.error('Listed hidden profiles that match nothing (nothing written):');
    unusedProfiles.forEach((id) => console.error('  - ' + id));
    process.exitCode = 1;
    return;
  }
  const unusedRules = unusedJudgedRules(diagnostics.judgedRulesMet);
  if (unusedRules.length > 0) {
    console.error('Rules judged in further catalogues that match nothing (nothing written):');
    unusedRules.forEach((id) => console.error('  - ' + id));
    process.exitCode = 1;
    return;
  }
  const unusedTypes = unusedAbilityProfiles(diagnostics.profileTypes);
  if (unusedTypes.length > 0) {
    console.error('Ability profile types that no datasheet holds (nothing written):');
    unusedTypes.forEach((type) => console.error('  - ' + type));
    process.exitCode = 1;
    return;
  }
  const unusedLinks = unusedExplainingLinks(diagnostics.explainingLinksMet);
  if (unusedLinks.length > 0) {
    console.error('Explaining rule links that match nothing (nothing written):');
    unusedLinks.forEach((id) => console.error('  - ' + id));
    process.exitCode = 1;
    return;
  }
  const ajvErrors = reports.flatMap((r) => r.ajvSchemaErrors);
  if (ajvErrors.length > 0) {
    console.error('Unit schema errors (nothing written):');
    ajvErrors.slice(0, 40).forEach((e) => console.error('  - ' + e));
    if (ajvErrors.length > 40) console.error('  ... and ' + String(ajvErrors.length - 40) + ' more');
    process.exitCode = 1;
    return;
  }
  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });
  outputs.forEach(({ outFile, units }) => {
    fs.writeFileSync(path.join(OUT_DIR, outFile), JSON.stringify(units, null, 2) + '\n', {
      encoding: 'utf8',
    });
  });

  fs.writeFileSync(OVERLAY_FILE, JSON.stringify(overlays, null, 2) + '\n', { encoding: 'utf8' });

  // A listed library is read through its faction, so it is not reported as skipped.
  const mapped = FACTION_CATALOGUES.map((m) => m.file).concat(DATASHEET_LIBRARIES.map((l) => l.library));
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
  console.log('  stat corrections applied   : ' + String(corrections.applied.size));
  Array.from(corrections.applied.values()).sort().forEach((line) => console.log('    - ' + line));
  console.log('  shared maxima not carried  : ' + String(diagnostics.uncarriedSharedMax.length));
  diagnostics.uncarriedSharedMax.forEach((line) => console.log('    - ' + line));
  console.log('  left out at a search bound : ' + String(diagnostics.leftOutAtSearchBounds.length));
  diagnostics.leftOutAtSearchBounds.forEach((line) => console.log('    - ' + line));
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
  console.log('  starting loadout entries    : ' + String(diagnostics.startingLoadouts.size));
  STARTING_LOADOUTS.forEach((entry) => {
    console.log('    - ' + entry.groupId + ': ' + (diagnostics.startingLoadouts.get(entry) || []).join('; '));
  });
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

  printAbilityStats(diagnostics);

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
  SCHEMA_CHECK = loadSchemaCheck();
  if (process.argv.indexOf('--validate') !== -1) runValidateOnly();
  else run();
};

main();
