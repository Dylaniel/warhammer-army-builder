// Builds one unit record from its official card(s) and its matched records, and collects what
// the report must list about it.

import type { WargearName } from '../aliases';
import type { GdcUnit } from '../gdc';
import { isObject, recordList, stringList } from '../json';
import type { Discard } from '../json';
import type { KdcUnit } from '../kdc';
import type { OfficialUnit } from '../official';
import { priceKey } from '../official';
import { compareBy, sorted } from '../text';
import type { WahaUnit } from '../wahapedia';
import { buildAbilities } from './abilities';
import type { Ability } from './abilities';
import { compareWargear } from './compareWargear';
import { squadsOf } from './swapLimits';
import { Findings } from './findings';
import { gdcSheet } from './fromGdc';
import { kdcCount, kdcModels, kdcSheet } from './fromKdc';
import { wahaSheet } from './fromWaha';
import { inexpressible, kdcDefaults, kdcItems, structuredWargear } from './kdcWargear';
import type { Inexpressible, StructuredWargear } from './kdcWargear';
import { links, noteListingLinks } from './links';
import type { Link, SlugIndex } from './links';
import { voteKeywords } from './lists';
import { buildModels } from './models';
import type { ModelType } from './models';
import { buildStatlines } from './statlines';
import type { Statline } from './statlines';
import { cleanName, looseKey, modelName, nameKey, slugify } from './notation';
import { rowTypes } from './modelRows';
import { brackets, listing, paidWargear } from './points';
import type { CopyPointBracket, Listing, PaidWargear } from './points';
import { officialMinimums, squadSizes } from './squads';
import type { SquadSize } from './squads';
import type { Ruling } from './rulings';
import type { Sheet } from './sheet';
import { buildWeapons } from './weapons';
import type { Weapon } from './weapons';

export interface UnitInput {
  official: OfficialUnit;
  id: string;
  /** The matched record of each source; null when none is matched. */
  kdc: KdcUnit | null;
  gdc: GdcUnit | null;
  waha: WahaUnit | null;
  /** Why a 40kdc record that carries the unit's id is not used. */
  kdcNotUsed?: string;
}

export interface BuildContext {
  official: OfficialUnit[];
  slugs: SlugIndex;
  rulings: Ruling[];
  wargearNames?: WargearName[];
}

export interface UnitRecord {
  id: string;
  officialId: string;
  name: string;
  officialName: string;
  faction: string;
  legends: boolean;
  keywords: string[];
  factionKeywords: string[];
  unresolvedKeywords?: string[];
  unresolvedFactionKeywords?: string[];
  statlines: Statline[];
  models: {
    id: string;
    name: string;
    min: number | null;
    max: number | null;
    statlineId: string | null;
  }[];
  squadSizes: SquadSize[];
  copyPointTiers: CopyPointBracket[];
  otherListings?: Listing[];
  paidWargear: PaidWargear[];
  weapons: Weapon[];
  addedModels?: { id: string; name: string; min?: number; max?: number; weaponIds: string[] }[];
  addedModelWeapons?: Weapon[];
  wargear: {
    structured: StructuredWargear | null;
    printed: { source: 'gdc' | 'wahapedia' | null; options: string[]; loadout: string[] };
    inexpressible: Inexpressible[];
  };
  abilities: Ability[];
  leader: Link[];
  support: Link[];
  sourceRefs: {
    official: { page: string; section: string }[];
    kdc: string | null;
    gdc: string | null;
    wahapedia: string | null;
  };
}

export interface BuiltUnit {
  record: UnitRecord;
  findings: Findings;
}

function displayName(official: OfficialUnit, sheets: Sheet[], findings: Findings): string {
  const same = sheets.find((s) => nameKey(s.name) === nameKey(official.name));
  if (same) return same.name;
  const name = sheets[0]?.name ?? cleanName(official.name);
  if (sheets.length)
    findings.note('name-differs', 'name', `no source spells it as the official "${official.name}"`);
  return name;
}

/** Rulings must not leave a model type with a `min` above its `max`. */
function checkRuledCounts(officialId: string, models: ModelType[], findings: Findings): void {
  for (const { id, min, max } of models) {
    if (min === null || max === null || min <= max) continue;
    const ruled = ['min', 'max']
      .map((field) => `models[${id}].${field}`)
      .filter((path) => findings.ruled.has(path));
    // Sources alone that give such a pair are no ruling's fault.
    if (ruled.length)
      throw new Error(
        `11th/rulings.json: the ruling ${officialId} ${ruled.join(' and ')} ` +
          `leaves min ${min} above max ${max}`
      );
  }
}

