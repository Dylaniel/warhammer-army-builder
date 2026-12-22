import fs from 'node:fs';
import path from 'node:path';
import type { ArmyEdition, Unit } from '../types/army';
import { createRosterLoader, type RosterLoader } from './rosterLoader';

export const REAL_DATA_DIR: string = path.resolve(process.cwd(), 'src', 'data', 'factions-v3');
export const REAL_OVERLAYS_FILE: string = path.resolve(
  process.cwd(),
  'src',
  'data',
  'chapterOverlays.json'
);

export const HAS_REAL_DATA: boolean =
  fs.existsSync(path.join(REAL_DATA_DIR, 'space-marines.json')) &&
  fs.existsSync(REAL_OVERLAYS_FILE);

/** Reads one faction JSON from local `src/data/factions-v3/`, or returns `[]` when unlinked. */
export const loadRealFactionSync = (slug: string): Unit[] => {
  if (!HAS_REAL_DATA) return [];
  const filePath = path.join(REAL_DATA_DIR, `${slug}.json`);
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as Unit[];
};

/** Roster loader backed by local `src/data/factions-v3/` files (for real-data tests only). */
export const createRealDataLoader = (): RosterLoader =>
  createRosterLoader(async (slug: string, edition: ArmyEdition): Promise<unknown> => {
    if (edition !== '10th') throw new Error(`No real ${edition} edition data.`);
    const filePath = path.join(REAL_DATA_DIR, `${slug}.json`);
    return { default: JSON.parse(fs.readFileSync(filePath, 'utf8')) as Unit[] };
  });

/** Finds a unit by id inside a real faction array, throwing if missing. */
export const findRealUnit = (units: Unit[], id: string): Unit => {
  const found = units.find((u: Unit) => u.id === id);
  if (found === undefined) throw new Error(`no unit ${id}`);
  return found;
};
