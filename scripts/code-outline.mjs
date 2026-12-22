#!/usr/bin/env node
// The map of a source file first, one piece on request, so nobody has to print a whole 60 KB file
// to find one function (task 14.10). Read-only; works from any shell.
//
//   node scripts/code-outline.mjs <file>...                  outline each file
//   node scripts/code-outline.mjs <file>... --symbol <name>  print that declaration in full
//
// Syntax only (`ts.createSourceFile`, no type-checking), .ts .tsx .mts .mjs .js.
//
// What the outline lists:
//   - every top-level declaration (one line each, overloads separately), incl. re-exports;
//   - under it: class members, functions declared directly in a top-level function's body (a
//     component's handlers), and a namespace's contents;
//   - in test files (*.test.*, *.spec.*), describe/it/test calls, nested, also under the
//     declaration that holds them. A name the file declares itself is not taken for one.
// Imports and executable top-level statements are counted on a "not listed" line, and syntax
// errors on their own line, so nothing is left out silently. Functions nested two or more
// levels deep are not in the outline, but `--symbol` still finds them.
//
// Exit codes: 0 done; 1 no declaration has that name; 2 bad arguments or unreadable file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const HELP = `Usage:
  node scripts/code-outline.mjs <file>...                   outline of each file
  node scripts/code-outline.mjs <file>... --symbol <name>   print one declaration in full
  node scripts/code-outline.mjs --help

Outline: one line per declaration, "<first>-<last line> [export] <kind> <name><signature>".
Indented lines are class members, functions declared directly in a function, or nested
describe/it blocks in test files. A "not listed" line counts imports and executable statements.
Functions nested two or more levels deep are not in the outline, but --symbol still finds them.

--symbol takes a function, class, member, nested function, type or test title; "Parent.child"
narrows it. Every match is printed, with line numbers and the comment directly above it.

