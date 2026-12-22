import type { ArmyEdition } from '../types/army';
import { ELEVENTH_EDITION } from './eleventh';
import { TENTH_EDITION } from './tenth';
import type { EditionDefinition } from './types';

/** What a missing edition means: data written before editions existed is 10th. Never changes. */
export const DEFAULT_LEGACY_EDITION: ArmyEdition = '10th';

/** The edition a new army gets. */
export const DEFAULT_NEW_ARMY_EDITION: ArmyEdition = '10th';

const BY_ID: Readonly<Record<ArmyEdition, EditionDefinition>> = {
  '10th': TENTH_EDITION,
  '11th': ELEVENTH_EDITION,
};

/** Every edition, in the order a chooser lists them. */
export const EDITIONS: readonly EditionDefinition[] = [TENTH_EDITION, ELEVENTH_EDITION];

export const getEdition = (edition: ArmyEdition): EditionDefinition => BY_ID[edition];

/** True only for the exact edition strings. */
export const isArmyEdition = (value: unknown): value is ArmyEdition =>
  value === '10th' || value === '11th';
