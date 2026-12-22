// One entry per official unit id, gathered from every page that lists it. Chapter pages repeat
// the Space Marines units in a shared section, and a page may list a unit in two sections; each
// listing is kept, and repeats that should agree are checked.

import { SPACE_MARINES, isChapter } from './factions';
import type { GwPage, GwUnit } from './gwPage';
import { compareBy } from './text';
import type { Problem } from './types';

export const SHARED_SECTION = 'SPACE MARINES';

export interface OfficialUnit {
  id: string;
  name: string;
  /** The faction the unit is matched under: Space Marines if that page lists it. */
  faction: string;
  legends: boolean;
  /** Every card for the id, the home faction's own first. */
  listings: GwUnit[];
}

export interface OfficialData {
  units: OfficialUnit[];
  problems: Problem[];
  /** Units a single page prices differently in two sections. */
  sectionPrices: { id: string; name: string; page: string; sections: string[] }[];
}

/** What a unit costs, without the page's render keys. */
export function priceKey(unit: GwUnit): string {
  return JSON.stringify([
    unit.costBlocks.map((b) => [b.heading, b.lines.map((l) => [l.squad, l.points])]),
    unit.wargear.map((w) => [w.item, w.points]),
  ]);
}

const where = (page: string): string => `gw-40k-rules/html/legends-shown/${page}.html`;

export function collectOfficial(pages: GwPage[]): OfficialData {
  const data: OfficialData = { units: [], problems: [], sectionPrices: [] };
  const report = (page: string, message: string): void => {
    data.problems.push({ source: 'gw', where: where(page), message });
  };
  const byId = new Map<string, GwUnit[]>();
  for (const page of pages) {
    for (const unit of page.units) {
      const list = byId.get(unit.id);
      if (list) list.push(unit);
      else byId.set(unit.id, [unit]);
    }
  }

  const rank = (u: GwUnit): string =>
    `${u.page === SPACE_MARINES ? 0 : 1}${u.section === '' ? 0 : 1}${u.page}/${u.section}`;
  for (const [id, cards] of Array.from(byId)) {
    const listings = [...cards].sort(compareBy<GwUnit>(rank));
    const home = listings[0];
    for (const other of listings.slice(1)) {
      if (other.name !== home.name) {
        report(other.page, `id ${id} is "${other.name}" here and "${home.name}" on ${home.page}`);
      }
      if (other.page !== home.page && priceKey(other) !== priceKey(home)) {
        report(other.page, `${home.name} (${id}) is priced differently here and on ${home.page}`);
      }
    }
    const samePage = listings.filter((u) => u.page === home.page);
    if (new Set(samePage.map(priceKey)).size > 1) {
      data.sectionPrices.push({
        id,
        name: home.name,
        page: home.page,
        sections: samePage.map((u) => u.section),
      });
    }
    data.units.push({
      id,
      name: home.name,
      faction: home.page,
      legends: listings.every((u) => u.legends),
      listings,
    });
  }

  // The shared section of a chapter page must repeat the Space Marines page.
  for (const page of pages) {
    if (!isChapter(page.page)) continue;
    for (const unit of page.units) {
      if (unit.section !== SHARED_SECTION) continue;
      if (!byId.get(unit.id)?.some((u) => u.page === SPACE_MARINES)) {
        report(
          page.page,
          `${unit.name} (${unit.id}) is in the shared section but not on the Space Marines page`
        );
      }
    }
  }
  data.units.sort(
    compareBy<OfficialUnit>(
      (u) => u.faction,
      (u) => u.name,
      (u) => u.id
    )
  );
  data.sectionPrices.sort(
    compareBy(
      (u) => u.page,
      (u) => u.name,
      (u) => u.id
    )
  );
  return data;
}