Files: .ts .tsx .mts .mjs .js. In Git Bash, quote paths that contain backslashes.
Exit codes: 0 ok, 1 name not found, 2 bad arguments or unreadable file. Writes nothing.`;

const SCRIPT_KINDS = {
  '.ts': ts.ScriptKind.TS,
  '.tsx': ts.ScriptKind.TSX,
  '.mts': ts.ScriptKind.TS,
  '.mjs': ts.ScriptKind.JS,
  '.js': ts.ScriptKind.JS,
};
const MAX_SIGNATURE = 100;
const MAX_TITLE = 100;
const MAX_RANGES = 6;
const MAX_NAMES = 30;
const TEST_FILE = /\.(test|spec)\.[a-z]+$/i;
const TEST_CALLS = new Set(['describe', 'suite', 'it', 'test']);
// Calls whose first argument is still "a function" to a reader.
const WRAPPERS = new Set(['memo', 'forwardRef', 'useCallback']);

const printer = ts.createPrinter({ removeComments: true });

const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const shorten = (text, max) => (text.length > max ? `${text.slice(0, max - 3)}...` : text);
const print = (node, sf) => oneLine(printer.printNode(ts.EmitHint.Unspecified, node, sf));
const hasModifier = (node, kind) => !!node.modifiers?.some((m) => m.kind === kind);
const lineOf = (sf, pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;

/** Strips parentheses, `as` / `satisfies` and memo-like calls; returns the function or null. */
function functionIn(node) {
  if (!node) return null;
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return node;
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return functionIn(node.expression);
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    const name = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
    if (ts.isIdentifier(name) && WRAPPERS.has(name.text)) return functionIn(node.arguments[0]);
  }
  return null;
}

/** Strips parentheses and `as` / `satisfies`; returns the class expression or null. */
function classIn(node) {
  if (!node) return null;
  if (ts.isClassExpression(node)) return node;
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return classIn(node.expression);
  }
  return null;
}

const memberEntries = (cls, sf) => cls.members.map((m) => memberEntry(m, sf)).filter(Boolean);

function signatureOf(fn, sf) {
  const types = fn.typeParameters
    ? `<${fn.typeParameters.map((t) => print(t, sf)).join(', ')}>`
    : '';
  const params = fn.parameters.map((p) => print(p, sf)).join(', ');
  const returns = fn.type ? `: ${print(fn.type, sf)}` : '';
  const flags = `${hasModifier(fn, ts.SyntaxKind.AsyncKeyword) ? 'async ' : ''}${fn.asteriskToken ? '*' : ''}`;
  return `${flags}${types}(${params})${returns}`;
}

function entry(sf, node, kind, name, extra = {}) {
  return {
    kind,
    name,
    start: lineOf(sf, node.getStart(sf)),
    end: lineOf(sf, node.end),
    exported: hasModifier(node, ts.SyntaxKind.ExportKeyword),
    signature: '',
    aliases: [],
    children: [],
    node,
    ...extra,
  };
}

/** Functions declared directly in a function's body. */
function innerFunctions(fn, sf) {
  if (!fn?.body || !ts.isBlock(fn.body)) return [];
  const found = [];
  for (const statement of fn.body.statements) {
    if (ts.isFunctionDeclaration(statement)) {
      found.push(functionEntry(statement, sf, false));
    } else if (ts.isVariableStatement(statement)) {
      found.push(...variableEntries(statement, sf, false).filter((e) => e.signature));
    }
  }
  return found;
}

function functionEntry(node, sf, nest = true) {
  const isDefault = hasModifier(node, ts.SyntaxKind.DefaultKeyword);
  return entry(sf, node, 'function', node.name?.text ?? 'default', {
    signature: signatureOf(node, sf),
    aliases: isDefault ? ['default'] : [],
    isDefault,
    children: nest ? innerFunctions(node, sf) : [],
  });
}

function bindingNames(name) {
  if (ts.isIdentifier(name)) return [name.text];
  return name.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : bindingNames(e.name)));
}

function variableEntries(statement, sf, nest = true) {
  const list = statement.declarationList;
  const flags = list.flags & ts.NodeFlags.BlockScoped;
  const kind = flags === ts.NodeFlags.Const ? 'const' : flags === ts.NodeFlags.Let ? 'let' : 'var';
  const single = list.declarations.length === 1;
  return list.declarations.map((declaration) => {
    const fn = functionIn(declaration.initializer);
    const cls = classIn(declaration.initializer);
    const node = single ? statement : declaration;
    const type = fn && declaration.type ? `: ${print(declaration.type, sf)} = ` : '';
    const isIdentifier = ts.isIdentifier(declaration.name);
    return entry(sf, node, kind, print(declaration.name, sf), {
      exported: hasModifier(statement, ts.SyntaxKind.ExportKeyword),
      signature: fn ? `${type}${signatureOf(fn, sf)}` : '',
      aliases: isIdentifier ? [] : bindingNames(declaration.name),
      children: !nest ? [] : cls ? memberEntries(cls, sf) : innerFunctions(fn, sf),
      isClass: !!cls,
      // The class's own name is only in scope inside it, so it is not an alias (exports).
      innerName: cls?.name?.text,
    });
  });
}

function memberEntry(member, sf) {
  let kind;
  let fn = null;
  if (ts.isMethodDeclaration(member)) [kind, fn] = ['method', member];
  else if (ts.isConstructorDeclaration(member)) [kind, fn] = ['constructor', member];
  else if (ts.isGetAccessorDeclaration(member)) [kind, fn] = ['get', member];
  else if (ts.isSetAccessorDeclaration(member)) [kind, fn] = ['set', member];
  else if (ts.isPropertyDeclaration(member)) [kind, fn] = ['property', functionIn(member.initializer)];
  else if (ts.isClassStaticBlockDeclaration(member)) kind = 'static block';
  else return null; // a stray `;` or an index signature
  const name = member.name ? print(member.name, sf) : kind === 'constructor' ? kind : '';
  const isStatic = hasModifier(member, ts.SyntaxKind.StaticKeyword);
  return entry(sf, member, isStatic ? `static ${kind}` : kind, name, {
    signature: fn ? signatureOf(fn, sf) : '',
  });
}

/** The entries for one top-level statement, or null if it is not a declaration. */
function declarationEntries(node, sf) {
  if (ts.isFunctionDeclaration(node)) return [functionEntry(node, sf)];
  if (ts.isVariableStatement(node)) return variableEntries(node, sf);
  const named = (kind, extra) => {
    const isDefault = hasModifier(node, ts.SyntaxKind.DefaultKeyword);
    return [
      entry(sf, node, kind, node.name ? print(node.name, sf) : 'default', {
        aliases: isDefault ? ['default'] : [],
        isDefault,
        ...extra,
      }),
    ];
  };
  if (ts.isClassDeclaration(node)) {
    return named('class', { children: memberEntries(node, sf) });
  }
  if (ts.isInterfaceDeclaration(node)) return named('interface');
  if (ts.isTypeAliasDeclaration(node)) return named('type');
  if (ts.isEnumDeclaration(node)) return named('enum');
  if (ts.isModuleDeclaration(node)) {
    let body = node.body;
    while (body && ts.isModuleDeclaration(body)) body = body.body;
    const inner = body && ts.isModuleBlock(body) ? body.statements : [];
    return named('namespace', {
      children: [...inner].flatMap((s) => declarationEntries(s, sf) ?? []),
    });
  }
  if (ts.isExportAssignment(node)) {
    const fn = functionIn(node.expression);
    const local = ts.isIdentifier(node.expression) ? node.expression.text : null;
    const cls = classIn(node.expression);
    return [
      entry(sf, node, node.isExportEquals ? 'export =' : 'export default', local ?? '', {
        aliases: ['default'],
        signature: fn ? signatureOf(fn, sf) : '',
        children: cls ? memberEntries(cls, sf) : innerFunctions(fn, sf),
        innerName: cls?.name?.text,
      }),
    ];
  }
  if (ts.isExportDeclaration(node)) {
    const clause = node.exportClause;
    const from = node.moduleSpecifier ? ` from ${print(node.moduleSpecifier, sf)}` : '';
    let what = '*';
    let aliases = [];
    if (clause && ts.isNamespaceExport(clause)) {
      what = `* as ${clause.name.text}`;
      aliases = [clause.name.text];
    } else if (clause) {
      what = `{ ${clause.elements.map((e) => print(e, sf)).join(', ')} }`;
      aliases = clause.elements.map((e) => e.name.text);
    }
    return [
      entry(sf, node, from ? 're-export' : 'export', shorten(`${what}${from}`, MAX_SIGNATURE), {
        aliases,
      }),
    ];
  }
  return null;
}

/** `require(...)`, `import(...)` and members of either: an import, not a declaration. */
function isImported(node) {
  if (!node) return false;
  if (ts.isAwaitExpression(node) || ts.isPropertyAccessExpression(node)) {
    return isImported(node.expression);
  }
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  return (
    callee.kind === ts.SyntaxKind.ImportKeyword ||
    (ts.isIdentifier(callee) && callee.text === 'require')
  );
}

/** For each test-call name the file declares itself, the scopes that declare it. */
function localTestNames(sf) {
  const found = new Map();
  const declare = (name, scope) => {
    for (const n of bindingNames(name)) {
      if (!TEST_CALLS.has(n)) continue;
      if (!found.has(n)) found.set(n, new Set());
      found.get(n).add(ts.isCaseOrDefaultClause(scope) ? scope.parent : scope);
    }
  };
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && !isImported(node.initializer)) {
      const list = node.parent;
      if (ts.isCatchClause(list)) declare(node.name, list);
      else {
        let scope = ts.isVariableStatement(list.parent) ? list.parent.parent : list.parent;
        if (!(list.flags & ts.NodeFlags.BlockScoped)) {
          // `var` belongs to the whole function or file.
          while (!ts.isSourceFile(scope) && !ts.isFunctionLike(scope)) scope = scope.parent;
        }
        declare(node.name, scope);
      }
    } else if (ts.isParameter(node)) {
      declare(node.name, node.parent);
    } else if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) {
      declare(node.name, node.parent);
    } else if ((ts.isFunctionExpression(node) || ts.isClassExpression(node)) && node.name) {
      declare(node.name, node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

function isShadowed(node, scopes) {
  for (let at = node; at; at = at.parent) if (scopes.has(at)) return true;
  return false;
}

/** 'describe', 'it'... for `describe(`, `it.skip(`, `test.each(table)(`; otherwise null. */
function testCallName(node, locals) {
  if (!ts.isCallExpression(node)) return null;
  // `it.each(table)` is itself a call: only the outer call, which has the title, counts.
  const callee = node.expression;
  if (ts.isPropertyAccessExpression(callee) && ['each', 'for'].includes(callee.name.text)) {
    return null;
  }
  const parts = [];
  let part = callee;
  for (;;) {
    if (ts.isPropertyAccessExpression(part)) {
      parts.unshift(part.name.text);
      part = part.expression;
    } else if (ts.isCallExpression(part)) part = part.expression;
    else if (ts.isTaggedTemplateExpression(part)) part = part.tag;
    else break;
  }
  if (!ts.isIdentifier(part) || !TEST_CALLS.has(part.text)) return null;
  if (!node.arguments.length) return null;
  const scopes = locals.get(part.text);
  if (scopes && isShadowed(node, scopes)) return null;
  return [part.text, ...parts].join('.');
}

function testEntries(root, sf, locals) {
  const found = [];
  const visit = (node) => {
    const name = testCallName(node, locals);
    if (!name) {
      ts.forEachChild(node, visit);
      return;
    }
    const [first, ...rest] = node.arguments;
    const title = ts.isStringLiteralLike(first) ? oneLine(first.text) : print(first, sf);
    found.push(
      entry(sf, node, name, title, { isTest: true, children: rest.flatMap((a) => testEntries(a, sf, locals)) })
    );
  };
  visit(root);
  return found;
}

/** Files a test under the innermost listed declaration that holds it. */
function placeTest(children, test) {
  const host = children.find(
    (c) => !c.isTest && c.node.pos <= test.node.pos && test.node.end <= c.node.end
  );
  if (host) placeTest(host.children, test);
  else {
    children.push(test);
    children.sort((a, b) => a.start - b.start);
  }
}

/** Parses `source`; `fileName` decides the language and whether it is a test file. */
export function outline(source, fileName) {
  const text = source.replace(/^\uFEFF/, '');
  const kind = SCRIPT_KINDS[path.extname(fileName).toLowerCase()];
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind);
  const starts = sf.getLineStarts();
  const lines = starts.map((from, i) =>
    text.slice(from, starts[i + 1]).replace(/[\r\n\u2028\u2029]+$/, '')
  );
  if (lines[lines.length - 1] === '') lines.pop();

  const entries = [];
  const imports = [];
  const others = [];
  const locallyExported = new Set();
  const isTest = TEST_FILE.test(fileName);
  const locals = localTestNames(sf);
  for (const statement of sf.statements) {
    const range = [lineOf(sf, statement.getStart(sf)), lineOf(sf, statement.end)];
    if (ts.isImportDeclaration(statement) || ts.isImportEqualsDeclaration(statement)) {
      imports.push(range);
      continue;
    }
    const declared = declarationEntries(statement, sf);
    if (declared) {
      if (isTest) {
        for (const e of declared) {
          for (const t of testEntries(e.node, sf, locals)) placeTest(e.children, t);
        }
      }
      entries.push(...declared);
    } else {
      const tests = isTest ? testEntries(statement, sf, locals) : [];
      entries.push(...tests);
      const isTestCall =
        ts.isExpressionStatement(statement) && tests[0]?.node === statement.expression;
      if (!isTestCall) others.push(range);
    }
    // `export { a, b as c }` and `export default a` export a declaration made elsewhere.
    if (ts.isExportAssignment(statement) && ts.isIdentifier(statement.expression)) {
      locallyExported.add(statement.expression.text);
    }
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause) {
      for (const e of statement.exportClause.elements ?? []) {
        locallyExported.add((e.propertyName ?? e.name).text);
      }
    }
  }
  for (const e of entries) {
    if (e.isTest || e.kind.startsWith('export') || e.kind === 're-export') continue;
    if ([e.name, ...e.aliases].some((n) => locallyExported.has(n))) e.exported = true;
  }

  // `parseDiagnostics` is not in the public types; it holds the syntax errors of this parse.
  const errors = (sf.parseDiagnostics ?? []).map((d) => ({
    line: lineOf(sf, d.start ?? 0),
    message: ts.flattenDiagnosticMessageText(d.messageText, ' '),
  }));
  return { sf, lines, entries, imports, others, errors };
}

function rangeList(ranges) {
  const merged = [];
  for (const [a, b] of ranges) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  const shown = merged.slice(0, MAX_RANGES).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`));
  const more = merged.length - shown.length;
  return `${shown.join(', ')}${more ? `, +${more} more` : ''}`;
}

