import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import type { Army } from '../types/army';
import { FACTION_DETACHMENTS } from '../data/detachments';
import { SUB_FACTIONS } from '../data/subFactions';
import {
  getDetachmentOptions,
  getParentFaction,
  getRosterName,
  getSubFactions,
  isSubFactionOf,
  migrateLegacyArmy,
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
    '%s: a legacy faction value resolves to Space Marines plus sub-faction',
    (chapter) => {
      expect(resolveFactionSelection(chapter)).toEqual({
        faction: 'Space Marines',
        subFaction: chapter,
      });
      expect(getRosterName('Space Marines', chapter)).toBe(chapter);
    }
  );

  it.each(NEW_CHAPTERS)('%s: a saved legacy army is migrated', (chapter) => {
    const legacy = { faction: chapter } as unknown as Army;
    const migrated = migrateLegacyArmy(legacy);
    expect(migrated.faction).toBe('Space Marines');
    expect(migrated.subFaction).toBe(chapter);
  });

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
