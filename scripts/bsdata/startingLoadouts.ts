/**
 * What a model starts with where BSData names no usable default (task 16.10): a table of
 * choices confirmed by hand against the printed datasheets (owner decision: the printed start
 * is the default). Only BSData ids and unit names are written here, never a loadout.
 *
 * An entry with an empty `optionIds` does the reverse: it takes away the default BSData names,
 * so the group starts unpicked.
 *
 * Why a table and not a rule: an option's own minimum covers only a few of these groups and is
 * wrong for others, and the 10th-edition data is final, so the list does not grow.
 *
 * `buildWargear` applies an entry to the choice group it names; the group then has these
 * defaults and no others (none for an empty list), and they join the carried gear and `replaces` like any default. An
 * entry that matches no group, or names an option the group doesn't offer, fails the run, so a
 * stale entry can't pass silently. Pure; importable by tests.
 */

/** One wargear group of the datasheets. */
export interface StartingLoadout {
  /** BSData id of the wargear group (or of the link that reaches it). */
  groupId: string;
  /** Only this datasheet, for a group shared by units whose printed start differs. */
  datasheetId?: string;
  /** Only this model entry, for a group shared by models whose printed start differs. */
  modelId?: string;
  /**
   * BSData ids of the options a model starts with; an id listed twice is two copies. An empty
   * list is no default at all, also in a group that requires a pick.
   */
  optionIds?: readonly string[];
  /** BSData ids of options that are fixed gear, not a choice: carried, and no longer offered. */
  fixedIds?: readonly string[];
}

