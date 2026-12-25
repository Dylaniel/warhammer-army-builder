import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { findSymbols, formatOutline, formatSymbol, outline, run, symbols } from './code-outline.mjs';

const script = path.join(process.cwd(), 'scripts', 'code-outline.mjs');
const lines = (...rows: string[]) => rows.join('\n') + '\n';
const map = (source: string, name = 'a.ts') => formatOutline(name, outline(source, name));
const printed = (source: string, symbol: string, name = 'a.ts'): string[] => {
  const result = outline(source, name);
  return findSymbols(result, symbol).map((s) => formatSymbol(name, result, s));
};

describe('outline', () => {
  it('lists each declaration kind with range, export and signature', () => {
    const text = map(
      lines(
        "import fs from 'node:fs';",
        'export function f<T>(a: T, b = 1): T { return a; }',
        'class C {}',
        'export interface I { x: number }',
        'type T = string;',
        'export enum E { A }',
        'export const v = 1, w = 2;',
        'let l;',
        'export const g = async (a: string): Promise<void> => {};',
        'declare namespace N { const inner: number; }'
      )
    );
    expect(text.split('\n')).toEqual([
      'a.ts (10 lines)',
      '  2 export function f<T>(a: T, b = 1): T',
      '  3 class C',
      '  4 export interface I',
      '  5 type T',
      '  6 export enum E',
      '  7 export const v',
      '  7 export const w',
      '  8 let l',
      '  9 export const g async (a: string): Promise<void>',
      '  10 namespace N',
      '    10 const inner',
      '  not listed: 1 import (lines 1)',
    ]);
  });

  it('lists class members, including arrow properties and statics', () => {
    const text = map(
      lines(
        'class C {',
        '  x = 1;',
        '  constructor(a: number) {}',
        '  static make(): C { return new C(1); }',
        '  get y() { return 1; }',
        '  onClick = (e: Event) => {};',
        '}'
      )
    );
    expect(text.split('\n').slice(1)).toEqual([
      '  1-7 class C',
      '    2 property x',
      '    3 constructor constructor(a: number)',
      '    4 static method make(): C',
      '    5 get y()',
      '    6 property onClick(e: Event)',
    ]);
  });

  it('lists components and the functions directly inside them', () => {
    const text = map(
      lines(
        'export const Panel: React.FC<Props> = ({ a, b }) => {',
        '  const count = a + b;',
        '  const onSave = useCallback((x: number) => x, []);',
        '  function reset() {',
        '    const deeper = () => 1;',
        '  }',
        '  return <div />;',
        '};',
        'export const M = React.memo(function Inner(p: Props) { return null; });'
      ),
      'p.tsx'
    );
    expect(text.split('\n').slice(1)).toEqual([
      '  1-8 export const Panel: React.FC<Props> = ({ a, b })',
      '    3 const onSave(x: number)',
      '    4-6 function reset()',
      '  9 export const M(p: Props)',
    ]);
  });

  it('lists every overload and prints all of them', () => {
    const source = lines(
      'export function f(a: string): void;',
      'export function f(a: number): void;',
      'export function f(a: unknown) {}'
    );
    expect(map(source).match(/function f/g)).toHaveLength(3);
    expect(printed(source, 'f')).toHaveLength(3);
  });

  it('handles default exports, re-exports and later export lists', () => {
    const text = map(
      lines(
        'const a = 1;',
        'function b() {}',
        'export default b;',
        'export { a as c };',
        "export { d, e as f } from './d';",
        "export * from './g';",
        "export * as h from './h';"
      )
    );
    expect(text.split('\n').slice(1)).toEqual([
      '  1 export const a',
      '  2 export function b()',
      '  3 export default b',
      '  4 export { a as c }',
      "  5 re-export { d, e as f } from './d'",
      "  6 re-export * from './g'",
      "  7 re-export * as h from './h'",
    ]);
    expect(map('export default function () {}')).toContain('export default function default()');
    expect(map('export default { a: 1 };')).toContain('1 export default');
  });

  it('nests describe and it calls in test files only', () => {
    const source = lines(
      "describe('outer', () => {",
      "  describe.skip('inner', () => {",
      "    it.each([1, 2])('adds %d', () => {});",
      '  });',
      "  for (const x of [1]) { test(`case ${x}`, () => {}); }",
      '});'
    );
    expect(map(source, 'a.test.ts').split('\n').slice(1)).toEqual([
      '  1-6 describe "outer"',
      '    2-4 describe.skip "inner"',
      '      3 it.each "adds %d"',
      '    5 test "`case ${x}`"',
    ]);
    expect(map(source)).toContain('not listed: 1 other top-level statement (lines 1-6)');
    expect(printed(source, 'inner', 'a.test.ts')[0]).toContain('3\t    it.each');
  });

  it('does not take a name the file declares for a test call', () => {
    const source = lines(
      "import { describe, it } from 'vitest';",
      'const test = (a: string) => a;',
      "const xml = test('equalTo');",
      "describe('real', () => {",
      "  it.each([1])('each', () => {});",
      "  describe.each([1])('table', () => {});",
      "  it.skip('skipped', () => {});",
      "  it.only('only', () => {});",
      "  it.todo('todo');",
      '});',
      "test('top level');"
    );
    expect(map(source, 'a.test.ts').split('\n').slice(1, -1)).toEqual([
      '  2 const test(a: string)',
      '  3 const xml',
      '  4-10 describe "real"',
      '    5 it.each "each"',
      '    6 describe.each "table"',
      '    7 it.skip "skipped"',
      '    8 it.only "only"',
      '    9 it.todo "todo"',
    ]);
    expect(printed(source, 'equalTo', 'a.test.ts')).toEqual([]);
  });

  it('honours the scope of a shadowing name', () => {
    const text = map(
      lines(
        "describe('a', () => {",
        '  const it = (s: string) => s;',
        "  it('helper');",
        '});',
        "describe('b', () => {",
        "  it('real', () => {});",
        "  [1].forEach((test) => test('parameter'));",
        '  for (;;) { var suite = String; }',
        "  suite('hoisted');",
        '});',
        "const { test } = require('vitest');",
        "test('required', () => {});"
      ),
      'a.test.js'
    );
    expect(text).toContain('it "real"');
    expect(text).toContain('test "required"');
    expect(text).not.toMatch(/"(helper|parameter|hoisted)"/);
  });

  it('lists no false test in limits.test.ts, which declares its own `test`', () => {
    const file = 'scripts/bsdata/limits.test.ts';
    const result = outline(fs.readFileSync(file, 'utf8'), file);
    expect(formatOutline(file, result)).not.toMatch(/^ +[\d-]+ test "/m);
    expect(findSymbols(result, 'equalTo').filter((s) => s.kind === 'test')).toEqual([]);
  });

  it('lists tests under the declaration that holds them', () => {
    const source = lines(
      'function suite() {',
      '  const inner = () => {',
      "    it('deeper', () => {});",
      '  };',
      "  it('in helper', () => {});",
      '}',
      "const a = () => it('in a', () => {}),",
      "  b = () => describe('in b', () => {});"
    );
    expect(map(source, 'a.test.ts').split('\n').slice(1)).toEqual([
      '  1-6 function suite()',
      '    2-4 const inner()',
      '      3 it "deeper"',
      '    5 it "in helper"',
      '  7 const a()',
      '    7 it "in a"',
      '  8 const b()',
      '    8 describe "in b"',
    ]);
    expect(printed(source, 'in helper', 'a.test.ts')).toHaveLength(1);
    expect(printed(source, 'suite.in helper', 'a.test.ts')).toHaveLength(1);
    expect(map(source)).not.toContain('in helper');
  });

  it('lists the members of a class expression and finds both its names', () => {
    const source = lines('const C = class Named {', '  run() {}', '};');
    expect(map(source).split('\n').slice(1)).toEqual(['  1-3 const C', '    2 method run()']);
    expect(printed(source, 'Named')).toEqual(printed(source, 'C'));
    expect(printed(source, 'Named')).toHaveLength(1);
    expect(printed(source, 'C.run')).toHaveLength(1);
    expect(map('export default (class Named { run() {} });')).toContain('method run()');
    expect(printed('function f() { const D = class Other {}; }', 'Other')).toHaveLength(1);
    // The inner name is not visible outside, so exporting that name exports something else.
    expect(map(lines('const C = class Named {};', 'export { Named };'))).toContain('  1 const C');
  });

  it('says what it left out, and reports syntax errors', () => {
    expect(map(lines('a();', 'b();', '', 'if (x) {}'))).toContain(
      'not listed: 3 other top-level statements (lines 1-2, 4)'
    );
    const broken = map(lines('const a = 1;', 'function ( {'));
    expect(broken).toMatch(/SYNTAX ERRORS: \d+ \(line 2: /);
  });

  it('counts CRLF and BOM files like LF files', () => {
    const lf = lines('// about f', 'export function f() {', '}');
    const crlf = '\uFEFF' + lf.replace(/\n/g, '\r\n');
    expect(map(crlf)).toBe(map(lf));
    expect(printed(crlf, 'f')).toEqual(printed(lf, 'f'));
    expect(printed(crlf, 'f')[0]).not.toContain('\r');
    expect(map('')).toBe('a.ts (0 lines)');
  });
});

describe('--symbol', () => {
  const source = lines(
    '// file header',
    '',
    'const before = 1; // trailing, not part of f',
    '/** Doc of f. */',
    '// more about f',
    'export function f() {',
    '  const inner = () => 1;',
    '  if (before) {',
    '    function deep() {}',
    '  }',
    '}',
    'class C { run() {} }',
    'const api = { run() {}, load: async () => 1 };'
  );

  it('prints the declaration with its comment and real line numbers', () => {
    expect(printed(source, 'f')[0].split('\n').slice(0, 4)).toEqual([
      'a.ts:4-11 function f',
      '4\t/** Doc of f. */',
      '5\t// more about f',
      '6\texport function f() {',
    ]);
  });

  it('finds nested functions, class members, object methods and dotted names', () => {
    expect(printed(source, 'inner')[0]).toContain('a.ts:7-7 const f.inner');
    expect(printed(source, 'deep')).toHaveLength(1);
    expect(printed(source, 'load')).toHaveLength(1);
    expect(printed(source, 'run')).toHaveLength(2);
    expect(printed(source, 'C.run')).toHaveLength(1);
    expect(printed(source, 'f.deep')).toHaveLength(1);
  });

  it('lists each name once per declaration and nothing for an unknown one', () => {
    const result = outline(source, 'a.ts');
    expect(symbols(result).filter((s) => s.name === 'inner')).toHaveLength(1);
    expect(findSymbols(result, 'nope')).toEqual([]);
  });

  it('does not make one declarator the parent of the next', () => {
    const text = lines(
      'const a = () => {}, b = () => {',
      '  if (1) {',
      '    const deep = () => 1;',
      '  }',
      '};'
    );
    expect(printed(text, 'b.deep')).toHaveLength(1);
    expect(printed(text, 'a.b.deep')).toEqual([]);
  });

  it('finds a long test title by the cut form the outline shows', () => {
    const title = `${'long title '.repeat(12)}end`;
    const text = lines("describe('d', () => {", `  it('${title}', () => {});`, '});');
    const shown = /it "(.*)"/.exec(map(text, 'a.test.ts'))?.[1] ?? '';
    expect(shown.endsWith('...')).toBe(true);
    expect(printed(text, shown, 'a.test.ts')).toHaveLength(1);
    expect(printed(text, `d.${shown}`, 'a.test.ts')).toHaveLength(1);
    expect(printed(text, title, 'a.test.ts')).toHaveLength(1);
  });

  it('prints the whole statement for one declarator of several', () => {
    const text = lines('// about both', 'export const m1 = 1,', '  m2 = 2;');
    expect(printed(text, 'm2')[0].split('\n')).toEqual([
      'a.ts:1-3 const m2',
      '1\t// about both',
      '2\texport const m1 = 1,',
      '3\t  m2 = 2;',
    ]);
  });

  it('finds a destructured name', () => {
    expect(printed('export const { a, b: c } = x;', 'c')).toHaveLength(1);
  });
});

describe('run', () => {
  let dir = '';
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outline-'));
    fs.writeFileSync(path.join(dir, 'a.ts'), 'export function alpha() {}\n');
    fs.writeFileSync(path.join(dir, 'b.md'), '# no\n');
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const call = (...argv: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const code = run(argv, {
      out: (s: string) => out.push(s),
      err: (s: string) => err.push(s),
    });
    return { code, out: out.join('\n'), err: err.join('\n') };
  };

  it('exits 0 for an outline, a found symbol and --help', () => {
    const file = path.join(dir, 'a.ts');
    expect(call(file)).toMatchObject({ code: 0, err: '' });
    expect(call(file.replace(/\//g, '\\'), '--symbol', 'alpha').out).toContain('1\texport');
    expect(call(file, '--symbol=alpha').code).toBe(0);
    expect(call('--help')).toMatchObject({ code: 0 });
  });

  it('exits 1 and names close declarations when there is no match', () => {
    const result = call(path.join(dir, 'a.ts'), '--symbol', 'alpah');
    expect(result).toMatchObject({ code: 1, out: '' });
    expect(result.err).toContain('Close names: alpha');
    expect(call(path.join(dir, 'a.ts'), '--symbol', 'zzzzzzzz').err).toContain('Available names');
  });

  it('exits 2 for bad arguments and unreadable files', () => {
    const file = path.join(dir, 'a.ts');
    expect(call().code).toBe(2);
    expect(call('--nope', file).err).toContain('Unknown flag: --nope');
    expect(call(file, '--symbol').code).toBe(2);
    expect(call(file, '--symbol', 'a', '--symbol', 'b').code).toBe(2);
    expect(call(path.join(dir, 'gone.ts')).err).toContain('no such file');
    expect(call(path.join(dir, 'b.md')).err).toContain('unsupported extension');
    // A good file beside a bad one is still outlined.
    expect(call(file, path.join(dir, 'gone.ts'))).toMatchObject({ code: 2 });
    expect(call(file, path.join(dir, 'gone.ts')).out).toContain('alpha');
  });

  it('works as a command and sets the process exit code', () => {
    const cli = (...args: string[]) =>
      spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    expect(cli(path.join(dir, 'a.ts')).stdout).toContain('export function alpha()');
    expect(cli(path.join(dir, 'a.ts'), '--symbol', 'none').status).toBe(1);
    expect(cli().status).toBe(2);
  }, 30_000);
});

/** The test's own reading of a file's top level: "first-last" of each declaration. */
function declarationRanges(source: string, file: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const line = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  return sf.statements.flatMap((s) => {
    const range = `${line(s.getStart(sf))}-${line(s.end)}`;
    if (ts.isVariableStatement(s)) {
      const all = s.declarationList.declarations;
      return all.length === 1
        ? [range]
        : all.map((d) => `${line(d.getStart(sf))}-${line(d.end)}`);
    }
    const declares =
      ts.isFunctionDeclaration(s) ||
      ts.isClassDeclaration(s) ||
      ts.isInterfaceDeclaration(s) ||
      ts.isTypeAliasDeclaration(s) ||
      ts.isEnumDeclaration(s) ||
      ts.isModuleDeclaration(s) ||
      ts.isExportAssignment(s) ||
      ts.isExportDeclaration(s);
    return declares ? [range] : [];
  });
}

describe('every tracked source file', () => {
  it('has valid ranges and each top-level declaration exactly once', () => {
    const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
      .split('\n')
      .filter((f) => /\.(ts|tsx|mts|mjs|js)$/.test(f) && fs.existsSync(f));
    expect(files.length).toBeGreaterThan(50);
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      const result = outline(source, file);
      const total = result.lines.length;
      const check = (list: typeof result.entries, from: number, to: number) => {
        for (const e of list) {
          expect(e.start >= from && e.start <= e.end && e.end <= to, `${file} ${e.name}`).toBe(
            true
          );
          check(e.children, e.start, e.end);
        }
      };
      check(result.entries, 1, total);
      const listed = result.entries
        .filter((e: { isTest?: boolean }) => !e.isTest)
        .map((e) => `${e.start}-${e.end}`);
      expect(listed.sort(), file).toEqual(declarationRanges(source, file).sort());
      expect(result.errors, file).toEqual([]);
    }
  }, 60_000);
});
