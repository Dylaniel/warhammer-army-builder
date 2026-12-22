import { describe, it, expect } from 'vitest';
import type { Unit } from '../types/army';
import { composeChapterRoster, getChapterOverlay } from './chapterRoster';
import { SUB_FACTIONS } from '../data/subFactions';
import { getFactionDataSlug } from './unitUtils';
import { HAS_REAL_DATA, loadRealFactionSync } from './testRealData';

const unit = (id: string, faction: string, extra: Partial<Unit> = {}): Unit => ({
  id,
  name: `Unit ${id}`,
  faction,
  role: 'TROOPS',
  basePoints: 100,
  stats: {
    movement: 6,
    toughness: 4,
    save: '3+',
    wounds: 2,
    leadership: '6+',
    objectiveControl: 2,
  },
  options: [],
  weapons: [],
  abilities: [],
  ...extra,
});

describe('composeChapterRoster', () => {
  it('stamps base units with the chapter name', () => {
    const base = [unit('a', 'Space Marines'), unit('b', 'Space Marines')];
    const result = composeChapterRoster(base, [], [], 'Iron Hands');
    expect(result.map((u) => u.faction)).toEqual(['Iron Hands', 'Iron Hands']);
  });

  it('stamps chapter units with the chapter name even when their JSON says otherwise', () => {
    const chapter = [unit('hero', 'Space Marines'), unit('other', 'Somewhere Else')];
    const result = composeChapterRoster([], chapter, [], 'Iron Hands');
    expect(result.map((u) => u.faction)).toEqual(['Iron Hands', 'Iron Hands']);
  });

  it('leaves out excluded base units but keeps the chapter unit with that id', () => {
    const base = [unit('a', 'Space Marines'), unit('b', 'Space Marines')];
    const chapter = [unit('b', 'Iron Hands', { basePoints: 999 })];
    const result = composeChapterRoster(base, chapter, ['a', 'b'], 'Iron Hands');
    expect(result.map((u) => u.id)).toEqual(['b']);
    expect(result[0].basePoints).toBe(999);
  });

  it('drops excluded base ids', () => {
    const base = [
      unit('a', 'Space Marines'),
      unit('b', 'Space Marines'),
      unit('c', 'Space Marines'),
    ];
    const result = composeChapterRoster(base, [], ['b'], 'Salamanders');
    expect(result.map((u) => u.id)).toEqual(['a', 'c']);
  });

  it('lets a chapter unit replace a base unit with the same id', () => {
    const base = [unit('a', 'Space Marines', { basePoints: 50 }), unit('b', 'Space Marines')];
    const chapter = [unit('a', 'Salamanders', { basePoints: 70 })];
    const result = composeChapterRoster(base, chapter, [], 'Salamanders');
    expect(result.filter((u) => u.id === 'a')).toHaveLength(1);
    expect(result.find((u) => u.id === 'a')?.basePoints).toBe(70);
    expect(result.every((u) => u.faction === 'Salamanders')).toBe(true);
  });

  it('returns unique ids even when the inputs repeat an id', () => {
    const base = [
      unit('a', 'Space Marines'),
      unit('a', 'Space Marines'),
      unit('b', 'Space Marines'),
    ];
    const chapter = [unit('c', 'X'), unit('c', 'X'), unit('b', 'X')];
    const result = composeChapterRoster(base, chapter, [], 'White Scars');
    const ids = result.map((u) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(['a', 'b', 'c']);
  });

  it('never mutates its inputs', () => {
    const base = [unit('a', 'Space Marines')];
    const chapter = [unit('z', 'Elsewhere')];
    composeChapterRoster(base, chapter, [], 'Raven Guard');
    expect(base[0].faction).toBe('Space Marines');
    expect(chapter[0].faction).toBe('Elsewhere');
  });

  it('returns an empty roster for empty inputs', () => {
    expect(composeChapterRoster([], [], [], 'Iron Hands')).toEqual([]);
  });

  it.runIf(HAS_REAL_DATA)(
    'composes the real Ultramarines roster: all units stamped, ids unique, base minus nothing',
    () => {
      const spaceMarines = loadRealFactionSync('space-marines');
      const ultramarines = loadRealFactionSync('ultramarines');
      const overlay = getChapterOverlay('Ultramarines');
      expect(overlay).toBeDefined();
      const result = composeChapterRoster(
        spaceMarines,
        ultramarines,
        overlay?.excludedBaseUnitIds ?? [],
        'Ultramarines'
      );
      expect(result.every((u) => u.faction === 'Ultramarines')).toBe(true);
      expect(new Set(result.map((u) => u.id)).size).toBe(result.length);
      expect(result.length).toBe(spaceMarines.length + ultramarines.length);
    }
  );
});

describe('chapter data', () => {
  it('every sub-faction has an overlay for Space Marines and its own faction file', () => {
    Object.values(SUB_FACTIONS)
      .flat()
      .forEach((chapter: string) => {
        const overlay = getChapterOverlay(chapter);
        expect(overlay?.baseFaction, chapter).toBe('Space Marines');
        expect(getFactionDataSlug(chapter).length, chapter).toBeGreaterThan(0);
      });
  });
});

describe('getChapterOverlay by edition', () => {
  const chapters: string[] = Object.values(SUB_FACTIONS).flat();

  it.each(chapters)('%s: none in 11th, and no argument means 10th', (chapter) => {
    expect(getChapterOverlay(chapter, '11th')).toBeUndefined();
    expect(getChapterOverlay(chapter)).toBeDefined();
    expect(getChapterOverlay(chapter)).toBe(getChapterOverlay(chapter, '10th'));
  });

  it.each(['__proto__', 'constructor', 'toString'])('%s is not an overlay', (name) => {
    expect(getChapterOverlay(name)).toBeUndefined();
    expect(getChapterOverlay(name, '11th')).toBeUndefined();
  });
});