const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

function errorLine(errors) {
  const [first] = errors;
  return `SYNTAX ERRORS: ${errors.length} (line ${first.line}: ${first.message}) - this may be wrong or incomplete`;
}

function describeEntry(e) {
  if (e.isTest) return `${e.kind} "${shorten(e.name, MAX_TITLE)}"`;
  const exported = e.exported ? `export ${e.isDefault ? 'default ' : ''}` : '';
  const signature = shorten(e.signature, MAX_SIGNATURE);
  const gap = signature && !/^[(<:]/.test(signature) ? ' ' : '';
  const label = [e.kind, e.name].filter(Boolean).join(' ');
  return `${exported}${label}${gap}${signature}`;
}

export function formatOutline(filePath, result) {
  const { lines, entries, imports, others, errors } = result;
  const out = [`${filePath} (${lines.length} lines)`];
  const add = (list, depth) => {
    for (const e of list) {
      const range = e.start === e.end ? `${e.start}` : `${e.start}-${e.end}`;
      out.push(`${'  '.repeat(depth)}${range} ${describeEntry(e)}`);
      add(e.children, depth + 1);
    }
  };
  add(entries, 1);
  const skipped = [];
  if (imports.length) skipped.push(`${count(imports.length, 'import')} (lines ${rangeList(imports)})`);
  if (others.length) {
    skipped.push(`${count(others.length, 'other top-level statement')} (lines ${rangeList(others)})`);
  }
  if (skipped.length) out.push(`  not listed: ${skipped.join('; ')}`);
  if (errors.length) out.push(`  ${errorLine(errors)}`);
  return out.join('\n');
}

/** Every named thing at any depth, with its dotted path: what `--symbol` searches. */
export function symbols(result) {
  const { sf, entries } = result;
  const found = [];
  const seen = new Set();
  const add = (e, parents) => {
    // A top-level or listed entry and the deep walk can both reach one declaration.
    const node = ts.isVariableStatement(e.node) ? e.node.declarationList.declarations[0] : e.node;
    if (seen.has(node)) return;
    seen.add(node);
    const names = [e.name, e.innerName, ...e.aliases].filter(Boolean);
    found.push({ ...e, names, qualified: names.map((n) => [...parents, n].join('.')) });
  };
  const addTree = (list, parents) => {
    for (const e of list) {
      add(e, parents);
      addTree(e.children, e.name ? [...parents, e.name] : parents);
    }
  };
  addTree(entries, []);

  const walk = (node, parents) => {
    let list = null;
    if (ts.isFunctionDeclaration(node)) list = [functionEntry(node, sf, false)];
    else if (ts.isVariableStatement(node)) list = variableEntries(node, sf, false);
    else if (ts.isClassElement(node)) list = [memberEntry(node, sf)].filter(Boolean);
    else if (
      ts.isClassDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isEnumDeclaration(node)
    ) {
      list = declarationEntries(node, sf);
    } else if (ts.isPropertyAssignment(node) && functionIn(node.initializer)) {
      list = [entry(sf, node, 'property', print(node.name, sf))];
    }
    // Plain local variables are not symbols; top-level ones are already in the tree.
    for (const e of list ?? []) {
      const isLocalValue = ts.isVariableStatement(node) && !e.signature && !e.isClass;
      if (!isLocalValue) add(e, parents);
    }
    // In `const a = 1, b = 2` each declarator names only its own contents, not its siblings'.
    const shared = ts.isVariableStatement(node) && node.declarationList.declarations.length > 1;
    const name =
      (shared ? null : list?.[0]?.name) ??
      (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) ? node.name.text : null);
    const last = parents[parents.length - 1];
    const next = name && name !== last ? [...parents, name] : parents;
    ts.forEachChild(node, (child) => walk(child, next));
  };
  ts.forEachChild(sf, (node) => walk(node, []));
  return found.sort((a, b) => a.start - b.start);
}

