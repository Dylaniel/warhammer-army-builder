/** The Reference tab's content: one typed guide per edition (`src/data/editions/<edition>/`). */
import type { ArmyEdition, GamePhase } from './army';

export interface ReferenceEntry {
  /** Unique within its guide. */
  id: string;
  heading: string;
  body: string;
  bullets?: string[];
  /** Where the official rules say it; every 11th entry has one. */
  citation?: string;
}

export interface StratagemEntry extends ReferenceEntry {
  cpCost: number;
  /** When it can be used, as shown to the player. */
  timing: string;
  /** The phases it can be used in, for filtering by phase. */
  phases: GamePhase[] | 'Any';
}

export type AbilityGroup = 'Weapon' | 'Unit/Model';

export interface AbilityEntry extends ReferenceEntry {
  group: AbilityGroup;
}

interface SectionBase {
  id: string;
  title: string;
  /** A closing note under the entries. */
  footnote?: string;
}

export type ReferenceSection = SectionBase &
  (
    | { kind: 'text'; entries: ReferenceEntry[] }
    | { kind: 'stratagems'; entries: StratagemEntry[] }
    | { kind: 'abilities'; entries: AbilityEntry[] }
  );

export interface ReferenceGuide {
  edition: ArmyEdition;
  sections: ReferenceSection[];
}
