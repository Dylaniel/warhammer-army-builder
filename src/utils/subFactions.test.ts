import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { FACTION_DETACHMENTS } from '../data/detachments';
import { SUB_FACTIONS } from '../data/subFactions';
import {
  getDetachmentOptions,
  getParentFaction,
  getRosterName,
  changeSubFaction,
  formatFactionLabel,
  getSubFactions,
  isSubFactionOf,
  resolveFactionSelection,
  unitMatchesArmy,
} from './subFactions';
import { SUPPORTED_FACTIONS, getFactionDataSlug } from './unitUtils';
import { HAS_REAL_DATA, REAL_DATA_DIR } from './testRealData';

const NEW_CHAPTERS = [
  'Ultramarines',
  'Imperial Fists',
  'Iron Hands',
  'Raven Guard',
  'Salamanders',
  'White Scars',
];

const FACTIONS_DIR = REAL_DATA_DIR;

describe('Space Marines sub-factions', () => {
  it('lists the eleven chapters', () => {
    expect([...getSubFactions('Space Marines')].sort()).toEqual(
      [
        'Black Templars',
        'Blood Angels',
        'Dark Angels',
        'Deathwatch',
        'Space Wolves',
        ...NEW_CHAPTERS,
      ].sort()
    );
  });

  it.each(NEW_CHAPTERS)(
    '%s is a sub-faction of Space Marines and not a top-level faction',
    (chapter) => {
      expect(isSubFactionOf('Space Marines', chapter)).toBe(true);
      expect(getParentFaction(chapter)).toBe('Space Marines');
      expect(SUPPORTED_FACTIONS).not.toContain(chapter);
    }
  );

  it.each(NEW_CHAPTERS)(
    '%s: the chapter given as the faction resolves to Space Marines plus sub-faction',
    (chapter) => {
      expect(resolveFactionSelection(chapter)).toEqual({
        faction: 'Space Marines',
        subFaction: chapter,
      });
      expect(getRosterName('Space Marines', chapter)).toBe(chapter);
    }
  );

  it.each(NEW_CHAPTERS)(
    '%s: unitMatchesArmy keeps its units and drops base-stamped ones',
    (chapter) => {
      expect(unitMatchesArmy(chapter, 'Space Marines', chapter)).toBe(true);
      expect(unitMatchesArmy('Space Marines', 'Space Marines', chapter)).toBe(false);
      expect(unitMatchesArmy('Blood Angels', 'Space Marines', chapter)).toBe(false);
    }
  );

  it('a chapter is not a sub-faction of another faction', () => {
    expect(isSubFactionOf('Chaos Space Marines', 'Ultramarines')).toBe(false);
    expect(getRosterName('Orks', 'Ultramarines')).toBe('Orks');
  });

  it('offers the Space Marines detachments plus the chapter own ones', () => {
    const generic = FACTION_DETACHMENTS['Space Marines'];
    const ultra = getDetachmentOptions('Space Marines', 'Ultramarines');
    expect(ultra).toEqual([...generic, 'Blade of Ultramar', 'Reclamation Force']);
    expect(getDetachmentOptions('Space Marines', 'Imperial Fists')).toContain("Emperor's Shield");
    expect(getDetachmentOptions('Space Marines', 'White Scars')).not.toContain('Blade of Ultramar');
  });

  it.runIf(HAS_REAL_DATA)(
    'every sub-faction has a faction data file named by getFactionDataSlug',
    () => {
      Object.values(SUB_FACTIONS)
        .flat()
        .forEach((chapter: string) => {
          const file = path.join(FACTIONS_DIR, `${getFactionDataSlug(chapter)}.json`);
          expect(fs.existsSync(file), file).toBe(true);
        });
    }
  );
});

