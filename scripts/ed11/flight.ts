// Reader for the React Server Component ("Flight") data inside an official page.
//
// The page pushes its data as strings (`self.__next_f.push([1,"..."])`). Joined, they are one
// stream of rows `<hex id>:<body>`. A body ends at a newline, except text (`T`) and binary rows,
// which are `<tag><hex byte length>,<bytes>` with nothing after them. One row id of that stream
// is a byte stream (`<id>:o<length>,<bytes>` chunks) whose chunks, joined, are a SECOND, nested
// stream with its own row ids. A chunk ends anywhere, mid-row or mid-card, so the chunks are
// joined before the nested stream is split into rows.

import { isObject } from './json';

export interface FlightRow {
  id: string;
  /** '' for a JSON row, otherwise the row's tag letter. */
  tag: string;
  bytes: Uint8Array;
}

export interface FlightStream {
  /** 'page' for the outer stream, 'nested' for a byte stream inside it. */
  name: 'page' | 'nested';
  file: string;
  /** The JSON, text and error rows by id. */
  rows: Map<string, FlightRow>;
}

/** A rendered element or a piece of text. Null, booleans and "$undefined" are dropped. */
export type ViewNode = string | ViewElement;

export interface ViewElement {
  type: string;
  key: string | null;
  className: string;
  /** Names of the element's other props. */
  props: string[];
  children: ViewNode[];
}

/** Tags whose body is a byte length rather than a line. */
const LENGTH_TAGS = 'TAOobUSsLlGgMmV';
/** Tags of the chunks of a byte stream. */
const CHUNK_TAGS = 'ob';
/** The one-byte marker Next.js puts before a nested stream. */
const NESTED_MARKERS = [0x23 /* # */, 0x7e /* ~ */];
const MAX_DEPTH = 200;

const decoder = new TextDecoder('utf-8', { fatal: false });
const encoder = new TextEncoder();

export function rowText(row: FlightRow): string {
  return decoder.decode(row.bytes);
}

/** The strings of every data push, joined in page order. */
export function extractPushes(html: string, file: string): string {
  if (!/<\/html>\s*$/i.test(html))
    throw new Error(`${file}: the page is truncated (no closing </html>)`);
  const marker = 'self.__next_f.push(';
  const parts: string[] = [];
  let from = html.indexOf(marker);
  while (from >= 0) {
    const start = from + marker.length;
    const end = html.indexOf(')</script>', start);
    if (end < 0) throw new Error(`${file}: a data push is not closed`);
    let push: unknown;
    try {
      push = JSON.parse(html.slice(start, end));
    } catch {
      throw new Error(`${file}: a data push is not valid JSON`);
    }
    if (!Array.isArray(push)) throw new Error(`${file}: a data push is not a list`);
    if (push[0] === 1 && typeof push[1] === 'string') parts.push(push[1]);
    else if (push[0] !== 0)
      throw new Error(`${file}: unknown kind of data push ${String(push[0])}`);
    from = html.indexOf(marker, end);
  }
  if (!parts.length) throw new Error(`${file}: no page data found`);
  return parts.join('');
}

