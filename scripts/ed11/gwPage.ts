// Reader for one official faction page (the authority on units and points).
//
// The page's <main> holds three blocks: UNITS (one grid for the faction, plus a titled grid per
// sub-faction or ally section), DETACHMENTS and LEGENDS. A card is a div of class
// "m-1 flex flex-col" keyed by the official id. Anything inside a card that this reader does not
// know is kept verbatim on the unit and reported; it is never skipped.

import { readStreams, textOf, viewOf } from './flight';
import type { FlightStream, ViewElement, ViewNode } from './flight';
import type { Problem } from './types';

export interface GwCopyRange {
  from: number;
  /** null when the range is open ("2ND +"). */
  to: number | null;
}

export interface GwPrice {
  /** The current cost. null when the price could not be read. */
  points: number | null;
  /** The signed change printed beside it, if any. */
  change: number | null;
  /** The price exactly as printed. */
  price: string;
}

export interface GwCostLine extends GwPrice {
  key: string;
  /** The squad as printed. */
  squad: string;
}

export interface GwCostBlock {
  key: string | null;
  heading: string;
  /** Which copies of the unit the block prices. null when the heading could not be read. */
  copies: GwCopyRange | null;
  lines: GwCostLine[];
}

export interface GwWargearLine extends GwPrice {
  id: string;
  /** The line as printed, e.g. "per <item>". */
  label: string;
  item: string;
}

export interface GwUnit {
  id: string;
  name: string;
  /** Faction page slug. */
  page: string;
  /** Heading of the titled section the card sits in; '' for the faction's own grid. */
  section: string;
  area: 'units' | 'legends';
  legends: boolean;
  /** The arrow beside the name, or ''. */
  changeMark: string;
  headerColour: string;
  costBlocks: GwCostBlock[];
  wargear: GwWargearLine[];
  leader: string[];
  support: string[];
  notices: string[];
  /** Blocks the reader did not recognise, as their text. Each is also a problem. */
  unknownBlocks: string[];
}

export interface GwDetachment {
  id: string;
  name: string;
}

export interface GwPage {
  page: string;
  units: GwUnit[];
  detachments: GwDetachment[];
  problems: Problem[];
}

const CARD_CLASS = 'm-1 flex flex-col';
const ORDINAL = '(\\d+)(?:ST|ND|RD|TH)';
const PRICE = /^(?:[\u25b2\u25bc] \(([+-]\d+)\) )?(\d{1,3}(?:,\d{3})+|\d+) pts$/;
const NOTICE = /(UPDATED|REMOVED)$/;
const KNOWN_PROPS = ['style', 'src', 'alt', 'width', 'height'];

/** The copies a cost heading prices, or null for a heading this reader does not know. */
export function parseCopyRange(heading: string): GwCopyRange | null {
  if (heading === 'YOUR UNIT COSTS') return { from: 1, to: null };
  const single = new RegExp(`^YOUR ${ORDINAL} UNIT COSTS$`).exec(heading);
  if (single) return { from: Number(single[1]), to: Number(single[1]) };
  const open = new RegExp(`^YOUR ${ORDINAL} \\+ UNIT COSTS$`).exec(heading);
  if (open) return { from: Number(open[1]), to: null };
  const closed = new RegExp(`^YOUR ${ORDINAL} TO ${ORDINAL} UNITS COST$`).exec(heading);
  if (closed) return { from: Number(closed[1]), to: Number(closed[2]) };
  return null;
}

/** "N pts", or with a change: an arrow and signed number before the current cost. */
export function parsePrice(text: string): GwPrice {
  const match = PRICE.exec(text);
  if (!match) return { points: null, change: null, price: text };
  return {
    points: Number(match[2].replace(/,/g, '')),
    change: match[1] === undefined ? null : Number(match[1]),
    price: text,
  };
}

function elements(node: ViewElement): ViewElement[] {
  return node.children.filter((child): child is ViewElement => typeof child !== 'string');
}

function isCard(node: ViewElement): boolean {
  return node.type === 'div' && node.className.startsWith(CARD_CLASS);
}

function looseText(node: ViewElement): string {
  return node.children
    .filter((child): child is string => typeof child === 'string')
    .join('')
    .trim();
}

/** Every string in the tree that looks like a price. */
function countPrices(node: ViewNode): number {
  if (typeof node === 'string') return / pts$/.test(node) ? 1 : 0;
  return node.children.reduce<number>((total, child) => total + countPrices(child), 0);
}

type Report = (message: string) => void;