export const STARTING_LOADOUTS: readonly StartingLoadout[] = [
  // Centurion Assault Squad: Weapon Option (assault centurion sergeant)
  { groupId: 'd35f-ba76-b150-9a05', optionIds: ['73bd-8d81-34dc-a8af'] },
  // Centurion Assault Squad: Weapon Option (assault centurion)
  { groupId: '2e61-a3ba-8898-a22f', optionIds: ['86cf-487c-f987-d744'] },
  // Chaplain with Jump Pack: Weapon
  { groupId: '68df-cc7a-f4ab-4114', optionIds: ['0224-bfd2-568d-0f47'] },
  // Dreadnought: Dreadnought Arm Weapons
  { groupId: '5e5-b233-2612-f069', optionIds: ['94b-7c6c-1d21-ce9e'] },
  // Dreadnought: Dreadnought Heavy Weapons
  { groupId: '80b2-aa43-69ee-d46d', optionIds: ['a152-b009-798e-1d3'] },
  // Gladiator Lancer: Sponson Weapons
  { groupId: '87a0-936a-57d3-5408', optionIds: ['4675-c17f-6516-e5b3'] },
  // Hammerfall Bunker: Weapon Option
  { groupId: '1557-146f-bbf4-7643', optionIds: ['2366-64fb-41f8-5612'] },
  // Hellblaster Squad: Pistol Option (hellblaster sergeant)
  { groupId: 'adf2-4bf1-bc97-2b18', optionIds: ['64d9-976-6c0a-d06f'] },
  // Impulsor: Sponsons
  { groupId: 'edd-ef25-4c7f-69d8', optionIds: ['52d7-5eff-50c4-6803'] },
  // Vanguard Veteran Squad [Legends]: Pistol Option (vanguard veterans)
  { groupId: '1944-f0c4-324e-722e', optionIds: ['9311-cda1-9bd6-1827'] },
  // Relic Terminator Squad [Legends]: Ranged Weapon Option (relic terminator sergeant)
  { groupId: 'e8de-672d-7a99-11d', optionIds: ['3065-9640-be09-4470'] },
  // Terminator Squad: Melee Weapon Option (terminator w heavy weapon)
  { groupId: '7089-ff75-d1ab-f0c5', optionIds: ['24dc-f621-033b-474a'] },
  // Vanguard Veteran Squad with Jump Packs: Pistol Option (vanguard veterans with jump packs)
  { groupId: '1afc-6f0a-4423-db37', optionIds: ['c252-ce95-be5e-ac20'] },
  // Stormtalon Gunship: Weapon Option
  { groupId: '38e4-a899-1d7c-369d', optionIds: ['a1d5-fc81-d4ef-d6c3'] },
  // Chaplain Venerable Dreadnought [Legends]: Left Arm Weapon
  { groupId: 'a2e1-5df8-84dc-4e4d', optionIds: ['36fe-c2f6-8a27-7f9e'] },
  // Canoness: Melee Weapon
  { groupId: '993b-f1fc-6c99-684c', optionIds: ['990b-63f3-ceb5-aa67'] },
  // Fortis Kill Team [Legends]: Weapon Option (kill team intercessor w special weapon)
  { groupId: '22f4-561e-d348-822c', optionIds: ['34ea-cb1f-0694-1bce'] },
  // Fortis Kill Team [Legends]: Melee Option (kill team intercessor w melee option)
  { groupId: '5aa1-f527-0d3b-ee76', optionIds: ['0cb4-f20b-0f80-5da5'] },
  // Aquila Kill Team: Weapon (gravis veteran w infernus heavy bolter)
  { groupId: 'd68c-6a7f-eb5a-546a', optionIds: ['7227-dd49-014c-a31c'] },
  // Baneblade, Banehammer, Banesword, Doomhammer, Hellhammer, Shadowsword, Stormlord: Sponsons
  { groupId: 'b229-8645-2610-64f5', optionIds: ['ae3b-747f-276f-e46a'] },
  // Stormsword: Sponsons
  { groupId: 'c966-7f2a-8956-c119', optionIds: ['45fd-4107-1a7b-5a6e'] },
  // Arkurian Stormhammer [Legends]: Multi-laser
  { groupId: '629f-efb1-565a-607', optionIds: ['698d-f738-ff73-4943'] },
  // Crusader Squad: Pistol (sword brother)
  { groupId: '5c24-7e8d-159e-8aad', optionIds: ['97be-d160-ab37-1b1e'] },
  // Crusader Squad [Legends]: Weapon Option 1 (sword brother)
  { groupId: '3d66-d1e0-648c-10d7', optionIds: ['b27e-04cd-2f77-4615'] },
  // Crusader Squad [Legends]: Weapon Option 2 (sword brother)
  { groupId: '92ba-31e2-640d-3ba3', optionIds: ['af4e-505b-23d6-e232'] },
  // Terminator Squad: Melee Weapon Option (terminator w heavy weapon)
  { groupId: '191c-6b37-f667-1321', optionIds: ['2091-913a-2894-0d9f'] },
  // Sternguard Veteran Squad: Weapon Option (sternguard veteran sergeant)
  { groupId: '8947-fba3-8407-b5f2', optionIds: ['c2ed-611e-50b1-cf08'] },
  // Baal Predator: Turret Weapon
  { groupId: 'd6b1-a463-2afa-bf38', optionIds: ['6e27-0c48-29c0-36cc'] },
  // Furioso Dreadnought [Legends]: Weapon Options
  { groupId: 'e057-c5ab-9725-96f1', optionIds: ['28d7-3dc4-b3be-bfed'] },
  // Sanguinary Guard: Ranged Weapon
  { groupId: '7713-28f3-c9d1-4da1', optionIds: ['f64-f4db-cee7-c077'] },
  // Death Company Marines with Jump Packs: Melee Weapon (death company marine w alternate weapons)
  { groupId: '9068-ef9c-8583-ceb2', optionIds: ['0dfe-06f1-349f-8d28'] },
  // Death Company Marines: Replace Chainsword (death company marine w alternate weapons)
  { groupId: 'fff9-ea18-368c-d4a1', optionIds: ['8b85-90a0-8aca-7fbe'] },
  // Cultist Mob with Firearms [Legends]: Wargear (cultist champion)
  { groupId: '4eb4-a48c-9b66-76e', optionIds: ['6267-d4f4-5513-2fc0'] },
  // Deathwing Terminator Squad: Ranged Weapon (deathwing terminator w heavy weapon)
  { groupId: '263b-cdd4-4c43-5d67', optionIds: ['8a70-bda3-1248-800c'] },
  // Deathwing Command Squad [Legends]: Ranged Weapon (deathwing terminator w heavy weapon)
  { groupId: 'aa80-402e-3076-bf8d', optionIds: ['f112-e300-a2ec-d614'] },
  // Talonstrike Kill Team: Melee option (kill team sergeant w jump pack)
  { groupId: '4c4f-3851-2888-5bd7', optionIds: ['0433-b01b-4de7-f132'] },
  // Incubi: Wargear (klaivex)
  { groupId: '1cbd-52f1-12ea-746d', optionIds: ['914b-4bf2-ef28-e63a'] },
  // Paladin Squad: Weapon Choice (paladin with ancients banner)
  { groupId: 'f8cc-ac46-67b2-46f6', optionIds: ['da8d-5831-24fd-ad46'] },
  // Cthonian Earthshakers: Main weapon (cthonian earthshaker)
  { groupId: '407f-7414-00fe-a189', optionIds: ['9170-fbc8-e679-4182'] },
  // Deff Dread: Wargear Options
  { groupId: '2f50-9d15-a92e-fb8c', optionIds: ['9f50-ada6-8082-15e7', '9f50-ada6-8082-15e7', '7cfa-bba3-f906-b473', '7cfa-bba3-f906-b473'] },
  // Tankbustas: Wargear Options (boss nob)
  { groupId: '8d8e-4af3-cf19-7732', optionIds: ['3095-c083-618d-f3c2', '3095-c083-618d-f3c2'] },
  // Deff Rolla Battle Fortress [Legends]: Big Gunz
  { groupId: '6d7e-3046-8d01-6a36', optionIds: ['2f65-2b9d-1968-4cd5', 'f587-96e-8972-71a2', 'f587-96e-8972-71a2'] },
  // Breaka Boyz: Wargear Options (boss nob)
  { groupId: '7d9e-641f-61fc-65cc', optionIds: ['a35e-42b2-c786-aa66', '5eb7-e403-1abe-3160'] },
  // Iron Priest on Thunderwolf [Legends]: Boltgun Options
  { groupId: 'ccd4-f9c4-b048-adb', optionIds: ['44f0-b33e-40ef-907f'] },
  // Wolf Guard Headtakers: Weapon Option
  { groupId: '98c6-b4c7-a1dd-24d5', optionIds: ['5377-e9e5-b324-dd08'] },
  // Sky Ray Gunship: Twin Pulse Carbines
  { groupId: '3dc9-6bc8-0575-c1c4', optionIds: ['7ad3-2853-6bba-c6b4'] },
  // AX-1-0 Tiger Shark: Burst Cannons
  { groupId: 'c468-7140-2a88-0286', optionIds: ['efc7-7546-a4eb-d2e4'] },
  // Gladiator Valiant (Black Templars): Pintle Mount Option. One option is fixed gear, as on
  // the Space Marines datasheet, which carries it and offers no choice of it.
  { groupId: '9b10-aced-7aeb-ba29', fixedIds: ['3144-17de-9e9c-18fe'] },
  // Hand of the Archon: Weapon Choice (kabalite agent with special weapon). No default: the
  // model is optional and the app cannot yet pick an optional model's default, so a BSData
  // default could be neither picked nor given back. Remove this entry when it can (task 21.20).
  { groupId: '0f18-c0f1-993a-ae14', optionIds: [] },
];