export function splitRows(bytes: Uint8Array, file: string): FlightRow[] {
  const rows: FlightRow[] = [];
  let at = 0;
  while (at < bytes.length) {
    const colon = bytes.indexOf(0x3a, at);
    const id = colon < 0 ? '' : decoder.decode(bytes.subarray(at, colon));
    if (colon < 0 || !/^[0-9a-f]*$/.test(id))
      throw new Error(`${file}: unreadable row at byte ${at}`);
    const first = String.fromCharCode(bytes[colon + 1] ?? 0);
    if (LENGTH_TAGS.includes(first)) {
      const comma = bytes.indexOf(0x2c, colon + 2);
      const hex = comma < 0 ? '' : decoder.decode(bytes.subarray(colon + 2, comma));
      const end = comma + 1 + parseInt(hex, 16);
      if (!/^[0-9a-f]+$/.test(hex) || end > bytes.length) {
        throw new Error(`${file}: row ${id} has a bad or truncated length`);
      }
      rows.push({ id, tag: first, bytes: bytes.subarray(comma + 1, end) });
      at = end;
    } else {
      const newline = bytes.indexOf(0x0a, colon + 1);
      const end = newline < 0 ? bytes.length : newline;
      const tag = /[A-Z#rx]/.test(first) ? first : '';
      rows.push({ id, tag, bytes: bytes.subarray(colon + 1, end) });
      at = end + 1;
    }
  }
  return rows;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The page's own stream followed by each byte stream nested in it. */
export function readStreams(html: string, file: string): FlightStream[] {
  const chunks = new Map<string, Uint8Array[]>();
  const toStream = (name: FlightStream['name'], rows: FlightRow[]): FlightStream => {
    const byId = new Map<string, FlightRow>();
    for (const row of rows) {
      // An error row (Next.js sends one for a redirect in an unused slot) only matters if the
      // part being read refers to it, which the resolver refuses.
      if (row.tag === '' || row.tag === 'T' || row.tag === 'E') byId.set(row.id, row);
    }
    return { name, file, rows: byId };
  };

  const outer = splitRows(encoder.encode(extractPushes(html, file)), file);
  for (const row of outer) {
    if (!CHUNK_TAGS.includes(row.tag) || row.tag === '') continue;
    const list = chunks.get(row.id) ?? [];
    list.push(row.bytes);
    chunks.set(row.id, list);
  }
  const nested = Array.from(chunks.values()).map((list) => {
    let bytes = concat(list);
    if (NESTED_MARKERS.includes(bytes[0])) bytes = bytes.subarray(1);
    return toStream('nested', splitRows(bytes, `${file} (nested stream)`));
  });
  return [toStream('page', outer), ...nested];
}

/** Follows row references (`$1a`, `$L1a`, `$1a:props:children:0`) until a plain value. */
function createResolver(stream: FlightStream): (value: unknown) => unknown {
  const parsed = new Map<string, unknown>();
  const rowValue = (id: string, row: FlightRow): unknown => {
    if (!parsed.has(id)) {
      if (row.tag === 'T') parsed.set(id, rowText(row).replace(/^\$/, '$$$$'));
      else {
        try {
          parsed.set(id, JSON.parse(rowText(row)) as unknown);
        } catch {
          throw new Error(`${stream.file}: row ${id} is not valid JSON`);
        }
      }
    }
    return parsed.get(id);
  };

  const resolve = (value: unknown, hops = 0): unknown => {
    if (typeof value !== 'string') return value;
    const match = /^\$[L@]?([0-9a-f]+)((?::[^:]*)*)$/.exec(value);
    if (!match) return value;
    const row = stream.rows.get(match[1]);
    if (!row) return value;
    if (hops > MAX_DEPTH) throw new Error(`${stream.file}: row references loop at ${value}`);
    if (row.tag === 'E')
      throw new Error(`${stream.file}: the page refers to error row ${match[1]}`);
    let target = rowValue(match[1], row);
    for (const step of match[2].split(':').slice(1)) {
      target = resolve(target, hops + 1);
      if (Array.isArray(target) && target[0] === '$' && !/^\d+$/.test(step)) {
        target = { type: target[1], key: target[2], props: target[3] }[
          step as 'type' | 'key' | 'props'
        ];
      } else if (Array.isArray(target)) target = target[Number(step)];
      else if (isObject(target)) target = target[step];
      else throw new Error(`${stream.file}: row reference ${value} leads nowhere`);
    }
    return resolve(target, hops + 1);
  };
  return resolve;
}

/** The element of the given type that a row of the stream holds, as a tree of ViewNodes. */
export function viewOf(stream: FlightStream, type: string): ViewElement {
  const resolve = createResolver(stream);
  const prefix = `["$",${JSON.stringify(type)},`;
  const ids = Array.from(stream.rows.keys()).filter((id) => {
    const row = stream.rows.get(id);
    return (
      row !== undefined &&
      row.tag === '' &&
      rowText({ ...row, bytes: row.bytes.subarray(0, prefix.length) }) === prefix
    );
  });
  if (ids.length !== 1) {
    throw new Error(
      `${stream.file} (${stream.name} stream): expected one <${type}> row, found ${ids.length}`
    );
  }

  const build = (input: unknown, depth: number): ViewNode[] => {
    if (depth > MAX_DEPTH) throw new Error(`${stream.file}: the page is nested too deeply`);
    const value = resolve(input);
    if (
      value === null ||
      value === undefined ||
      typeof value === 'boolean' ||
      value === '$undefined'
    )
      return [];
    if (typeof value === 'number') return [String(value)];
    if (typeof value === 'string') return [value.startsWith('$$') ? value.slice(1) : value];
    if (!Array.isArray(value)) {
      if (isObject(value)) return [JSON.stringify(value)];
      return [];
    }
    if (value[0] !== '$' || typeof value[1] !== 'string') {
      const out: ViewNode[] = [];
      for (const item of value) out.push(...build(item, depth + 1));
      return out;
    }
    const props = resolve(value[3]);
    // Anything else, a reference to a row that is not there included, would drop what it holds.
    if (!isObject(props))
      throw new Error(`${stream.file}: the props of a <${value[1]}> are not an object`);
    const className = resolve(props.className);
    return [
      {
        type: value[1],
        key: typeof value[2] === 'string' ? value[2] : null,
        className: typeof className === 'string' && className !== '$undefined' ? className : '',
        props: Object.keys(props).filter((name) => name !== 'className' && name !== 'children'),
        children: build(props.children, depth + 1),
      },
    ];
  };

  const [root] = build(`$${ids[0]}`, 0);
  if (typeof root === 'string') throw new Error(`${stream.file}: <${type}> is not an element`);
  return root;
}

/** All the text under a node, joined. */
export function textOf(node: ViewNode): string {
  return typeof node === 'string' ? node : node.children.map(textOf).join('');
}