function readHeader(
  header: ViewElement,
  report: Report
): Pick<GwUnit, 'name' | 'changeMark' | 'headerColour'> | null {
  const colour = /\bbg-([a-z]+-\d+)\b/.exec(header.className);
  const headerColour = colour ? colour[1] : '';
  const parts = elements(header);
  if (header.className.includes('justify-between')) {
    if (parts.length !== 2) return null;
    const changeMark = textOf(parts[1]).trim();
    if (!/^[\u25b2\u25bc]*$/.test(changeMark)) report(`unknown mark beside a name: ${changeMark}`);
    return { name: textOf(parts[0]).trim(), changeMark, headerColour };
  }
  if (!header.className.startsWith('bg-') || parts.length !== 0) return null;
  return { name: textOf(header).trim(), changeMark: '', headerColour };
}

/** `ul > li > span, span` */
function readRows(
  list: ViewElement,
  report: Report
): { key: string; label: string; price: GwPrice }[] {
  if (looseText(list)) report(`unknown text in a price list: ${looseText(list)}`);
  const rows: { key: string; label: string; price: GwPrice }[] = [];
  for (const item of elements(list)) {
    const spans = elements(item);
    if (item.type !== 'li' || spans.length !== 2) {
      report(`unknown price line: ${textOf(item)}`);
      continue;
    }
    const label = textOf(spans[0]).trim();
    const price = parsePrice(textOf(spans[1]).trim());
    if (price.points === null) report(`unknown price format "${price.price}" for "${label}"`);
    if (item.key === null) report(`a price line has no id: ${label}`);
    rows.push({ key: item.key ?? '', label, price });
  }
  return rows;
}

/** One block of a card after the name. Returns false when the block is not one we know. */
function readBlock(block: ViewElement, unit: GwUnit, report: Report): boolean {
  const parts = elements(block);
  if (block.className.startsWith('m-0 ')) {
    const notice = textOf(block).trim();
    if (!NOTICE.test(notice)) return false;
    unit.notices.push(notice);
    return true;
  }
  if (!block.className.startsWith('space-y-1') || parts.length !== 2 || looseText(block))
    return false;
  const [head, body] = parts;
  const title = textOf(head).trim();
  if (title === 'LEADER' || title === 'SUPPORT') {
    if (body.type !== 'span') return false;
    const names = textOf(body)
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);
    (title === 'LEADER' ? unit.leader : unit.support).push(...names);
    return true;
  }
  if (title === 'WARGEAR OPTIONS') {
    const lists = elements(body);
    if (!lists.length || lists.some((list) => list.type !== 'ul')) return false;
    for (const list of lists) {
      for (const row of readRows(list, report)) {
        if (!row.label.startsWith('per ')) report(`unknown paid wargear wording: ${row.label}`);
        unit.wargear.push({
          id: row.key,
          label: row.label,
          item: row.label.replace(/^per /, ''),
          ...row.price,
        });
      }
    }
    return true;
  }
  if (body.type !== 'ul' || !/^YOUR .*COSTS?$/.test(title)) return false;
  const copies = parseCopyRange(title);
  if (!copies) report(`unknown cost heading: ${title}`);
  const lines = readRows(body, report).map((row) => ({
    key: row.key,
    squad: row.label,
    ...row.price,
  }));
  if (!lines.length) report(`a cost block has no lines: ${title}`);
  unit.costBlocks.push({ key: block.key, heading: title, copies, lines });
  return true;
}

function readCard(
  card: ViewElement,
  where: Pick<GwUnit, 'page' | 'section' | 'area'>,
  report: Report
): GwUnit | null {
  const [header, ...blocks] = elements(card);
  const head = header ? readHeader(header, report) : null;
  if (!head || !head.name || card.key === null) {
    report(`unreadable unit card ${card.key ?? '(no id)'}: ${textOf(card).slice(0, 80)}`);
    return null;
  }
  const unit: GwUnit = {
    id: card.key,
    ...where,
    legends: where.area === 'legends',
    ...head,
    costBlocks: [],
    wargear: [],
    leader: [],
    support: [],
    notices: [],
    unknownBlocks: [],
  };
  const own: Report = (message) => report(`${unit.name}: ${message}`);
  if (looseText(card)) own(`unknown text in the card: ${looseText(card)}`);
  for (const block of blocks) {
    if (!readBlock(block, unit, own)) {
      unit.unknownBlocks.push(textOf(block));
      own(`unrecognised block: ${textOf(block)}`);
    }
  }
  if (!unit.costBlocks.length) own('the card has no cost block');

  const unknownProps = new Set<string>();
  const visit = (node: ViewElement): void => {
    for (const name of node.props) if (!KNOWN_PROPS.includes(name)) unknownProps.add(name);
    elements(node).forEach(visit);
  };
  visit(card);
  if (unknownProps.size) own(`unknown element props: ${Array.from(unknownProps).join(', ')}`);
  return unit;
}

interface StreamResult {
  units: GwUnit[];
  detachments: GwDetachment[];
  messages: string[];
  cards: number;
}

