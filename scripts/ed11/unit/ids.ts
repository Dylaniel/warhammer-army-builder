/** Gives out ids unique within one set, suffixing -2, -3 on a repeat. */
export function idMaker(): (base: string) => string {
  const taken = new Set<string>();
  return (base) => {
    const stem = base || 'unnamed';
    let id = stem;
    for (let n = 2; taken.has(id); n += 1) id = `${stem}-${n}`;
    taken.add(id);
    return id;
  };
}