/** The entry for a group, or undefined. Two entries matching one group is an error. */
export const findStartingLoadout = (
  table: readonly StartingLoadout[],
  groupIds: readonly string[],
  datasheetId: string | undefined,
  modelId: string | undefined
): StartingLoadout | undefined => {
  const found = table.filter(
    (entry) =>
      groupIds.indexOf(entry.groupId) !== -1 &&
      (entry.datasheetId === undefined || entry.datasheetId === datasheetId) &&
      (entry.modelId === undefined || entry.modelId === modelId)
  );
  if (found.length > 1) {
    throw new Error('starting loadouts: two entries match wargear group ' + found[0].groupId);
  }
  return found[0];
};

/**
 * The choices (by index) an entry's ids name, one per id, in the entry's order. `choices` holds
 * the BSData ids of each option of the group.
 */
export const choicesNamed = (
  entry: StartingLoadout,
  ids: readonly string[],
  choices: readonly (readonly string[])[]
): number[] =>
  ids.map((id) => {
    const hits: number[] = [];
    choices.forEach((refIds, i) => {
      if (refIds.indexOf(id) !== -1) hits.push(i);
    });
    if (hits.length !== 1) {
      throw new Error(
        'starting loadouts: option ' +
          id +
          ' matches ' +
          String(hits.length) +
          ' options of wargear group ' +
          entry.groupId
      );
    }
    return hits[0];
  });

/** The entries no datasheet used. */
export const unusedStartingLoadouts = (
  table: readonly StartingLoadout[],
  used: ReadonlyMap<StartingLoadout, unknown>
): StartingLoadout[] => table.filter((entry) => !used.has(entry));