export function findSymbols(result, name) {
  // A long test title is shown cut, so the cut form has to find it too.
  const cut = (s) =>
    s.isTest &&
    s.qualified.some((q) => {
      const title = shorten(s.name, MAX_TITLE);
      return name === title || name === q.slice(0, q.length - s.name.length) + title;
    });
  return symbols(result).filter(
    (s) => s.names.includes(name) || s.qualified.includes(name) || cut(s)
  );
}

/** First line of the comments directly above `node` (no blank line between), else of the node. */
function startWithComments(sf, node) {
  const comments = ts.getLeadingCommentRanges(sf.text, node.getFullStart()) ?? [];
  let start = node.getStart(sf);
  for (const comment of [...comments].reverse()) {
    if (lineOf(sf, start) - lineOf(sf, comment.end) > 1) break;
    start = comment.pos;
  }
  return lineOf(sf, start);
}

export function formatSymbol(filePath, result, symbol) {
  let { node, end } = symbol;
  // One declarator of several reads as nothing without its `const` line and comment.
  if (ts.isVariableDeclaration(node) && ts.isVariableStatement(node.parent.parent)) {
    node = node.parent.parent;
    end = lineOf(result.sf, node.end);
  }
  const from = startWithComments(result.sf, node);
  const body = result.lines.slice(from - 1, end).map((line, i) => `${from + i}\t${line}`);
  const title = symbol.qualified[0] ?? symbol.kind;
  return [`${filePath}:${from}-${end} ${symbol.kind} ${title}`, ...body].join('\n');
}

