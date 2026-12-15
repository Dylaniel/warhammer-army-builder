#!/usr/bin/env node
// Find BSData selection entries, entry groups and entry links by id, targetId or name.
// Usage: node bsdata-find.mjs --raw <raw-data dir> (--id <id> | --name <text>) [--max N]
// --id   matches an element's own `id` or its `targetId` (entryLinks point at their target).
// --name matches case-insensitively as a substring of the `name` attribute.
// Scans the .cat and .gst files with a small tag tokenizer (not an XML library) so that
// every element has its real line number. Read-only. Exit 0 always (0 hits is a result);
// 2 on usage error.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (n) => (args.indexOf(n) === -1 ? undefined : args[args.indexOf(n) + 1]);
const raw = opt('--raw'), id = opt('--id'), name = opt('--name');
const max = opt('--max') === undefined ? 20 : Number(opt('--max'));
if (!raw || !fs.existsSync(raw) || (id === undefined) === (name === undefined) || !(max >= 0)) {
  console.error('Usage: node bsdata-find.mjs --raw <raw-data dir> (--id <id> | --name <text>) [--max N]');
  process.exit(2);
}
const KINDS = new Set(['selectionEntry', 'selectionEntryGroup', 'entryLink']);
const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([A-Za-z_][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const dec = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const parseFile = (text) => {
  const root = { tag: '#root', attrs: {}, line: 0, children: [] };
  const stack = [root];
  let line = 1, last = 0;
  let m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(text))) {
    for (let i = text.indexOf('\n', last); i !== -1 && i < m.index; i = text.indexOf('\n', i + 1)) line += 1;
    last = m.index;
    if (m[2] === undefined) continue; // comment, declaration, CDATA
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const attrs = {};
    let a;
    ATTR.lastIndex = 0;
    while ((a = ATTR.exec(m[3]))) attrs[a[1]] = dec(a[2] ?? a[3] ?? '');
    const node = { tag: m[2], attrs, line, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!m[4]) stack.push(node);
  }
  return root;
};

const kids = (n, container) => n.children.filter((c) => c.tag === container).flatMap((c) => c.children);
const fmtConstraint = (c) =>
  `${c.attrs.type}${c.attrs.value !== undefined ? '=' + c.attrs.value : ''} ${c.attrs.field ?? ''}@${c.attrs.scope ?? ''}${c.attrs.includeChildSelections === 'true' ? '+children' : ''}`;
const fmtModifier = (m) => {
  const conds = m.children.filter((c) => c.tag === 'conditions' || c.tag === 'conditionGroups' || c.tag === 'repeats');
  const n = conds.reduce((s, c) => s + c.children.length, 0);
  return `${m.attrs.type} ${m.attrs.field ?? ''}${m.attrs.value !== undefined ? ' ' + m.attrs.value : ''}${n ? ` [${n} cond/repeat]` : ''}`;
};
const bounds = (n) => {
  const cs = kids(n, 'constraints').filter((c) => c.attrs.field === 'selections' && c.attrs.scope === 'parent');
  const lo = cs.find((c) => c.attrs.type === 'min'), hi = cs.find((c) => c.attrs.type === 'max');
  return lo || hi ? ` [${lo?.attrs.value ?? '-'}..${hi?.attrs.value ?? '-'}]` : '';
};

const files = fs.readdirSync(raw).filter((f) => /\.(cat|gst)$/.test(f)).sort();
let total = 0, shown = 0, danglingRefs = 0;
const needle = name?.toLowerCase();
const visit = (n, file, out) => {
  if (KINDS.has(n.tag)) {
    const a = n.attrs;
    const hitById = id !== undefined && (a.id === id || a.targetId === id);
    const hitByName = needle !== undefined && (a.name ?? '').toLowerCase().includes(needle);
    if (hitById || hitByName) out.push(n);
  }
  if (id !== undefined && n.attrs.defaultSelectionEntryId === id) danglingRefs += 1;
  for (const c of n.children) visit(c, file, out);
};
for (const f of files) {
  const tree = parseFile(fs.readFileSync(path.join(raw, f), 'utf8').replace(/^\uFEFF/, ''));
  const hits = [];
  visit(tree, f, hits);
  for (const n of hits) {
    total += 1;
    if (shown >= max) continue;
    shown += 1;
    const a = n.attrs;
    console.log(`${f}:${n.line}  ${n.tag}  "${a.name ?? ''}"  id=${a.id ?? '-'}${a.targetId ? '  targetId=' + a.targetId : ''}${a.type ? '  type=' + a.type : ''}`);
    const cons = kids(n, 'constraints').map(fmtConstraint);
    if (cons.length) console.log(`    constraints: ${cons.join('; ')}`);
    if (a.defaultSelectionEntryId !== undefined) console.log(`    defaultSelectionEntryId=${a.defaultSelectionEntryId}`);
    if (a.defaultAmount !== undefined) console.log(`    defaultAmount=${a.defaultAmount}`);
    const mods = kids(n, 'modifiers').map(fmtModifier);
    if (mods.length) console.log(`    modifiers (${mods.length}): ${mods.slice(0, 6).join('; ')}${mods.length > 6 ? '; ...' : ''}`);
    const ch = ['selectionEntries', 'selectionEntryGroups', 'entryLinks'].flatMap((c) =>
      kids(n, c).map((k) => `${k.tag === 'entryLink' ? 'link' : k.tag === 'selectionEntryGroup' ? 'group' : k.attrs.type ?? 'entry'}:${k.attrs.name ?? '?'}${bounds(k)}${k.attrs.targetId ? '->' + k.attrs.targetId : ''}`)
    );
    if (ch.length) console.log(`    children (${ch.length}): ${ch.slice(0, 30).join(' | ')}${ch.length > 30 ? ` | ...+${ch.length - 30}` : ''}`);
  }
}
console.log(`${total} hit(s)${total > shown ? `, showing first ${shown}` : ''} in ${files.length} files`);
if (id !== undefined && danglingRefs > 0) console.log(`note: ${danglingRefs} element(s) name this id as defaultSelectionEntryId`);
