// Finds where a faction's official update page names a unit, to quote beside a disagreement.

import { nameKey } from './notation';

/**
 * The lines naming `unit`, each with the two lines after it (an erratum's text follows its
 * heading) and the heading above it. A line naming a longer unit name that contains this one is that unit's.
 */
export function updateLines(page: string, unit: string, others: string[]): string[] {
  const lines = page
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const mine = ` ${nameKey(unit)} `;
  const longer = others.map((o) => ` ${nameKey(o)} `).filter((o) => o !== mine && o.includes(mine));
  const out: string[] = [];
  lines.forEach((line, index) => {
    let text = ` ${nameKey(line)} `;
    for (const other of longer) text = text.split(other).join(' | ');
    // The page's own title is not a ruling.
    if (!text.includes(mine) || /^(codex|warhammer)\b/i.test(line)) return;
    // A short line without punctuation just above is the heading of this one.
    const above = lines[index - 1];
    const headed = above !== undefined && above.length < 80 && !/[.:'"\u2019]$/.test(above);
    out.push(lines.slice(headed ? index - 1 : index, index + 3).join(' / '));
  });
  return out;
}
