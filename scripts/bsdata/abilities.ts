/**
 * `collectAbilities`: a unit's `abilities`, its own, all of them, and nothing else. No side
 * effects, so tests can import it.
 *
 * Read: `Abilities` profiles, and those of the `CHOICE_ABILITY_PROFILES` types, anywhere
 * beneath the datasheet, in `infoGroup`s too; core and
 * faction rules (linked or written inline) on the datasheet, its model entries and model
 * groups; and what the faction catalogue's own links to the datasheet add.
 *
 * Where print says otherwise than BSData, a table decides: `ALSO_JUDGED_IN` and
 * `LISTED_ALTHOUGH_HIDDEN` below, and `excludedModels.ts`, whose entries give no rules.
 *
 * Left out, each counted by cause:
 *  - what cannot be visible for this datasheet (`hidden.ts`), on itself or on the way to it;
 *  - enhancement groups and Crusade content;
 *  - weapon abilities, which a datasheet links only to explain another text, and the other rule
 *    links that do the same (`EXPLAINING_RULE_LINKS`).
 * A rule link beside an `Abilities` profile in an infoGroup, or on a wargear entry, explains
 * that profile and is not listed; a wargear entry with nothing but a rule link is reported.
 */

import { META_SUBTREES, MELEE_PROFILE, RANGED_PROFILE, attr, listOf, newDiagnostics, resolve } from './common';
import type { RunDiagnostics, SourceIndex, XmlNode } from './common';
import { DATASHEET_LIBRARIES, importsRootEntries } from './datasheets';
import { EXCLUDED_MODEL_ENTRIES } from './excludedModels';
import { categoryAdds, hiddenState } from './hidden';
import type { Forces, HiddenResult, PathStep } from './hidden';
import { UNIT_PROFILE, characteristics } from './modelEntries';

export const ABILITY_PROFILE = 'Abilities';

/**
 * Profile types BSData gives to the abilities a datasheet prints in a box of their own, for the
 * player to choose from: they are abilities too, and each has its text as its one
 * characteristic. The run report lists the profile types nobody reads; add one here only after
 * checking the printed datasheet. A type no datasheet holds fails the run with nothing written.
 */
export const CHOICE_ABILITY_PROFILES: readonly string[] = [
  'Crimson King',
  'Hero of Hades Hive',
  'Lord of the Death Guard',
  'Primarch of the First Legion',
  'Shadow Form',
  'Throttlerokkit Shokka Engine',
  'Triarch Abilities',
  'Warmaster',
  'Wrathful Presence',
];

const ABILITY_PROFILES: readonly string[] = [ABILITY_PROFILE, ...CHOICE_ABILITY_PROFILES];

/** What the parser reads; every other type met on a datasheet goes into the run report. */
const READ_PROFILES: ReadonlySet<string> = new Set([...ABILITY_PROFILES, UNIT_PROFILE, RANGED_PROFILE, MELEE_PROFILE]);

const isAbilityProfile = (profile: XmlNode): boolean => ABILITY_PROFILES.indexOf(attr(profile, 'typeName') ?? '') !== -1;

/** An ability profile's text; of a choice type, its one characteristic, whatever it is called. */
const abilityText = (profile: XmlNode): string | undefined => {
  const texts = characteristics(profile);
  if (attr(profile, 'typeName') === ABILITY_PROFILE) return texts.get('Description');
  return texts.size === 1 ? Array.from(texts.values())[0] : undefined;
};

/** The listed types no datasheet held. */
export const unusedAbilityProfiles = (
  met: ReadonlyMap<string, unknown>,
  listed: readonly string[] = CHOICE_ABILITY_PROFILES
): string[] => listed.filter((type) => !met.has(type));

/** The profile types met that the parser does not read, sorted, with the number of units each. */
export const unreadProfiles = (met: ReadonlyMap<string, ReadonlySet<string>>): [string, number][] =>
  Array.from(met.keys())
    .filter((type) => !READ_PROFILES.has(type))
    .sort()
    .map((type) => [type, met.get(type)?.size ?? 0]);

/**
 * BSData infoLink ids whose rule only explains another ability of the unit, as weapon abilities
 * do: print gives the rule under that ability's condition, not always. Check the printed
 * datasheet before adding one; an id that matches nothing fails the run with nothing written.
 */