/** The 40kdc ids only models added during a game are given. */
export function addedOnlyItems(unit: KdcUnit): Set<string> {
  const none = (): void => undefined;
  const idsOf = (list: 'models' | 'added_models'): string[] =>
    kdcModels(unit, list).flatMap((m) => [
      ...stringList(m.default_weapon_ids, 'default_weapon_ids', none),
      ...recordList(m.loadout_variants, 'loadout_variants', none).flatMap((v) =>
        stringList(v.weapon_ids, 'weapon_ids', none)
      ),
    ]);
  const loadouts = unit.compositions.map((c) => c.loadout).filter(isObject);
  const named = JSON.stringify([loadouts, unit.wargearOptions]);
  const own = new Set(idsOf('models'));
  return new Set(idsOf('added_models').filter((id) => !own.has(id) && !named.includes(`"${id}"`)));
}

export function buildUnit(input: UnitInput, context: BuildContext): BuiltUnit {
  const { official, kdc, gdc, waha } = input;
  const card = official.listings[0];
  const findings = new Findings(
    new Map(context.rulings.filter((r) => r.unit === official.id).map((r) => [r.field, r.value]))
  );
  const discard: Discard = (message) => findings.note('source-problem', '', message);

  const kdcSheetOf = kdc ? kdcSheet(kdc, discard) : null;
  // In the order names are preferred in.
  const sheets: Sheet[] = [
    gdc && gdcSheet(gdc, discard),
    waha && wahaSheet(waha),
    kdcSheetOf,
  ].filter((s): s is Sheet => s !== null);
  for (const [source, record] of [
    ['kdc', kdc],
    ['gdc', gdc],
    ['wahapedia', waha],
  ] as const) {
    if (!record)
      findings.gap('no-record', `sourceRefs.${source}`, `no record of this unit in ${source}`);
  }

  if (input.kdcNotUsed !== undefined)
    findings.note('record-not-used', 'sourceRefs.kdc', input.kdcNotUsed);

  const name = displayName(official, sheets, findings);
  const models = buildModels(sheets, findings);
  officialMinimums(card, models, findings);
  checkRuledCounts(official.id, models, findings);
  const profileNames = new Map<string, string>();
  if (kdc) {
    const types = rowTypes(kdc, models);
    kdcModels(kdc, 'models').forEach((row, index) => {
      const id = types[index];
      if (id !== null && typeof row.profile_name === 'string')
        profileNames.set(id, modelName(row.profile_name));
    });
  }
  const statlines = buildStatlines(sheets, models, profileNames, findings);
  const keywords = voteKeywords(sheets, 'keywords', findings);
  const factionKeywords = voteKeywords(sheets, 'factionKeywords', findings);
  const allWeapons = buildWeapons(sheets, findings);
  const addedOnly = kdc ? addedOnlyItems(kdc) : new Set<string>();
  const isAdded = (w: Weapon): boolean =>
    w.itemIds.length > 0 && w.itemIds.every((i) => addedOnly.has(i));
  const weapons = allWeapons.filter((w) => !isAdded(w));
  const addedWeapons = allWeapons.filter(isAdded);

  const cap = kdc?.record.max_model_count;
  const sizes = squadSizes(card, models, findings, typeof cap === 'number' ? cap : null);
  const copyPointTiers = brackets(card, models, findings);
  const otherListings = official.listings
    .slice(1)
    .filter((other) => priceKey(other) !== priceKey(card))
    .map((other, index) => listing(other, models, findings, index));

  const { structured, printed, rules } = wargearOf(
    input,
    sheets,
    models,
    allWeapons,
    sizes,
    (context.wargearNames ?? []).filter((n) => n.unit === official.id),
    findings,
    discard
  );
  const paid = paidWargear(
    card.wargear,
    kdc ? kdcItems(kdc) : [],
    kdc && structured ? kdcDefaults(kdc, models) : null,
    sizes,
    findings
  );
  const abilities = buildAbilities(sheets, kdc, findings, `${official.faction}/${input.id}`);

  const added = (kdc ? kdcModels(kdc, 'added_models') : []).map((m) => {
    const [min, max] = [kdcCount(m.min), kdcCount(m.max)];
    return {
      id: slugify(modelName(String(m.name))),
      name: modelName(String(m.name)),
      // 40kdc gives added models no bounds, or `null`: they are then left out, not unknown.
      ...(min !== null && { min }),
      ...(max !== null && { max }),
      weaponIds: allWeapons
        .filter((w) =>
          w.itemIds.some((i) =>
            stringList(m.default_weapon_ids, 'default_weapon_ids', discard).includes(i)
          )
        )
        .map((w) => w.id),
    };
  });

  noteListingLinks(official.listings, findings);

  const record: UnitRecord = {
    id: input.id,
    officialId: official.id,
    name,
    officialName: official.name,
    faction: official.faction,
    legends: official.legends,
    keywords: keywords.agreed,
    factionKeywords: factionKeywords.agreed,
    ...(keywords.unresolved.length && { unresolvedKeywords: keywords.unresolved }),
    ...(factionKeywords.unresolved.length && {
      unresolvedFactionKeywords: factionKeywords.unresolved,
    }),
    statlines,
    models: models.map(({ id, name, min, max, statlineId }) => ({
      id,
      name,
      min,
      max,
      statlineId,
    })),
    squadSizes: sizes,
    copyPointTiers,
    ...(otherListings.length && { otherListings }),
    paidWargear: paid,
    weapons,
    ...(added.length && { addedModels: added }),
    ...(addedWeapons.length && { addedModelWeapons: addedWeapons }),
    wargear: { structured, printed, inexpressible: rules },
    abilities,
    leader: links('leader', card, official.faction, context.official, context.slugs, findings),
    support: links('support', card, official.faction, context.official, context.slugs, findings),
    sourceRefs: {
      official: official.listings.map((l) => ({ page: l.page, section: l.section })),
      kdc: kdc ? `${kdc.folder}/${kdc.id}` : null,
      gdc: gdc ? `${gdc.file}:${gdc.id}` : null,
      wahapedia: waha ? waha.id : null,
    },
  };
  for (const ruling of context.rulings) {
    if (ruling.unit !== official.id || !findings.ruled.has(ruling.field)) continue;
    findings.note(
      'ruling-applied',
      ruling.field,
      `set to "${ruling.value}" by rulings.json. ${ruling.reason} Source: ${ruling.source}`
    );
  }
  return { record, findings };
}

