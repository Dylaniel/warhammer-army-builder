// The 30 factions with an official page and what each source calls them.
//
// Five Space Marine chapters have their own official page but no home of their own in every
// source: 40kdc keeps their units in `adeptus-astartes` (told apart by faction keyword),
// Wahapedia keeps all chapters under Space Marines (told apart by keyword) and game-datacards
// has a file per chapter for the chapter's own datasheets only. Neither game-datacards nor
// Wahapedia has Chaos Titan Legions.

export interface Faction {
  /** The official page's file name. */
  slug: string;
  name: string;
  /** 40kdc `data/core/` folder holding the units. */
  kdc: string;
  /** game-datacards file, without `.json`. */
  gdc: string | null;
  wahapedia: string | null;
  /** Set for the five chapters: the faction keyword the sources mark their units with. */
  chapterKeyword: string | null;
}

export const SPACE_MARINES = 'space-marines';

const faction = (
  slug: string,
  name: string,
  wahapedia: string | null,
  gdc: string | null = slug.replace(/-/g, ''),
  kdc: string = slug
): Faction => ({ slug, name, kdc, gdc, wahapedia, chapterKeyword: null });

const chapter = (slug: string, name: string, gdc: string): Faction => ({
  slug,
  name,
  kdc: 'adeptus-astartes',
  gdc,
  wahapedia: 'SM',
  chapterKeyword: name,
});

export const FACTIONS: Faction[] = [
  faction('adepta-sororitas', 'Adepta Sororitas', 'AS'),
  faction('adeptus-custodes', 'Adeptus Custodes', 'AC'),
  faction('adeptus-mechanicus', 'Adeptus Mechanicus', 'AdM'),
  faction('aeldari', 'Aeldari', 'AE'),
  faction('astra-militarum', 'Astra Militarum', 'AM'),
  chapter('black-templars', 'Black Templars', 'blacktemplar'),
  chapter('blood-angels', 'Blood Angels', 'bloodangels'),
  faction('chaos-daemons', 'Chaos Daemons', 'CD'),
  faction('chaos-knights', 'Chaos Knights', 'QT'),
  faction('chaos-space-marines', 'Chaos Space Marines', 'CSM', 'chaos_spacemarines'),
  faction('chaos-titan-legions', 'Chaos Titan Legions', null, null, 'titanicus-traitoris'),
  chapter('dark-angels', 'Dark Angels', 'darkangels'),
  faction('death-guard', 'Death Guard', 'DG'),
  chapter('deathwatch', 'Deathwatch', 'deathwatch'),
  faction('drukhari', 'Drukhari', 'DRU'),
  faction('emperors-children', 'Emperor’s Children', 'EC', 'emperors_children'),
  faction('genestealer-cults', 'Genestealer Cults', 'GC', 'gsc'),
  faction('grey-knights', 'Grey Knights', 'GK'),
  faction('imperial-agents', 'Imperial Agents', 'AoI', 'agents', 'agents-of-the-imperium'),
  faction('imperial-knights', 'Imperial Knights', 'QI'),
  faction('leagues-of-votann', 'Leagues of Votann', 'LoV', 'votann'),
  faction('necrons', 'Necrons', 'NEC'),
  faction('orks', 'Orks', 'ORK'),
  faction(SPACE_MARINES, 'Space Marines', 'SM', 'space_marines', 'adeptus-astartes'),
  chapter('space-wolves', 'Space Wolves', 'spacewolves'),
  faction('tau-empire', 'T’au Empire', 'TAU', 'tau'),
  faction('thousand-sons', 'Thousand Sons', 'TS'),
  faction('titan-legions', 'Titan Legions', 'TL', 'titan', 'adeptus-titanicus'),
  faction('tyranids', 'Tyranids', 'TYR'),
  faction('world-eaters', 'World Eaters', 'WE'),
];

/** Every official faction's slug: what a plain run builds. */
export const FACTION_SLUGS: string[] = FACTIONS.map((f) => f.slug);

const chapterOfKeywords = (keywords: string[]): Faction | undefined =>
  FACTIONS.find((f) => f.chapterKeyword !== null && keywords.includes(f.chapterKeyword));

/** The chapters a list of faction keywords names. */
export function chaptersOf(keywords: string[]): string[] {
  return FACTIONS.filter((f) => f.chapterKeyword && keywords.includes(f.chapterKeyword)).map(
    (f) => f.slug
  );
}

/** The official faction of a 40kdc unit, or '' when its folder maps to none. */
export function kdcFaction(folder: string, factionKeywords: string[]): string {
  if (folder === 'adeptus-astartes')
    return chapterOfKeywords(factionKeywords)?.slug ?? SPACE_MARINES;
  return FACTIONS.find((f) => f.kdc === folder)?.slug ?? '';
}

export function gdcFaction(file: string): string {
  return FACTIONS.find((f) => f.gdc === file)?.slug ?? '';
}

export function wahapediaFaction(factionId: string, factionKeywords: string[]): string {
  if (factionId === 'SM') return chapterOfKeywords(factionKeywords)?.slug ?? SPACE_MARINES;
  return FACTIONS.find((f) => f.wahapedia === factionId)?.slug ?? '';
}

export function isChapter(slug: string): boolean {
  return FACTIONS.some((f) => f.slug === slug && f.chapterKeyword !== null);
}