function distance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(Math.min(previous[j] + 1, current[j - 1] + 1, swap));
    }
    previous = current;
  }
  return previous[b.length];
}

function suggestions(name, names) {
  const wanted = name.toLowerCase();
  const close = names.filter((n) => {
    const other = n.toLowerCase();
    return (
      (other.length > 2 && (other.includes(wanted) || wanted.includes(other))) ||
      distance(wanted, other) <= 2
    );
  });
  const [label, list] = close.length ? ['Close names', close] : ['Available names', names];
  if (!list.length) return 'The file has no named declarations.';
  const shown = list.slice(0, MAX_NAMES).map((n) => shorten(n, 60));
  const more = list.length - shown.length;
  return `${label}: ${shown.join(', ')}${more ? `, +${more} more` : ''}`;
}

function parseArgs(argv) {
  const files = [];
  let symbol = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--symbol' || arg.startsWith('--symbol=')) {
      if (symbol !== null) return { error: '--symbol may be given once.' };
      symbol = arg === '--symbol' ? (argv[++i] ?? '') : arg.slice('--symbol='.length);
      if (!symbol || symbol.startsWith('-')) return { error: '--symbol needs a name.' };
    } else if (arg.startsWith('-')) {
      return { error: `Unknown flag: ${arg}` };
    } else {
      files.push(arg);
    }
  }
  return files.length ? { files, symbol } : { error: 'No file given.' };
}