describe("Emperor's Children", () => {
  it('is a standalone supported faction, not a sub-faction', () => {
    expect(SUPPORTED_FACTIONS).toContain("Emperor's Children");
    expect(getParentFaction("Emperor's Children")).toBeUndefined();
    expect(resolveFactionSelection("Emperor's Children")).toEqual({
      faction: "Emperor's Children",
    });
    expect(getSubFactions("Emperor's Children")).toEqual([]);
  });

  it('has its own detachments', () => {
    expect(getDetachmentOptions("Emperor's Children").length).toBeGreaterThan(0);
    expect(getDetachmentOptions("Emperor's Children")).toContain('Mercurial Host');
  });

  it('maps its name to the file the parser writes', () => {
    expect(getFactionDataSlug("Emperor's Children")).toBe('emperor-s-children');
  });

  it.runIf(HAS_REAL_DATA)("has an Emperor's Children data file", () => {
    expect(fs.existsSync(path.join(FACTIONS_DIR, 'emperor-s-children.json'))).toBe(true);
  });

  it.runIf(HAS_REAL_DATA)('every supported faction has a data file', () => {
    SUPPORTED_FACTIONS.forEach((faction: string) => {
      const file = path.join(FACTIONS_DIR, `${getFactionDataSlug(faction)}.json`);
      expect(fs.existsSync(file), file).toBe(true);
    });
  });
});

describe('Ynnari', () => {
  it('is not offered (BSData marks its catalogue obsolete)', () => {
    expect(SUPPORTED_FACTIONS).not.toContain('Ynnari');
    expect(fs.existsSync(path.join(FACTIONS_DIR, 'ynnari.json'))).toBe(false);
  });
});

describe('the edition argument', () => {
  const chapters: string[] = Object.values(SUB_FACTIONS).flat();
  const value = { faction: 'Space Marines', detachment: 'Gladius Task Force' };

  it.each(chapters)('11th finds nothing of 10th for %s', (chapter) => {
    expect(getSubFactions('Space Marines', '11th')).toEqual([]);
    expect(isSubFactionOf('Space Marines', chapter, '11th')).toBe(false);
    expect(getParentFaction(chapter, '11th')).toBeUndefined();
    expect(resolveFactionSelection(chapter, undefined, '11th')).toEqual({ faction: chapter });
    expect(getDetachmentOptions('Space Marines', chapter, '11th')).toEqual([]);
    expect(getRosterName('Space Marines', chapter, '11th')).toBe('Space Marines');
    expect(unitMatchesArmy('Space Marines', 'Space Marines', chapter, '11th')).toBe(true);
    expect(unitMatchesArmy(chapter, 'Space Marines', chapter, '11th')).toBe(false);
    expect(formatFactionLabel({ faction: 'Space Marines', subFaction: chapter }, '11th')).toBe(
      'Space Marines'
    );
  });

  it('11th offers no detachment for any faction, so changing sub-faction clears it', () => {
    Object.keys(FACTION_DETACHMENTS).forEach((faction) => {
      expect(getDetachmentOptions(faction, undefined, '11th'), faction).toEqual([]);
    });
    expect(changeSubFaction(value, '', '11th').detachment).toBe('');
  });

  it.each(chapters)('leaving it out is the same as 10th for %s', (chapter) => {
    const army = { faction: 'Space Marines', subFaction: chapter };
    expect(getSubFactions('Space Marines')).toBe(getSubFactions('Space Marines', '10th'));
    expect(isSubFactionOf('Space Marines', chapter)).toBe(
      isSubFactionOf('Space Marines', chapter, '10th')
    );
    expect(getParentFaction(chapter)).toBe(getParentFaction(chapter, '10th'));
    expect(resolveFactionSelection(chapter)).toEqual(
      resolveFactionSelection(chapter, undefined, '10th')
    );
    expect(getDetachmentOptions('Space Marines', chapter)).toEqual(
      getDetachmentOptions('Space Marines', chapter, '10th')
    );
    expect(getRosterName('Space Marines', chapter)).toBe(
      getRosterName('Space Marines', chapter, '10th')
    );
    expect(unitMatchesArmy(chapter, 'Space Marines', chapter)).toBe(
      unitMatchesArmy(chapter, 'Space Marines', chapter, '10th')
    );
    expect(changeSubFaction(value, chapter)).toEqual(changeSubFaction(value, chapter, '10th'));
    expect(formatFactionLabel(army)).toBe(formatFactionLabel(army, '10th'));
  });
});