export const EXPLAINING_RULE_LINKS: readonly string[] = [
  // Tech-Priest Enginseer: Lone Operative.
  '028b-b76b-55cd-1355',
  // Custodian Wardens: Feel No Pain.
  'd20c-53ed-92b7-2b1d',
  // Brotherhood Librarian: Feel No Pain.
  '73ff-70af-f177-b8ce',
  // Nekrosor Ammentar: Feel No Pain.
  '09c6-240a-cf21-85ac',
  // Broadside Battlesuits: Feel No Pain.
  'aebe-ad51-3e2c-3405',
  // Kroot Flesh Shaper: Feel No Pain.
  '7b4c-4f1f-d847-7996',
];

/** The listed link ids no datasheet held. */
export const unusedExplainingLinks = (
  used: ReadonlySet<string>,
  listed: readonly string[] = EXPLAINING_RULE_LINKS
): string[] => listed.filter((id) => !used.has(id));

/** 10th edition's weapon abilities: a rule of this name is never a unit's own ability. */
export const WEAPON_ABILITY_RULES: ReadonlySet<string> = new Set([
  'Anti-',
  'Assault',
  'Blast',
  'Conversion',
  'Conversion (Thunderkyn)',
  'Devastating Wounds',
  'Extra Attacks',
  'Hazardous',
  'Heavy',
  'Ignores Cover',
  'Indirect Fire',
  'Lance',
  'Lethal Hits',
  'Melta',
  'One Shot',
  'Pistol',
  'Precision',
  'Psychic',
  'Rapid Fire',
  'Sustained Hits',
  'Torrent',
  'Twin-linked',
]);

/** A catalogue whose datasheets are judged in further catalogues too. */
export interface JudgedIn {
  catalogue: string;
  files: readonly string[];
  /** BSData rule ids: only these rules are judged further. Without it, everything is. */
  rules?: readonly string[];
  reason: string;
}

/**
 * An ability visible for a datasheet in any of these is listed, as for the chapters that import
 * a base roster. Add a row only after checking the printed datasheets.
 */
export const ALSO_JUDGED_IN: readonly JudgedIn[] = [
  {
    catalogue: 'Imperium - Agents of the Imperium.cat',
    files: ['Imperium - Space Marines.cat'],
    reason: 'BSData hides Agents rules that only matter in another army; their datasheets print them',
  },
  {
    catalogue: 'Genestealer Cults.cat',
    files: ['Tyranids.cat'],
    // Synapse and Shadow in the Warp. Not everything: BSData rightly hides some Crucible picks here.
    rules: ['86aa-437f-260b-5cad', '395b-a159-b293-27aa'],
    reason: 'the Genestealer Cults versions of Tyranids datasheets print these two rules',
  },
];

/** The catalogue files of a table that were not found, one line each. The run fails on any. */
export const judgedInProblems = (index: SourceIndex, table: readonly JudgedIn[] = ALSO_JUDGED_IN): string[] =>
  table
    .reduce<string[]>((out, row) => out.concat(row.catalogue, row.files), [])
    .filter((file) => !index.catalogues.has(file))
    .map((file) => file + ': catalogue not found');

/** The listed rule ids no datasheet of their row's catalogue held. */
export const unusedJudgedRules = (used: ReadonlySet<string>, table: readonly JudgedIn[] = ALSO_JUDGED_IN): string[] =>
  table.reduce<string[]>((out, row) => out.concat((row.rules ?? []).filter((id) => !used.has(id))), []);

/**
 * BSData ids of `Abilities` profiles that are listed although `hidden="true"`, because the
 * printed datasheet lists them. Check it first.
 */
export const LISTED_ALTHOUGH_HIDDEN: readonly string[] = [
  // Telemon Heavy Dreadnought, "Devoted to Destruction": BSData applies it to the weapon itself.
  'bad7-0704-956b-29e3',
];

/** The listed ids no datasheet held. */
export const unusedListedProfiles = (
  used: ReadonlySet<string>,
  listed: readonly string[] = LISTED_ALTHOUGH_HIDDEN
): string[] => listed.filter((id) => !used.has(id));

/** "Enhancements" and "<something> Enhancements": detachment picks, not datasheet content. */
export const isEnhancementGroup = (name: string): boolean => /(^| )Enhancements$/.test(name);

const isCrusadeContent = (node: XmlNode): boolean => /^\s*crusade content/i.test(String(node.comment ?? ''));

export interface NamedAbility {
  name: string;
  description: string;
}