/** The whole CLI without the process: returns the exit code. Reads files, writes none. */
export function run(argv, { out = console.log, err = console.error } = {}) {
  const args = parseArgs(argv);
  if (args.help) {
    out(HELP);
    return 0;
  }
  if (args.error) {
    err(`${args.error} See --help.`);
    return 2;
  }
  let failed = false;
  const parsed = [];
  for (const given of args.files) {
    const filePath = given.replace(/\\/g, '/');
    if (!(path.extname(filePath).toLowerCase() in SCRIPT_KINDS)) {
      err(`${filePath}: unsupported extension (use ${Object.keys(SCRIPT_KINDS).join(' ')}).`);
      failed = true;
      continue;
    }
    try {
      parsed.push([filePath, outline(fs.readFileSync(filePath, 'utf8'), filePath)]);
    } catch (error) {
      const reason = error.code === 'ENOENT' ? 'no such file' : error.message;
      err(`${filePath}: ${reason}.`);
      failed = true;
    }
  }

  if (args.symbol === null) {
    if (parsed.length) out(parsed.map(([f, r]) => formatOutline(f, r)).join('\n\n'));
    return failed ? 2 : 0;
  }

  const blocks = [];
  for (const [filePath, result] of parsed) {
    if (result.errors.length) err(`${filePath}: ${errorLine(result.errors)}`);
    for (const s of findSymbols(result, args.symbol)) {
      blocks.push(formatSymbol(filePath, result, s));
    }
  }
  if (blocks.length) out(blocks.join('\n\n'));
  if (failed) return 2;
  if (blocks.length) return 0;
  const names = [...new Set(parsed.flatMap(([, r]) => symbols(r).flatMap((s) => s.names)))];
  err(`No declaration named "${args.symbol}". ${suggestions(args.symbol, names)}`);
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // `| head` closes the pipe early; that is not an error.
  process.stdout.on('error', (error) => {
    if (error.code !== 'EPIPE') throw error;
  });
  process.exitCode = run(process.argv.slice(2));
}
