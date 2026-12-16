import { describe, expect, it } from 'vitest';
import {
  MAX_LISTED_LOSSES,
  describeFailedRosters,
  describeMigrationLosses,
} from './migrationNotice';
import type { ChoiceLoss, ChoiceLossKind } from './storedArmyHydration';

const loss = (
  kind: ChoiceLossKind,
  unitName: string | null,
  reason: string,
  armyName = 'Waaagh'
): ChoiceLoss => ({ armyId: 'a', armyName, unitName, kind, reason });

describe('describeMigrationLosses', () => {
  it('names the unit, its army and the reason, and says the old copy was kept', () => {
    const text = describeMigrationLosses(
      [loss('datasheet-missing', 'Boyz', 'its datasheet was not found')],
      []
    );
    expect(text).toBe(
      '1 saved choice did not carry over to the new format: Boyz in "Waaagh": its datasheet was not found. Your old copy was kept as a backup.'
    );
  });

  it('lists an army-detail loss by the army alone', () => {
    const text = describeMigrationLosses(
      [loss('army-details', null, 'army details changed (points)')],
      []
    );
    expect(text).toContain('Army "Waaagh": army details changed (points)');
  });

  it('lists the first few and counts the rest', () => {
    const losses = Array.from({ length: 7 }, (_, i) =>
      loss('options', `Unit ${i}`, 'no longer available: x')
    );
    const text = describeMigrationLosses(losses, []);
    expect(text).toContain('7 saved choices did not carry over');
    for (let i = 0; i < MAX_LISTED_LOSSES; i++) expect(text).toContain(`Unit ${i} in`);
    expect(text).not.toContain(`Unit ${MAX_LISTED_LOSSES} in`);
    expect(text).toContain(`and ${7 - MAX_LISTED_LOSSES} more`);
  });

  it('reports an unavailable roster as a check that could not run, and says a reload retries', () => {
    const text = describeMigrationLosses(
      [
        loss('roster-unavailable', 'A', 'the Orks data could not be loaded'),
        loss('roster-unavailable', 'B', 'the Orks data could not be loaded'),
      ],
      ['Orks', 'Necrons']
    );
    expect(text).toContain('The Orks and Necrons faction data could not be loaded');
    expect(text).toContain('2 units could not be checked');
    expect(text).toContain('reload the page to try again');
    expect(text).not.toContain('did not carry over');
    expect(text).not.toContain('saved choice');
  });

  it('gives both sentences when both kinds occur, counting only the real losses', () => {
    const text = describeMigrationLosses(
      [
        loss('model-counts', 'Boyz', 'its model counts changed (31 to 20 models)'),
        loss('roster-unavailable', 'Mek', 'the Necrons data could not be loaded'),
      ],
      ['Necrons']
    );
    expect(text).toContain('1 saved choice did not carry over');
    expect(text).toContain('1 unit could not be checked');
  });
});

describe('describeFailedRosters', () => {
  it('is null when every roster loaded', () => {
    expect(describeFailedRosters([])).toBeNull();
  });

  it('names the rosters, says the units are not counted, and that a reload retries', () => {
    const text = describeFailedRosters(['Orks']);
    expect(text).toContain('The Orks faction data could not be loaded');
    expect(text).toContain('not counted in points');
    expect(text).toContain('reload the page');
  });
});
