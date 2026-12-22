// Builds invented official pages for the tests, in the shape of the real page data. Every name,
// id and number here is made up.

export type Node = unknown;

export const el = (type: string, props: Record<string, Node>, key: string | null = null): Node => [
  '$',
  type,
  key,
  props,
];
export const div = (className: string, children: Node, key: string | null = null): Node =>
  el('div', { className, children }, key);
export const span = (children: Node, className = ''): Node => el('span', { className, children });

export const row = (id: string, value: unknown): string => `${id}:${JSON.stringify(value)}\n`;
const bytes = (text: string): string => new TextEncoder().encode(text).length.toString(16);
/** A text row: a byte length, and no newline after it. */
export const textRow = (id: string, text: string): string => `${id}:T${bytes(text)},${text}`;
export const chunk = (id: string, text: string): string => `${id}:o${bytes(text)},${text}`;

export const htmlOf = (...pushes: string[]): string =>
  `<html><body><script>(self.__next_f=self.__next_f||[]).push([0])</script>${pushes
    .map((push) => `<script>self.__next_f.push(${JSON.stringify([1, push])})</script>`)
    .join('')}</body></html>`;

export const costBlock = (
  heading: string,
  lines: [squad: Node, price: string][],
  key = 'block'
): Node =>
  div(
    'space-y-1',
    [
      div('bg-slate-200', heading),
      el('ul', {
        className: 'leaders',
        children: lines.map(([squad, price], i) =>
          el('li', { children: [span(squad), span(price)] }, `${key}-${i}`)
        ),
      }),
    ],
    key
  );

export const wargearBlock = (lines: [label: string, price: string, id: string][]): Node =>
  div('space-y-1', [
    div('flex bg-slate-200', [span('WARGEAR OPTIONS'), el('$L9', { src: '/cog.svg', alt: '' })]),
    div('', [
      el('ul', {
        className: 'leaders',
        children: lines.map(([label, price, id]) =>
          el('li', { children: [span(label), span(price)] }, id)
        ),
      }),
    ]),
  ]);

export const linkBlock = (title: 'LEADER' | 'SUPPORT', names: string): Node =>
  div('space-y-1', [div('flex', [span(title)]), span(names, 'font-bold')]);

export const unitCard = (id: string, name: string, ...blocks: Node[]): Node =>
  div('m-1 flex flex-col space-y-1', [div('bg-slate-500 px-1', name), ...blocks], id);

export const markedCard = (id: string, name: string, mark: string, ...blocks: Node[]): Node =>
  div(
    'm-1 flex flex-col space-y-1',
    [div('flex justify-between bg-red-500', [span(name), span(mark)]), ...blocks],
    id
  );

export interface PageSpec {
  /** Cards of the faction's own grid. */
  units?: Node[];
  /** Titled sections after it. */
  sections?: [title: string, cards: Node[]][];
  legends?: Node[];
  detachments?: Node[];
}

const grid = (cards: Node[]): Node => div('grid gap-1', cards);
const titled = (title: string, ...rest: Node[]): Node =>
  div('mb-5 flex', [el('h3', { children: title }), ...rest]);

export function mainOf(spec: PageSpec): Node {
  const sections = (spec.sections ?? []).map(([title, cards]) =>
    div('pb-2', [el('h3', { children: title }), grid(cards)], `section-${title}`)
  );
  return el('main', {
    className: 'flex',
    children: [
      titled('UNITS', div('pb-2', [grid(spec.units ?? [])], 'own'), ...sections),
      titled('DETACHMENTS', grid(spec.detachments ?? [])),
      el('$Sreact.suspense', { children: titled('LEGENDS', grid(spec.legends ?? [])) }),
    ],
  });
}

/**
 * A whole page: the outer stream, and a nested stream (with the same row ids) sent as byte
 * chunks that are cut mid-row.
 */
export function pageHtml(spec: PageSpec, nestedSpec: PageSpec = spec): string {
  const outer = row('1', 'S') + row('a', mainOf(spec)) + '9:R\n';
  const nested = `#${row('1', 'S')}${row('a', mainOf(nestedSpec))}`;
  const cut = Math.floor(nested.length / 2);
  return htmlOf(outer, chunk('9', nested.slice(0, cut)) + chunk('9', nested.slice(cut)) + '9:C\n');
}