/** Why something found beneath a datasheet is not one of its abilities. Most telling first. */
export const LEFT_OUT_CAUSES = [
  'detachment',
  'other-faction',
  'not-this-datasheet',
  'never-shown',
  'weapon-ability',
  'explains-another',
  'excluded-model',
  'hidden-entry',
  'crusade',
  'enhancement',
] as const;
export type LeftOutCause = (typeof LEFT_OUT_CAUSES)[number];

export interface LeftOut {
  cause: LeftOutCause;
  /** The group, list or BSData condition that leaves it out. */
  detail: string;
}

/** One place an ability was found. */
export interface Candidate extends NamedAbility {
  /** Set when this occurrence does not count. */
  left?: LeftOut;
  /** The profile or rule it was read from, and the link that led to it. */
  part?: { node: XmlNode; link?: XmlNode };
  /** The model entry that holds it, below the datasheet. */
  owner?: string;
  /** How it was reached, to explain a change in the data. */
  via: {
    infoGroup: boolean;
    inlineRule: boolean;
    ruleLink: boolean;
    /** In what the catalogue's own link to the datasheet adds. */
    rootLink: boolean;
    /** Entries and groups between the datasheet and it. */
    depth: number;
  };
}

export interface AbilityContext {
  /**
   * The catalogues an ability may be visible in: the faction's own; for a base roster also those
   * of the chapters that import it, since its units are composed into each of them; and those
   * `ALSO_JUDGED_IN` names.
   */
  catalogueIds: string[];
  /**
   * The same without the chapters: for a datasheet each chapter gets its own copy of (a
   * [Crucible] character), so that the base copy holds no chapter's rule.
   */
  ownCatalogueIds: string[];
  /** Further catalogues for single rules, by rule id (the rows of `ALSO_JUDGED_IN` with `rules`). */
  ruleCatalogueIds: ReadonlyMap<string, readonly string[]>;
  /** The catalogue's root links to each datasheet, by datasheet id. */
  rootLinks: ReadonlyMap<string, XmlNode[]>;
  forces: Forces;
  /** Profile ids listed although `hidden="true"` (`LISTED_ALTHOUGH_HIDDEN`). */
  listedAlthoughHidden: ReadonlySet<string>;
  /** Rule link ids not listed (`EXPLAINING_RULE_LINKS`). */
  explainingLinks: ReadonlySet<string>;
  /** Model entries whose rules are not the unit's (`EXCLUDED_MODEL_ENTRIES`). */
  excludedModels: ReadonlySet<string>;
}

/**
 * The context of one faction catalogue. `factionFiles` are the catalogues that have a roster;
 * those of them that import `baseFile` are its chapters.
 */
