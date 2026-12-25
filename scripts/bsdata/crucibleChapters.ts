/**
 * The chapter files' own copies of the Space Marines [Crucible] characters (task 20.10). A chapter
 * with picks of its own gets the datasheet as its catalogue reads it, under the base unit's id,
 * so that it takes the base unit's place (`composeChapterRoster`). Pure; importable by tests.
 */

import type { Unit } from '../../src/types/army';
import type { XmlNode } from './common';

/** A [Crucible] datasheet of the base catalogue, and the unit built from it there. */
export interface BaseCrucibleUnit {
  datasheet: XmlNode;
  unit: Unit;
}

/**
 * The copies one chapter's file needs. `build` builds a datasheet in the chapter's catalogue;
 * `excludedUnitIds` are the base units the chapter can't take, `own` its file's other units. A
 * copy whose model groups and abilities equal the base unit's is not written: the chapter uses
 * the base one.
 */
export const chapterCopies = (
  base: BaseCrucibleUnit[],
  excludedUnitIds: string[],
  own: Unit[],
  build: (datasheet: XmlNode) => Unit | undefined
): Unit[] =>
  base.flatMap(({ datasheet, unit }) => {
    if (excludedUnitIds.includes(unit.id)) return [];
    const built = build(datasheet);
    const held = (of: Unit): string => JSON.stringify([of.modelGroups, of.abilities]);
    if (built === undefined || held(built) === held(unit)) return [];
    if (own.some((other) => other.id === unit.id)) {
      throw new Error('the chapter file of ' + built.faction + ' already has a unit ' + unit.id);
    }
    return [{ ...built, id: unit.id }];
  });
