/**
 * The stored form of an army (task 6.19, design `tasks/designs/6.19-stored-army-references.md`):
 * the army's own choices, with each unit a reference to a datasheet. The datasheet itself
 * (stats, weapons, tiers, options) and every price are looked up from current data when the
 * army is loaded, so none of it is stored. Used by storage (6.19d) and by import and export (6.19e).
 */

/**
 * Version of the `armies-v2` envelope. A higher number on disk is a newer build's data. History: 1 and 2
 * had no wargear; 3 (task 6.9b) adds a unit's `wargear`. Version 2 reads as it is (a no-op step), so
 * the next save writes 3 and an older build, which refuses 3, can no longer drop the choices.
 */
export const ARMIES_SCHEMA_VERSION = 3;

/** The `localStorage` key of the reference format. The legacy `armies` key is never edited. */
export const ARMIES_V2_KEY = 'armies-v2';

export interface StoredUnit {
  /** Today's `Unit.id` on an army unit: unique within the army. */
  instanceId: string;
  /** The datasheet's id inside its roster, e.g. `intercessor-squad`. */
  datasheetId: string;
  /** The roster to load: the unit's `faction` when added (`Blood Angels`, `Orks`, ...). */
  roster: string;
  /** Readable label; shown if the datasheet is missing, and used to re-find a unit whose id changed. */
  name: string;
  /** Model group id -> model count. */
  composition?: Record<string, number>;
  /** An id the datasheet no longer has is dropped at load (the option resets to its default). */
  selectedOptions?: string[];
  /**
   * Wargear chosen beyond the defaults (task 6.9b): ModelGroup id -> option id -> count, whole
   * numbers of at least 1. Defaults are never stored. An id the datasheet no longer has is dropped at
   * load (the choice goes back to the default, or to unpicked).
   */
  wargear?: Record<string, Record<string, number>>;
  /** Legacy single counter; stored only when defined and not 1. */
  quantity?: number;
  /** Stored only when true. */
  isWarlord?: true;
}

export interface StoredArmy {
  /** The stable army id (task 6.19b). */
  id: string;
  armyName: string;
  faction: string;
  subFaction?: string;
  detachment: string;
  points: number;
  characters: StoredUnit[];
  battleline: StoredUnit[];
  dedicatedTransports: StoredUnit[];
  otherDatasheets: StoredUnit[];
  alliedUnits: StoredUnit[];
}

export interface StoredArmiesEnvelope {
  schemaVersion: number;
  armies: StoredArmy[];
}