function readStream(stream: FlightStream, page: string): StreamResult {
  const result: StreamResult = { units: [], detachments: [], messages: [], cards: 0 };
  const report: Report = (message) => result.messages.push(message);
  const titles = new Set<string>();

  /** The contents of one of the three titled blocks, or of a section or grid inside one. */
  const readArea = (node: ViewElement, area: string, section: string): void => {
    if (looseText(node)) report(`unknown text under ${area}: ${looseText(node)}`);
    for (const child of elements(node)) {
      if (isCard(child)) {
        result.cards += 1;
        if (area === 'DETACHMENTS') {
          const [header] = elements(child);
          const [name] = header ? elements(header) : [];
          if (child.key === null || !name)
            report(`unreadable detachment card: ${textOf(child).slice(0, 80)}`);
          else result.detachments.push({ id: child.key, name: textOf(name).trim() });
        } else {
          const where = { page, section, area: area === 'LEGENDS' ? 'legends' : 'units' } as const;
          const unit = readCard(child, where, report);
          if (unit) result.units.push(unit);
        }
      } else if (child.type === 'div' && /^(grid|pb-2)\b/.test(child.className)) {
        const [first, ...rest] = elements(child);
        if (first && first.type === 'h3') {
          readArea({ ...child, children: rest }, area, textOf(first).trim());
        } else readArea(child, area, section);
      } else
        report(`unrecognised element under ${area}: <${child.type}> ${textOf(child).slice(0, 80)}`);
    }
  };

  const walk = (node: ViewElement): void => {
    const [first, ...rest] = elements(node);
    if (node.className.startsWith('mb-5') && first && first.type === 'h3') {
      const area = textOf(first).trim();
      if (!['UNITS', 'DETACHMENTS', 'LEGENDS'].includes(area))
        report(`unknown page block: ${area}`);
      else {
        titles.add(area);
        const before = result.units.length;
        readArea({ ...node, children: rest }, area, '');
        if (area !== 'DETACHMENTS') {
          const read = result.units
            .slice(before)
            .reduce(
              (total, u) =>
                total + u.wargear.length + u.costBlocks.reduce((n, b) => n + b.lines.length, 0),
              0
            );
          const printed = countPrices(node);
          if (read !== printed) report(`${area}: ${printed} prices printed but ${read} read`);
        }
        return;
      }
    }
    if (isCard(node)) {
      result.cards += 1;
      report(`a card outside any known block: ${textOf(node).slice(0, 80)}`);
    } else if (node.type === 'h3') report(`unexpected heading: ${textOf(node)}`);
    elements(node).forEach(walk);
  };

  walk(viewOf(stream, 'main'));
  if (!titles.has('UNITS')) report('no UNITS block');

  // A second count from the raw rows, so a card the tree walk never reached is noticed.
  let raw = 0;
  for (const row of Array.from(stream.rows.values())) {
    raw += new TextDecoder().decode(row.bytes).split(`"className":"${CARD_CLASS}`).length - 1;
  }
  if (raw !== result.cards) report(`${raw} cards in the page data but ${result.cards} read`);
  return result;
}

/**
 * Reads both streams of one page and requires the same units from each; the page stream's
 * reading is returned and every difference is reported.
 */
export function parseGwPage(html: string, page: string): GwPage {
  const file = `gw-40k-rules/html/legends-shown/${page}.html`;
  const results = readStreams(html, file).map((stream) => readStream(stream, page));
  const [first, second] = results;
  const messages = new Set<string>();
  for (const result of results) for (const message of result.messages) messages.add(message);
  if (results.length !== 2) messages.add(`expected 2 data streams, found ${results.length}`);
  else {
    const listed = (units: GwUnit[]): Set<string> => new Set(units.map((u) => JSON.stringify(u)));
    const a = listed(first.units);
    const b = listed(second.units);
    for (const unit of [...first.units, ...second.units]) {
      const text = JSON.stringify(unit);
      if (!a.has(text) || !b.has(text))
        messages.add(`the two streams disagree on ${unit.name} (${unit.id})`);
    }
    if (first.units.length !== second.units.length) {
      messages.add(`the streams hold ${first.units.length} and ${second.units.length} units`);
    }
    if (JSON.stringify(first.detachments) !== JSON.stringify(second.detachments)) {
      messages.add('the two streams disagree on the detachments');
    }
  }
  // One unit may be listed in two sections (with its own prices), but not twice in one.
  const seen = new Set<string>();
  for (const unit of first.units) {
    const listing = `${unit.area}/${unit.section}/${unit.id}`;
    if (seen.has(listing))
      messages.add(`${unit.name}: the page lists id ${unit.id} twice in one section`);
    seen.add(listing);
  }
  return {
    page,
    units: first.units,
    detachments: first.detachments,
    problems: Array.from(messages, (message) => ({ source: 'gw' as const, where: file, message })),
  };
}
