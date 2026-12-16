import type { ChoiceLoss } from './storedArmyHydration';

/** How many lost choices a notice lists by name before it says "and N more". */
export const MAX_LISTED_LOSSES = 3;

/** "Boyz in "Waaagh": its datasheet was not found", or the army alone for an army-detail loss. */
export const describeLoss = (loss: ChoiceLoss): string =>
  loss.unitName === null
    ? `Army "${loss.armyName}": ${loss.reason}`
    : `${loss.unitName} in "${loss.armyName}": ${loss.reason}`;

/** "Orks", "Orks and Necrons", "Orks, Necrons and Tyranids". */
const joinNames = (names: readonly string[]): string =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/**
 * The text of the notice after a lossy migration from the old `armies` format (design 3a), built
 * from the choices that did not carry over (`compareArmyChoices`). Pure.
 *
 * - Choices that could not be kept are listed by unit name and reason, the first
 *   `MAX_LISTED_LOSSES` of them, then "and N more".
 * - A `roster-unavailable` loss is not a lost choice but a check that could not run: its stubs
 *   keep the stored choices. They get their own sentence, saying the faction data could not be
 *   loaded and that a reload retries.
 * - It always says the old copy was kept.
 */
export const describeMigrationLosses = (
  losses: readonly ChoiceLoss[],
  failedRosters: readonly string[]
): string => {
  const unchecked: ChoiceLoss[] = losses.filter((loss) => loss.kind === 'roster-unavailable');
  const lost: ChoiceLoss[] = losses.filter((loss) => loss.kind !== 'roster-unavailable');
  const parts: string[] = [];
  if (lost.length > 0) {
    const listed: string = lost.slice(0, MAX_LISTED_LOSSES).map(describeLoss).join('; ');
    const more: number = lost.length - MAX_LISTED_LOSSES;
    parts.push(
      `${lost.length} saved ${lost.length === 1 ? 'choice' : 'choices'} did not carry over to the new format: ${listed}${more > 0 ? `; and ${more} more` : ''}.`
    );
  }
  if (unchecked.length > 0) {
    const rosters: string = joinNames(failedRosters);
    parts.push(
      `${rosters === '' ? 'Some' : `The ${rosters}`} faction data could not be loaded, so ${unchecked.length} ${unchecked.length === 1 ? 'unit' : 'units'} could not be checked. Their choices are kept; reload the page to try again.`
    );
  }
  parts.push('Your old copy was kept as a backup.');
  return parts.join(' ');
};

/** The notice for rosters that failed to load when reading the new format (a transient error). */
export const describeFailedRosters = (failedRosters: readonly string[]): string | null =>
  failedRosters.length === 0
    ? null
    : `The ${joinNames(failedRosters)} faction data could not be loaded, so those units show as unavailable and are not counted in points. Your choices for them are kept; reload the page to try again.`;
