/**
 * Which edition the screens show (task 11.03). The Armies tab has a `10th Ed` / `11th Ed`
 * toggle and the Reference tab has its own (11.11); both choices live in `OpenForgeApp` and are
 * never stored. Pure: no I/O, no React.
 */
import type { Army, ArmyEdition } from '../types/army';
import { DEFAULT_NEW_ARMY_EDITION, EDITIONS, getEdition } from '../editions/registry';

export type AppTab = 'reference' | 'openForge' | 'profile';

export interface EditionViewState {
  /** The toggle's choice: the armies listed, and the edition a new army gets. */
  edition: ArmyEdition;
  /** The Reference tab's own choice: which guide it shows. */
  referenceEdition: ArmyEdition;
  /** Says an import moved the toggle; stays until dismissed. */
  importNotice: string | null;
}

export const INITIAL_EDITION_VIEW: EditionViewState = {
  edition: DEFAULT_NEW_ARMY_EDITION,
  referenceEdition: DEFAULT_NEW_ARMY_EDITION,
  importNotice: null,
};

export const chooseEdition = (view: EditionViewState, edition: ArmyEdition): EditionViewState => ({
  ...view,
  edition,
});

export const chooseReferenceEdition = (
  view: EditionViewState,
  referenceEdition: ArmyEdition
): EditionViewState => ({ ...view, referenceEdition });

/**
 * The view after an army was added from the New Army card. An army of the shown edition changes
 * nothing. Only an imported file can be of the other one: the toggle follows it, with a notice.
 */
export const showAddedArmy = (
  view: EditionViewState,
  army: Pick<Army, 'edition'>
): EditionViewState => {
  if (army.edition === view.edition) return view;
  const label = getEdition(army.edition).pillLabel;
  return {
    ...view,
    edition: army.edition,
    importNotice: `The imported army is ${label}, so the list switched to ${label}.`,
  };
};

export const dismissImportNotice = (view: EditionViewState): EditionViewState => ({
  ...view,
  importNotice: null,
});

/** The armies the list shows, in stored order. */
export const armiesOfEdition = (armies: readonly Army[], edition: ArmyEdition): Army[] =>
  armies.filter((army) => army.edition === edition);

/** The army an open screen or modal is for: none if it is not of the shown edition. */
export const findArmyInEdition = (
  armies: readonly Army[],
  id: string | null,
  edition: ArmyEdition
): Army | undefined => armies.find((army) => army.id === id && army.edition === edition);

/**
 * The header pill: the toggle's edition on Armies, the Reference tab's own there; none on
 * Profile, which covers both.
 */
export const headerPillLabel = (
  tab: AppTab,
  view: Pick<EditionViewState, 'edition' | 'referenceEdition'>
): string | null => {
  if (tab === 'profile') return null;
  return getEdition(tab === 'reference' ? view.referenceEdition : view.edition).pillLabel;
};

export interface EditionToggleOption {
  edition: ArmyEdition;
  label: string;
  pressed: boolean;
  /** Why the button is disabled, shown as text; null when it can be chosen. */
  disabledReason: string | null;
}

export const editionToggleOptions = (chosen: ArmyEdition): EditionToggleOption[] =>
  EDITIONS.map(({ id, pillLabel, selectable }) => ({
    edition: id,
    label: pillLabel,
    pressed: id === chosen,
    disabledReason: selectable ? null : `${pillLabel} isn't available yet.`,
  }));

/**
 * One line per edition that can't be chosen but has saved armies (today only by hand-edited
 * storage or data from a newer build), so they don't vanish without a trace.
 */
export const hiddenArmiesMessages = (armies: readonly Army[]): string[] =>
  EDITIONS.filter((definition) => !definition.selectable).flatMap(({ id, pillLabel }) => {
    const count = armiesOfEdition(armies, id).length;
    if (count === 0) return [];
    const subject = count === 1 ? '1 army' : `${count} armies`;
    const [verb, pronoun] = count === 1 ? ['is', 'It stays'] : ['are', 'They stay'];
    return [
      `${subject} in ${pillLabel} ${verb} not shown, because ${pillLabel} isn't available yet. ${pronoun} saved, unchanged.`,
    ];
  });