/** The gap of a unit 40kdc lacks: it says whether any weapon swap is printed for it. */
function missingStructured(
  { options, loadout }: UnitRecord['wargear']['printed'],
  findings: Findings
): void {
  const path = 'wargear.structured';
  if (options.length) {
    findings.gap(
      'no-structured-wargear',
      path,
      '40kdc has no entry for this unit, and only it gives these rules as data; ' +
        'the printed text is kept'
    );
    return;
  }
  findings.gap(
    'no-structured-loadout',
    path,
    loadout.length
      ? '40kdc has no entry for this unit; no weapon swap is printed for it, ' +
          'and the printed starting equipment is kept'
      : '40kdc has no entry for this unit, and no source prints its equipment'
  );
}

function wargearOf(
  { kdc }: UnitInput,
  sheets: Sheet[],
  models: ModelType[],
  weapons: Weapon[],
  sizes: SquadSize[],
  names: WargearName[],
  findings: Findings,
  discard: Discard
): {
  structured: StructuredWargear | null;
  printed: UnitRecord['wargear']['printed'];
  rules: Inexpressible[];
} {
  const text =
    sheets.find((s) => s.source === 'gdc') ?? sheets.find((s) => s.source === 'wahapedia');
  const printed = {
    source: (text?.source ?? null) as 'gdc' | 'wahapedia' | null,
    options: text?.options ?? [],
    loadout: text?.loadout ?? [],
  };
  if (!text) findings.gap('no-printed-wargear', 'wargear.printed.source', 'no text source');
  if (!kdc) {
    missingStructured(printed, findings);
    return { structured: null, printed, rules: [] };
  }
  const byItem = new Map<string, string[]>();
  for (const weapon of weapons) {
    for (const item of weapon.itemIds)
      byItem.set(item, sorted([...(byItem.get(item) ?? []), weapon.id]));
  }
  const shared = new Map<object, string[]>();
  const structured = structuredWargear(kdc, models, byItem, findings, discard, shared);
  // The text source whose sentences are written out comes first.
  const texts = sheets
    .filter((s) => s.source === 'gdc' || s.source === 'wahapedia')
    .map((s) => ({
      source: s.source as 'gdc' | 'wahapedia',
      sentences: s.options,
      loadout: s.loadout,
    }));
  if (texts.length) {
    const squads = squadsOf(sizes);
    compareWargear({ wargear: structured, texts, models, squads, names, shared }, findings);
  }
  const rules = inexpressible(structured).sort(compareBy((r) => r.reason));
  for (const rule of rules) findings.note('app-shape', 'wargear.inexpressible', rule.reason);
  return { structured, printed, rules };
}