export const abilityContextFor = (
  index: SourceIndex,
  catalogueFile: string,
  baseFile: string,
  factionFiles: readonly string[],
  judgedIn: readonly JudgedIn[] = ALSO_JUDGED_IN
): AbilityContext => {
  const idOf = (file: string): string | undefined => {
    const catalogue = index.catalogues.get(file);
    return catalogue === undefined ? undefined : attr(catalogue.root, 'id');
  };
  const catalogueIds = [idOf(catalogueFile) ?? ''];
  const chapterIds: string[] = [];
  const baseId = idOf(baseFile);
  if (catalogueFile === baseFile && baseId !== undefined) {
    factionFiles.forEach((file) => {
      const catalogue = index.catalogues.get(file);
      const id = idOf(file);
      if (file !== baseFile && id !== undefined && catalogue !== undefined && importsRootEntries(catalogue, baseId)) {
        catalogueIds.push(id);
        chapterIds.push(id);
      }
    });
  }

  const ruleCatalogueIds = new Map<string, string[]>();
  judgedIn
    .filter((row) => row.catalogue === catalogueFile)
    .forEach((row) => {
      const ids = row.files.map(idOf).filter((id): id is string => id !== undefined);
      if (row.rules === undefined) catalogueIds.push(...ids);
      else row.rules.forEach((rule) => ruleCatalogueIds.set(rule, (ruleCatalogueIds.get(rule) ?? []).concat(ids)));
    });

  const rootLinks = new Map<string, XmlNode[]>();
  const sources = [catalogueFile].concat(
    DATASHEET_LIBRARIES.filter((pair) => pair.catalogue === catalogueFile).map((pair) => pair.library)
  );
  sources.forEach((file) => {
    const catalogue = index.catalogues.get(file);
    if (catalogue === undefined) return;
    listOf(catalogue.root, 'entryLinks', 'entryLink').forEach((link) => {
      const target = attr(link, 'targetId');
      if (target === undefined) return;
      rootLinks.set(target, (rootLinks.get(target) ?? []).concat([link]));
    });
  });

  const forceIds = new Set<string>();
  let chosen: string | undefined;
  index.catalogues.forEach((catalogue) => {
    listOf(catalogue.root, 'forceEntries', 'forceEntry').forEach((force) => {
      const id = attr(force, 'id');
      if (id === undefined) return;
      forceIds.add(id);
      if (attr(force, 'name') === 'Army Roster') chosen = id;
    });
  });

  return {
    catalogueIds,
    ownCatalogueIds: catalogueIds.filter((id) => !chapterIds.includes(id)),
    ruleCatalogueIds,
    rootLinks,
    forces: { ids: forceIds, chosen },
    listedAlthoughHidden: new Set(LISTED_ALTHOUGH_HIDDEN),
    explainingLinks: new Set(EXPLAINING_RULE_LINKS),
    excludedModels: new Set(EXCLUDED_MODEL_ENTRIES),
  };
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const nameOfId = (index: SourceIndex, id: string): string => {
  const node = resolve(index, id);
  return (node === undefined ? undefined : attr(node, 'name')) ?? id;
};

/**
 * A condition in words, with entry and category names for ids. Also a holder `hidden.ts` could
 * not read for its `repeats` or `localConditionGroups`.
 */
export const describeCondition = (index: SourceIndex, condition: XmlNode): string => {
  const word = (key: string, node: XmlNode = condition): string => nameOfId(index, attr(node, key) ?? '');
  if (condition.repeats !== undefined) {
    const repeats = listOf(condition, 'repeats', 'repeat').map(
      (r) => (attr(r, 'value') ?? '') + ' ' + word('childId', r) + ' in ' + word('scope', r)
    );
    return 'repeats ' + repeats.join(', ');
  }
  if (condition.localConditionGroups !== undefined) return 'localConditionGroups';
  const type = attr(condition, 'type') ?? '';
  const value = /instanceOf$/i.test(type) ? '' : ' ' + (attr(condition, 'value') ?? '');
  return type + value + ' ' + word('childId') + ' in ' + word('scope');
};

const causeOf = (result: HiddenResult): LeftOutCause => {
  if (result.deciding.length === 0) return 'never-shown';
  const scopes = result.deciding.map((c) => attr(c, 'scope'));
  if (scopes.indexOf('force') !== -1 || scopes.indexOf('roster') !== -1) return 'detachment';
  return scopes.indexOf('primary-catalogue') !== -1 ? 'other-faction' : 'not-this-datasheet';
};

const childEntries = (node: XmlNode): XmlNode[] =>
  listOf(node, 'selectionEntries', 'selectionEntry')
    .concat(listOf(node, 'selectionEntryGroups', 'selectionEntryGroup'))
    .concat(listOf(node, 'sharedSelectionEntries', 'selectionEntry'));

/** Whether a holder itself carries a profile of one of these kinds, inline or linked. */
const hasProfile = (index: SourceIndex, holders: XmlNode[], typeNames: readonly string[]): boolean =>
  holders.some(
    (holder) =>
      listOf(holder, 'profiles', 'profile').some((p) => typeNames.indexOf(attr(p, 'typeName') ?? '') !== -1) ||
      listOf(holder, 'infoLinks', 'infoLink').some((link) => {
        const target = resolve(index, attr(link, 'targetId'));
        return target !== undefined && typeNames.indexOf(attr(target, 'typeName') ?? '') !== -1;
      })
  );

/** A model entry, or an entry or group that has model entries beneath it. */
const holdsModels = (index: SourceIndex, node: XmlNode, seen: Set<XmlNode> = new Set()): boolean => {
  const type = attr(node, 'type');
  if (type === 'model' || type === 'unit' || hasProfile(index, [node], [UNIT_PROFILE])) return true;
  if (seen.has(node)) return false;
  seen.add(node);
  const linked = listOf(node, 'entryLinks', 'entryLink')
    .map((link) => resolve(index, attr(link, 'targetId')))
    .filter((target): target is XmlNode => target !== undefined);
  return childEntries(node)
    .concat(linked)
    .some((child) => META_SUBTREES.indexOf(attr(child, 'name') ?? '') === -1 && holdsModels(index, child, seen));
};

const pathStepOf = (node: XmlNode, links: XmlNode[]): PathStep => {
  const holders = [node].concat(links);
  const of = (read: (holder: XmlNode) => (string | undefined)[]): string[] =>
    holders.reduce<string[]>((out, holder) => out.concat(read(holder).filter((v): v is string => v !== undefined)), []);
  return {
    ids: of((h) => [attr(h, 'id'), attr(h, 'targetId')]),
    categories: of((h) => listOf(h, 'categoryLinks', 'categoryLink').map((c) => attr(c, 'targetId'))),
    addedCategories: [],
    type: attr(node, 'type'),
    isEntry: attr(node, 'type') !== undefined,
  };
};

/** Two texts that differ only in layout or emphasis marks are one. */
const sameText = (a: string, b: string): boolean => {
  const plain = (s: string): string => s.replace(/[\^*■]/g, '').replace(/\s+/g, ' ').trim();
  return plain(a) === plain(b);
};

/* ------------------------------------------------------------------ */
/* The walk                                                            */
/* ------------------------------------------------------------------ */

/** Where the walk is: an entry or group, and what has been decided on the way to it. */
interface Frame {
  path: PathStep[];
  /** The catalogues the way here is still visible in. */
  catalogueIds: string[];
  left?: LeftOut;
  owner?: string;
  /** Model entries and groups take rules; wargear entries only explain with them. */
  takesRules: boolean;
  /** At or under a model entry of `EXCLUDED_MODEL_ENTRIES`: its profiles count, its rules do not. */
  excludedModel: boolean;
  rootLink: boolean;
}

export interface AbilitySurvey {
  abilities: NamedAbility[];
  /** Every occurrence, those left out included. */
  candidates: Candidate[];
  /** The same in the order the list is built from. */
  ordered: Candidate[];
  /** Conditions that could not be decided (their node is kept), in words. */
  unknownConditions: string[];
  /** Rules a wargear entry links with no text of its own beside it, as "entry | rule". */
  wargearRules: string[];
  /** The types of the profiles met, left-out ones included. */
  profileTypes: string[];
}

/**
 * The occurrences that make a list: those not left out, a name once. One name twice only where
 * each is a different model's and the texts differ.
 */
export const keptCandidates = <T extends Candidate>(ordered: T[]): T[] => {
  const kept: T[] = [];
  ordered.forEach((candidate) => {
    if (candidate.left !== undefined) return;
    const same = kept.filter((k) => k.name === candidate.name);
    const otherModel =
      candidate.owner !== undefined &&
      same.every(
        (k) => k.owner !== undefined && k.owner !== candidate.owner && !sameText(k.description, candidate.description)
      );
    if (same.length === 0 || otherModel) kept.push(candidate);
  });
  return kept;
};

/**
 * One walk of the datasheet, assuming the unit's picks can add the categories `addable`.
 * `added` returns those the picks it found visible really can. The entries of `skip` are not
 * walked (a [Crucible] character's picks).
 */
const walkDatasheet = (
  index: SourceIndex,
  datasheet: XmlNode,
  context: AbilityContext,
  diagnostics: RunDiagnostics,
  addable: string[],
  skip: ReadonlySet<XmlNode>
): AbilitySurvey & { added: Set<string> } => {
  const added = new Set<string>();
  const found: Candidate[] = [];
  /** The datasheet's own rule links, listed after everything else the walk reads. */
  const sheetRules: Candidate[] = [];
  const unknownConditions: string[] = [];
  const wargearRules: string[] = [];
  const stack = new Set<XmlNode>();
  const profileTypes = new Set<string>();

  const meet = (profile: XmlNode): void => {
    const type = attr(profile, 'typeName');
    if (type === undefined) return;
    profileTypes.add(type);
    // A choice profile with no single text cannot be read, so it is reported like an unread type.
    if (CHOICE_ABILITY_PROFILES.indexOf(type) !== -1 && abilityText(profile) === undefined) {
      profileTypes.add(type + ' (not one characteristic)');
    }
  };

  /** Judges one node's `hidden` in every catalogue still open, and narrows the frame. */
  const judge = (node: XmlNode, frame: Frame, onTheWay = false): Frame => {
    let first: HiddenResult | undefined;
    const open = frame.catalogueIds.filter((catalogueId) => {
      const result = hiddenState(node, { catalogueId, path: frame.path, forces: context.forces });
      if (first === undefined) first = result;
      result.unknown.forEach((c) => unknownConditions.push(describeCondition(index, c)));
      return result.state !== true;
    });
    if (open.length > 0) return { ...frame, catalogueIds: open };
    if (frame.left !== undefined || first === undefined) return frame;
    const words = first.deciding.map((c) => describeCondition(index, c)).join(first.unless ? ' or ' : ' and ');
    const why = words === '' ? 'hidden="true"' : (first.unless ? 'hidden unless ' : 'hidden if ') + words;
    const left: LeftOut = onTheWay
      ? { cause: 'hidden-entry', detail: (attr(node, 'name') ?? '') + ': ' + why }
      : { cause: causeOf(first), detail: why };
    return { ...frame, left };
  };

  const add = (
    list: Candidate[],
    name: string | undefined,
    text: string | undefined,
    frame: Frame,
    how: { infoGroup: boolean; inlineRule: boolean; ruleLink: boolean },
    part?: Candidate['part']
  ): void => {
    if (name === undefined || text === undefined || text.trim() === '') return;
    const candidate: Candidate = {
      name,
      description: text.trim(),
      via: { ...how, rootLink: frame.rootLink, depth: frame.path.length - 1 },
    };
    if (part !== undefined) candidate.part = part;
    if (frame.left !== undefined) candidate.left = frame.left;
    if (frame.owner !== undefined) candidate.owner = frame.owner;
    list.push(candidate);
  };

  const addProfile = (profile: XmlNode, frame: Frame, infoGroup: boolean, link?: XmlNode): void => {
    const id = attr(profile, 'id');
    const listed = id !== undefined && context.listedAlthoughHidden.has(id);
    if (listed) diagnostics.listedHiddenProfiles.add(id);
    // A listed profile is judged without its `hidden` attribute; its modifiers still apply.
    const judged = judge(listed ? { ...profile, '@_hidden': 'false' } : profile, frame);
    add(
      found,
      attr(profile, 'name'),
      abilityText(profile),
      judged,
      { infoGroup, inlineRule: false, ruleLink: false },
      link === undefined ? { node: profile } : { node: profile, link }
    );
  };

  /** A rule, linked (`link`) or written inline. */
  const addRule = (rule: XmlNode, link: XmlNode | undefined, frame: Frame, infoGroup: boolean, wargear: string): void => {
    const name = attr(rule, 'name') || (link === undefined ? undefined : attr(link, 'name'));
    if (name === undefined || typeof rule.description !== 'string') return;
    // A rule of a row with `rules` is judged in that row's catalogues too; the way to it is not.
    const ruleId = attr(rule, 'id') ?? '';
    const further = context.ruleCatalogueIds.get(ruleId);
    if (further !== undefined) diagnostics.judgedRulesMet.add(ruleId);
    const here = further === undefined ? frame : { ...frame, catalogueIds: frame.catalogueIds.concat(further) };
    let judged = judge(rule, link === undefined ? here : judge(link, here));
    const isWeaponAbility = WEAPON_ABILITY_RULES.has(name);
    const linkId = (link === undefined ? undefined : attr(link, 'id')) ?? '';
    const explains = context.explainingLinks.has(linkId);
    if (explains) diagnostics.explainingLinksMet.add(linkId);
    if (!frame.takesRules) {
      if (wargear !== '' && !isWeaponAbility && judged.left === undefined) wargearRules.push(wargear + ' | ' + name);
      return;
    }
    if (isWeaponAbility && frame.left === undefined) {
      judged = { ...judged, left: { cause: 'weapon-ability', detail: 'on the weapon ability list' } };
    } else if (explains && frame.left === undefined) {
      judged = { ...judged, left: { cause: 'explains-another', detail: 'a link in EXPLAINING_RULE_LINKS' } };
    } else if (frame.excludedModel && frame.left === undefined) {
      judged = { ...judged, left: { cause: 'excluded-model', detail: 'a rule of an entry in EXCLUDED_MODEL_ENTRIES' } };
    }
    const onSheet = frame.path.length === 1 && !infoGroup && link !== undefined;
    add(
      onSheet ? sheetRules : found,
      name,
      rule.description,
      judged,
      { infoGroup, inlineRule: link === undefined, ruleLink: link !== undefined },
      link === undefined ? { node: rule } : { node: rule, link }
    );
  };

  /**
   * The profiles, infoGroups and rules one holder (an entry, group, link or infoGroup) carries.
   * `explained`: a profile sits beside the rules, so they only explain it. `wargear` names a
   * wargear entry whose rules are to be reported.
   */
  const read = (holder: XmlNode, frame: Frame, infoGroup: boolean, explained: boolean, wargear: string): void => {
    listOf(holder, 'profiles', 'profile').forEach((p) => {
      meet(p);
      if (isAbilityProfile(p)) addProfile(p, frame, infoGroup);
    });

    const groups: { group: XmlNode; link?: XmlNode }[] = [];
    const rules: { rule: XmlNode; link: XmlNode }[] = [];
    listOf(holder, 'infoLinks', 'infoLink').forEach((link) => {
      const target = resolve(index, attr(link, 'targetId'));
      if (target === undefined) {
        diagnostics.unresolvedInfoLinks += 1;
      } else if (attr(link, 'type') === 'infoGroup') {
        groups.push({ group: target, link });
      } else if (attr(target, 'typeName') === undefined) {
        rules.push({ rule: target, link });
      } else {
        meet(target);
        if (isAbilityProfile(target)) addProfile(target, judge(link, frame), infoGroup, link);
      }
    });
    listOf(holder, 'infoGroups', 'infoGroup').forEach((group) => groups.push({ group }));

    groups.forEach(({ group, link }) => {
      if (stack.has(group)) return;
      stack.add(group);
      const inner = judge(group, link === undefined ? frame : judge(link, frame));
      read(group, inner, true, hasProfile(index, [group], ABILITY_PROFILES), wargear);
      stack.delete(group);
    });

    if (explained) return;
    listOf(holder, 'rules', 'rule').forEach((rule) => addRule(rule, undefined, frame, infoGroup, wargear));
    rules.forEach(({ rule, link }) => addRule(rule, link, frame, infoGroup, wargear));
  };

  const visit = (node: XmlNode, links: XmlNode[], above: Frame): void => {
    const holders = [node].concat(links);
    const names = holders.map((h) => attr(h, 'name') ?? '');
    if (names.some((n) => META_SUBTREES.indexOf(n) !== -1) || stack.has(node) || skip.has(node)) return;
    stack.add(node);

    const isSheet = above.path.length === 0;
    const modelBearing = isSheet || holdsModels(index, node);
    const step = pathStepOf(node, links);
    // What a pick adds to the datasheet is asked of the datasheet, the first step.
    if (isSheet) step.addedCategories = addable;
    let frame: Frame = {
      ...above,
      path: above.path.concat([step]),
      takesRules: modelBearing,
      excludedModel: above.excludedModel || context.excludedModels.has(attr(node, 'id') ?? ''),
      owner: !isSheet && attr(node, 'type') === 'model' ? attr(node, 'id') : above.owner,
    };

    // A subtree left out is still read, so that what it holds is counted.
    if (frame.left === undefined) {
      const enhancements = names.find(isEnhancementGroup);
      const crusade = holders.find(isCrusadeContent);
      if (enhancements !== undefined) {
        frame.left = { cause: 'enhancement', detail: 'group "' + enhancements + '"' };
      } else if (crusade !== undefined) {
        frame.left = { cause: 'crusade', detail: (attr(crusade, 'name') ?? '') + ': <comment>Crusade content' };
      }
    }
    // The datasheet itself is what the player picks, so its own `hidden` is not judged.
    if (!isSheet) holders.forEach((holder) => (frame = judge(holder, frame, true)));

    if (frame.left === undefined) {
      // In every catalogue still open: a chapter's pick can add what the base's cannot.
      frame.catalogueIds.forEach((catalogueId) => {
        const scene = { catalogueId, path: frame.path, forces: context.forces };
        holders.forEach((holder) => categoryAdds(holder, scene).forEach((category) => added.add(category)));
      });
    }

    // Reported only for an entry with no ability or weapon profile of its own.
    const wargear =
      modelBearing || hasProfile(index, holders, [...ABILITY_PROFILES, RANGED_PROFILE, MELEE_PROFILE]) ? '' : names[0];
    // Beside a wargear entry's own Abilities profile, its rules only explain that text.
    const explained = !modelBearing && hasProfile(index, holders, ABILITY_PROFILES);
    const frameOf = (i: number): Frame => (isSheet && i > 0 ? { ...frame, rootLink: true } : frame);
    holders.forEach((holder, i) => read(holder, frameOf(i), false, explained, wargear));
    holders.forEach((holder, i) => {
      childEntries(holder).forEach((child) => visit(child, [], frameOf(i)));
      listOf(holder, 'entryLinks', 'entryLink').forEach((link) => {
        const target = resolve(index, attr(link, 'targetId'));
        if (target === undefined) diagnostics.unresolvedEntryLinks += 1;
        else visit(target, [link], frameOf(i));
      });
    });
    stack.delete(node);
  };

  visit(datasheet, context.rootLinks.get(attr(datasheet, 'id') ?? '') ?? [], {
    path: [],
    catalogueIds: context.catalogueIds,
    takesRules: true,
    excludedModel: false,
    rootLink: false,
  });

  // A rule the datasheet itself links keeps its place in the list, wherever else it is met.
  const listed = sheetRules.filter((c) => c.left === undefined);
  const ordered = found
    .filter((c) => !listed.some((r) => r.name === c.name && sameText(r.description, c.description)))
    .concat(sheetRules);

  return {
    added,
    abilities: keptCandidates(ordered).map(({ name, description }) => ({ name, description })),
    candidates: found.concat(sheetRules),
    ordered,
    unknownConditions: Array.from(new Set(unknownConditions)),
    wargearRules: Array.from(new Set(wargearRules)),
    profileTypes: Array.from(profileTypes),
  };
};

export const surveyAbilities = (
  index: SourceIndex,
  datasheet: XmlNode,
  context: AbilityContext,
  diagnostics: RunDiagnostics,
  skip: ReadonlySet<XmlNode> = new Set()
): AbilitySurvey => {
  // A pick may show another pick that adds a category in turn: walk until no more appear.
  const addable = new Set<string>();
  for (;;) {
    const counted = newDiagnostics();
    const survey = walkDatasheet(index, datasheet, context, counted, Array.from(addable), skip);
    const more = Array.from(survey.added).filter((category) => !addable.has(category));
    if (more.length === 0) {
      diagnostics.unresolvedEntryLinks += counted.unresolvedEntryLinks;
      diagnostics.unresolvedInfoLinks += counted.unresolvedInfoLinks;
      counted.listedHiddenProfiles.forEach((id) => diagnostics.listedHiddenProfiles.add(id));
      counted.judgedRulesMet.forEach((id) => diagnostics.judgedRulesMet.add(id));
      counted.explainingLinksMet.forEach((id) => diagnostics.explainingLinksMet.add(id));
      return survey;
    }
    more.forEach((category) => addable.add(category));
  }
};

/** `surveyAbilities`, with what was left out recorded in the run's diagnostics. */
export const recordAbilities = (
  index: SourceIndex,
  datasheet: XmlNode,
  context: AbilityContext,
  diagnostics: RunDiagnostics,
  unitLabel: string,
  skip?: ReadonlySet<XmlNode>
): AbilitySurvey => {
  const survey = surveyAbilities(index, datasheet, context, diagnostics, skip);
  const listed = new Set(survey.abilities.map((a) => a.name));
  const causes = new Map<string, number>();
  survey.candidates.forEach(({ name, left }) => {
    if (left === undefined || listed.has(name)) return;
    const rank = LEFT_OUT_CAUSES.indexOf(left.cause);
    causes.set(name, Math.min(rank, causes.get(name) ?? rank));
  });
  causes.forEach((rank, name) => {
    const cause = LEFT_OUT_CAUSES[rank];
    const units = diagnostics.abilitiesLeftOut.get(cause) ?? new Set<string>();
    diagnostics.abilitiesLeftOut.set(cause, units.add(unitLabel + ' | ' + name));
  });
  survey.unknownConditions.forEach((condition) => {
    diagnostics.abilityUnknownConditions.set(condition, (diagnostics.abilityUnknownConditions.get(condition) ?? 0) + 1);
  });
  survey.wargearRules.forEach((entry) => diagnostics.wargearRuleLinks.add(entry));
  survey.profileTypes.forEach((type) => {
    const units = diagnostics.profileTypes.get(type) ?? new Set<string>();
    diagnostics.profileTypes.set(type, units.add(unitLabel));
  });
  return survey;
};

/** `surveyAbilities`' list, with what was left out recorded in the run's diagnostics. */
export const collectAbilities = (
  index: SourceIndex,
  datasheet: XmlNode,
  context: AbilityContext,
  diagnostics: RunDiagnostics,
  unitLabel: string
): NamedAbility[] => recordAbilities(index, datasheet, context, diagnostics, unitLabel).abilities;
