import { describe, it, expect, afterEach } from 'vitest';
import type { Army, ArmyEdition } from '../types/army';
import { fakeEleventhEdition } from './testEditions';
import {
  INITIAL_EDITION_VIEW,
  armiesOfEdition,
  chooseEdition,
  dismissImportNotice,
  editionToggleOptions,
  findArmyInEdition,
  headerPillLabel,
  hiddenArmiesMessages,
  showAddedArmy,
} from './editionView';

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

const army = (id: string, edition: ArmyEdition): Army => ({
  id,
  armyName: id,
  edition,
  faction: 'Orks',
  detachment: 'War Horde',
  points: 2000,
  characters: [],
  battleline: [],
  dedicatedTransports: [],
  otherDatasheets: [],
  alliedUnits: [],
});

const mixed = [army('a', '10th'), army('b', '11th'), army('c', '10th')];

describe('armiesOfEdition and findArmyInEdition', () => {
  it('gives only that edition’s armies, in stored order', () => {
    expect(armiesOfEdition(mixed, '10th').map((a) => a.id)).toEqual(['a', 'c']);
    expect(armiesOfEdition(mixed, '11th').map((a) => a.id)).toEqual(['b']);
    expect(armiesOfEdition([army('a', '10th')], '11th')).toEqual([]);
  });

  it('opens an army only in its own edition', () => {
    expect(findArmyInEdition(mixed, 'b', '11th')?.id).toBe('b');
    // The case of another tab's reload replacing the open army with one of the other edition.
    expect(findArmyInEdition(mixed, 'b', '10th')).toBeUndefined();
    expect(findArmyInEdition(mixed, 'gone', '10th')).toBeUndefined();
    expect(findArmyInEdition(mixed, null, '10th')).toBeUndefined();
  });
});

describe('the toggle and an added army', () => {
  it('starts on 10th with no notice', () => {
    expect(INITIAL_EDITION_VIEW).toEqual({ edition: '10th', importNotice: null });
  });

  it('changes nothing for an army of the shown edition', () => {
    for (const edition of ['10th', '11th'] as ArmyEdition[]) {
      const view = { edition, importNotice: null };
      expect(showAddedArmy(view, { edition })).toBe(view);
    }
  });

  it('follows an imported army of the other edition and says so', () => {
    expect(showAddedArmy(INITIAL_EDITION_VIEW, { edition: '11th' })).toEqual({
      edition: '11th',
      importNotice: 'The imported army is 11th Ed, so the list switched to 11th Ed.',
    });
    expect(showAddedArmy({ edition: '11th', importNotice: null }, { edition: '10th' })).toEqual({
      edition: '10th',
      importNotice: 'The imported army is 10th Ed, so the list switched to 10th Ed.',
    });
  });

  it('keeps the notice through a choice and a same-edition import, until dismissed', () => {
    const switched = showAddedArmy(INITIAL_EDITION_VIEW, { edition: '11th' });
    const back = chooseEdition(switched, '10th');
    expect(back).toEqual({ edition: '10th', importNotice: switched.importNotice });
    expect(showAddedArmy(back, { edition: '10th' })).toBe(back);
    expect(dismissImportNotice(back)).toEqual({ edition: '10th', importNotice: null });
  });
});

describe('headerPillLabel', () => {
  it('follows the toggle on Armies', () => {
    expect(headerPillLabel('openForge', '10th')).toBe('10th Ed');
    expect(headerPillLabel('openForge', '11th')).toBe('11th Ed');
  });

  it('is 10th on Reference whatever the toggle says, and nothing on Profile', () => {
    expect(headerPillLabel('reference', '11th')).toBe('10th Ed');
    expect(headerPillLabel('profile', '10th')).toBeNull();
    expect(headerPillLabel('profile', '11th')).toBeNull();
  });
});

describe('editionToggleOptions', () => {
  it('disables 11th, with a reason, while it is not selectable', () => {
    expect(editionToggleOptions('10th')).toEqual([
      { edition: '10th', label: '10th Ed', pressed: true, disabledReason: null },
      {
        edition: '11th',
        label: '11th Ed',
        pressed: false,
        disabledReason: "11th Ed isn't available yet.",
      },
    ]);
  });

  it('enables 11th once it is selectable', () => {
    restore = fakeEleventhEdition({ selectable: true });
    expect(editionToggleOptions('11th').map((o) => [o.label, o.pressed, o.disabledReason])).toEqual(
      [
        ['10th Ed', false, null],
        ['11th Ed', true, null],
      ]
    );
  });
});

describe('hiddenArmiesMessages', () => {
  it('says nothing for 10th armies only, or none', () => {
    expect(hiddenArmiesMessages([])).toEqual([]);
    expect(hiddenArmiesMessages([army('a', '10th')])).toEqual([]);
  });

  it('counts the armies of an edition that cannot be chosen', () => {
    expect(hiddenArmiesMessages(mixed)).toEqual([
      "1 army in 11th Ed is not shown, because 11th Ed isn't available yet. It stays saved, unchanged.",
    ]);
    expect(hiddenArmiesMessages([army('a', '11th'), army('b', '11th')])).toEqual([
      "2 armies in 11th Ed are not shown, because 11th Ed isn't available yet. They stay saved, unchanged.",
    ]);
  });

  it('says nothing once that edition is selectable', () => {
    restore = fakeEleventhEdition({ selectable: true });
    expect(hiddenArmiesMessages(mixed)).toEqual([]);
  });
});
