import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALLOW_REFS,
  SIZE_LIMITS,
  checkRefs,
  checkRules,
  checkSizes,
  countBytes,
  countLines,
  extractBacktickRefs,
  extractExportedSymbols,
  globToRegex,
  isActiveDoc,
  mapFiles,
  matchesAnyGlob,
  normalizeRepoRel,
  parseFrontmatter,
  runCli,
  toPosix,
} from './doc-check.mjs';

const tempDirs = [];

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openforge-doc-check-'));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('pure helpers', () => {
  it('normalizes Windows and POSIX paths cleanly', () => {
    expect(toPosix('src\\utils\\storedArmies.ts')).toBe('src/utils/storedArmies.ts');
    const repoRoot = path.resolve(os.tmpdir(), 'sample-repo');
    expect(normalizeRepoRel('.\\src\\utils\\foo.ts/', repoRoot)).toBe('src/utils/foo.ts');
    expect(normalizeRepoRel(path.join(repoRoot, 'scripts', 'bsdata', 'wargear.ts'), repoRoot)).toBe(
      'scripts/bsdata/wargear.ts'
    );
  });

  it('parses YAML frontmatter lists, inline arrays, and block scalars', () => {
    const md = [
      '---',
      'name: sample-skill',
      'description: >',
      '  First line',
      '  second line',
      'paths:',
      '  - "src/utils/a.ts"',
      "  - 'src/components/*.tsx'",
      '---',
      '# Heading',
      'Body line',
    ].join('\n');

    const parsed = parseFrontmatter(md);
    expect(parsed.data.name).toBe('sample-skill');
    expect(parsed.data.description).toBe('First line second line');
    expect(parsed.data.paths).toEqual(['src/utils/a.ts', 'src/components/*.tsx']);
    expect(parsed.bodyStartLine).toBe(10);
    expect(parsed.body).toBe('# Heading\nBody line');
  });

  it('matches globs accurately', () => {
    expect(globToRegex('src/utils/*.ts').test('src/utils/armyIO.ts')).toBe(true);
    expect(globToRegex('src/utils/*.ts').test('src/utils/nested/armyIO.ts')).toBe(false);
    expect(globToRegex('src/**/*.ts').test('src/utils/nested/armyIO.ts')).toBe(true);
    expect(globToRegex('src/**/*.ts').test('src/armyIO.ts')).toBe(true);
    expect(
      matchesAnyGlob('src/components/App.tsx', ['src/utils/*.ts', 'src/components/*.tsx'])
    ).toBe(true);
  });

  it('extracts backticked refs outside fenced code blocks with line numbers', () => {
    const md = [
      'Line 1 `firstRef`',
      '```ts',
      'const ignored = `inCodeBlock`;',
      '```',
      'Line 5 `secondRef` and `thirdRef`',
    ].join('\n');
    expect(extractBacktickRefs(md)).toEqual([
      { line: 1, raw: 'firstRef' },
      { line: 5, raw: 'secondRef' },
      { line: 5, raw: 'thirdRef' },
    ]);
  });

  it('extracts exported symbols and filters active docs', () => {
    const ts = [
      'export function calculatePoints() {}',
      'export const MAX_LIMIT = 4000;',
      'const internal = 1;',
      'export { internal as publicAlias };',
      'export type { StoredUnit };',
    ].join('\n');
    expect(extractExportedSymbols(ts)).toEqual([
      'calculatePoints',
      'MAX_LIMIT',
      'publicAlias',
      'StoredUnit',
    ]);

    expect(isActiveDoc('src/utils/README.md')).toBe(true);
    expect(isActiveDoc('tasks/tasks.md')).toBe(false);
    expect(isActiveDoc('docs/archive/prd.md')).toBe(false);
    expect(isActiveDoc('docs/handovers/batch.md')).toBe(false);
    expect(isActiveDoc('.agents/skills/data-audit/SKILL.md')).toBe(false);
  });

  it('counts lines like wc -l', () => {
    expect(countLines('')).toBe(0);
    expect(countLines('a\nb\n')).toBe(2);
    expect(countLines('a\r\nb')).toBe(2);
  });
});

describe('refs subcommand', () => {
  it('resolves repo-root and doc-relative paths, skips allow-listed refs, and reports broken ones', () => {
    const repo = makeTempRepo({
      'src/utils/calc.ts': 'export function calcTotal() { return 1; }\n',
      'src/utils/sub/helper.ts': 'export const helperFlag = true;\n',
      'src/utils/README.md': [
        '# Utils',
        'Repo root ref: `src/utils/calc.ts` and `calcTotal`.',
        'Relative ref: `sub/helper.ts` and `helperFlag`.',
        'Historical allow-listed: `src/types/interfaces.ts` and `BattleForgeApp.tsx`.',
        'Broken path: `src/utils/deletedFile.ts`.',
        'Broken symbol: `removedFunctionName`.',
      ].join('\n'),
      'tasks/tasks.md': 'Ignored broken ref `doesNotExist.ts` and `fakeMissingSymbol`.\n',
      'docs/archive/old.md': 'Ignored broken ref `archiveMissing.ts`.\n',
      '.agents/skills/demo/SKILL.md': 'Stub `nonExistentStubRef.ts`.\n',
    });

    expect(ALLOW_REFS.has('src/types/interfaces.ts')).toBe(true);
    expect(ALLOW_REFS.has('BattleForgeApp.tsx')).toBe(true);

    const res = checkRefs(repo);
    expect(res.docsChecked).toBe(1);
    expect(res.allowListed.map((a) => a.ref)).toEqual([
      'src/types/interfaces.ts',
      'BattleForgeApp.tsx',
    ]);
    expect(res.errors).toEqual([
      { doc: 'src/utils/README.md', line: 5, ref: 'src/utils/deletedFile.ts', kind: 'path' },
      { doc: 'src/utils/README.md', line: 6, ref: 'removedFunctionName', kind: 'symbol' },
    ]);

    const out = [];
    const code = runCli(['refs', '--repo', repo], {
      out: (s) => out.push(s),
      err: (s) => out.push(s),
    });
    expect(code).toBe(1);
    expect(out.join('\n')).toContain('src/utils/README.md:5 -> src/utils/deletedFile.ts');
    expect(out.join('\n')).toContain('src/utils/README.md:6 -> removedFunctionName');
  });

  it('skips refs into the private data repo, but not similar paths without the prefix', () => {
    const repo = makeTempRepo({
      'README.md': [
        'Skipped: `warhammerEditionData/10th/DATA-NOTES.md`, `warhammerEditionData/docs/`.',
        'Skipped: `warhammerEditionData/.claude/skills/data-checks/SKILL.md`.',
        'Reported: `10th/DATA-NOTES.md`.',
      ].join('\n'),
    });

    const res = checkRefs(repo);
    expect(res.allowListed).toHaveLength(3);
    expect(res.errors).toEqual([
      { doc: 'README.md', line: 3, ref: '10th/DATA-NOTES.md', kind: 'path' },
    ]);
  });

  it('exits 0 when all active refs resolve', () => {
    const repo = makeTempRepo({
      'src/app.ts': 'export const appVersion = 1;\n',
      'src/CLAUDE.md': '@README.md\n',
      'src/README.md': 'Uses `app.ts` and `appVersion`.\n',
    });

    const out = [];
    const code = runCli(['refs', '--repo', repo], {
      out: (s) => out.push(s),
      err: (s) => out.push(s),
    });
    expect(code).toBe(0);
    expect(out.join('\n')).toContain('No broken references found.');
  });
});

describe('rules subcommand', () => {
  it('flags unmatched paths: globs and repo files named in rule body missing from paths:', () => {
    const repo = makeTempRepo({
      'src/utils/a.ts': 'export const a = 1;\n',
      'src/utils/b.ts': 'export const b = 2;\n',
      '.agents/TABLETOP_RULES.md': '# Tabletop\n',
      '.claude/rules/good.md': [
        '---',
        'paths:',
        '  - "src/utils/a.ts"',
        '---',
        '# Good rule',
        'Enforced in `src/utils/a.ts` per `.agents/TABLETOP_RULES.md`.',
      ].join('\n'),
      '.claude/rules/bad.md': [
        '---',
        'paths:',
        '  - "src/utils/a.ts"',
        '  - "src/missing/*.ts"',
        '---',
        '# Bad rule',
        'Also check `src/utils/b.ts` and `.agents/TABLETOP_RULES.md`.',
      ].join('\n'),
    });

    const res = checkRules(repo);
    expect(res.rulesChecked).toBe(2);
    expect(res.errors.map((e) => e.kind)).toEqual(['unmatched-glob', 'missing-from-paths']);
    expect(res.errors[0].pattern).toBe('src/missing/*.ts');
    expect(res.errors[1].resolved).toBe('src/utils/b.ts');
    expect(res.errors[1].line).toBe(7);

    const out = [];
    const code = runCli(['rules', '--repo', repo], {
      out: (s) => out.push(s),
      err: (s) => out.push(s),
    });
    expect(code).toBe(1);
    expect(out.join('\n')).toContain('src/missing/*.ts');
    expect(out.join('\n')).toContain('.claude/rules/bad.md:7 -> src/utils/b.ts');
  });

  it('uses git ls-files in a git repository and exits 0 when clean', () => {
    const repo = makeTempRepo({
      'src/utils/a.ts': 'export const a = 1;\n',
      'src/utils/untracked.ts': 'export const u = 1;\n',
      '.claude/rules/clean.md': [
        '---',
        'paths:',
        '  - "src/utils/a.ts"',
        '---',
        '# Clean rule',
        'Uses `a.ts`.',
      ].join('\n'),
    });

    execFileSync('git', ['init'], { cwd: repo, stdio: 'ignore' });
    execFileSync('git', ['add', 'src/utils/a.ts', '.claude/rules/clean.md'], {
      cwd: repo,
      stdio: 'ignore',
    });

    const res = checkRules(repo);
    expect(res.rulesChecked).toBe(1);
    expect(res.errors).toEqual([]);
  });
});

describe('map subcommand', () => {
  it('maps README via CLAUDE.md @ import, nearest parent README, rules, mentions, and skill doc', () => {
    const repo = makeTempRepo({
      'src/utils/README.md': '# Utils\nCovers `calc.ts` and `computeCost`.\n',
      'src/hooks/CLAUDE.md': '@../utils/README.md\n',
      'src/hooks/useCalc.ts': 'export function useCalc() { return 0; }\n',
      'src/utils/calc.ts': 'export function computeCost() { return 42; }\n',
      'scripts/README.md': '# Scripts\n',
      'scripts/nested/run.ts': 'export function runPipeline() {}\n',
      '.claude/rules/pricing.md': [
        '---',
        'paths:',
        '  - "src/utils/calc.ts"',
        '---',
        '# Pricing',
        'See `src/utils/calc.ts`.',
      ].join('\n'),
      '.claude/skills/audit/SKILL.md': [
        '---',
        'name: audit',
        'description: Audit skill',
        '---',
        'Mentions `computeCost` too.',
      ].join('\n'),
      '.claude/skills/audit/scripts/check.mjs': 'export function runAudit() {}\n',
      'AGENTS.md': 'Global note: call `computeCost` from `calc.ts`.\n',
    });

    const mapped = mapFiles(repo, [
      'src\\utils\\calc.ts',
      'src/hooks/useCalc.ts',
      'scripts/nested/run.ts',
      '.claude/skills/audit/scripts/check.mjs',
    ]);

    expect(mapped[0].file).toBe('src/utils/calc.ts');
    expect(mapped[0].folderDocs).toEqual(['src/utils/README.md']);
    expect(mapped[0].rules).toEqual(['.claude/rules/pricing.md']);
    expect(mapped[0].otherDocs).toEqual([
      { doc: '.claude/skills/audit/SKILL.md', matched: ['computeCost'] },
      { doc: 'AGENTS.md', matched: ['calc.ts', 'computeCost'] },
    ]);

    expect(mapped[1].folderDocs).toEqual(['src/utils/README.md']);
    expect(mapped[2].folderDocs).toEqual(['scripts/README.md']);
    expect(mapped[3].skillDocs).toEqual(['.claude/skills/audit/SKILL.md']);

    const out = [];
    const code = runCli(['map', 'src\\utils\\calc.ts', '--repo', repo], {
      out: (s) => out.push(s),
      err: (s) => out.push(s),
    });
    expect(code).toBe(0);
    expect(out.join('\n')).toContain('Folder README: src/utils/README.md');
    expect(out.join('\n')).toContain('Rules:         .claude/rules/pricing.md');
  });
});

describe('sizes subcommand', () => {
  it('distinguishes informational over-target docs from stub parity failures', () => {
    const longRuleLines = ['---', 'paths:', '  - "src/a.ts"', '---', '# Rule'];
    for (let i = 0; i < 40; i++) longRuleLines.push(`Line ${i}`);

    const cleanRepo = makeTempRepo({
      'src/a.ts': 'export const a = 1;\n',
      'AGENTS.md': 'Line 1\nLine 2\n',
      'src/README.md': 'Line 1\n',
      '.claude/rules/long.md': longRuleLines.join('\n'),
      '.claude/skills/demo/SKILL.md': [
        '---',
        'name: demo',
        'description: Exact match',
        '---',
        '# Demo',
      ].join('\n'),
      '.agents/skills/demo/SKILL.md': [
        '---',
        'name: demo',
        'description: Exact match',
        '---',
        '# Demo stub',
      ].join('\n'),
    });

    const okRes = checkSizes(cleanRepo);
    expect(okRes.docs.find((d) => d.doc === '.claude/rules/long.md')?.status).toBe('over-target');
    expect(okRes.docs.find((d) => d.doc === 'AGENTS.md')?.status).toBe('ok');
    expect(okRes.parity.ok).toBe(true);
    expect(runCli(['sizes', '--repo', cleanRepo], { out: () => {}, err: () => {} })).toBe(0);

    const mismatchRepo = makeTempRepo({
      '.claude/skills/one/SKILL.md': '---\nname: one\ndescription: A\n---\n',
      '.agents/skills/one/SKILL.md': '---\nname: one-wrong\ndescription: B\n---\n',
      '.claude/skills/two/SKILL.md': '---\nname: two\ndescription: C\n---\n',
      '.agents/skills/orphan/SKILL.md': '---\nname: orphan\ndescription: D\n---\n',
    });

    const badRes = checkSizes(mismatchRepo);
    expect(badRes.parity.ok).toBe(false);
    expect(badRes.parity.issues.map((i) => i.kind)).toEqual([
      'metadata-mismatch',
      'orphaned-stub',
      'missing-stub',
    ]);
    expect(runCli(['sizes', '--repo', mismatchRepo], { out: () => {}, err: () => {} })).toBe(1);
  });
});

describe('sizes byte limits', () => {
  // One doc of each limited kind, padded to `SIZE_LIMITS[kind] + extra` bytes.
  const LIMITED = {
    'src/README.md': 'importedReadme',
    '.claude/rules/a.md': 'rule',
    '.agents/AGENTS.md': 'agents',
    '.agents/ORCHESTRATOR.md': 'orchestrator',
    'tasks/tasks.md': 'tasks',
    '.claude/skills/demo/SKILL.md': 'skill',
  };
  const SKILL_HEAD = '---\nname: demo\ndescription: D\n---\n';

  const makeSizedRepo = (extra) => {
    const files = {
      'src/CLAUDE.md': '@README.md\n',
      '.agents/skills/demo/SKILL.md': SKILL_HEAD,
    };
    for (const [doc, kind] of Object.entries(LIMITED)) {
      const head = kind === 'skill' ? SKILL_HEAD : '';
      files[doc] = head + 'x'.repeat(SIZE_LIMITS[kind] + extra - head.length);
    }
    return makeTempRepo(files);
  };

  const runSizes = (repo) => {
    const out = [];
    const code = runCli(['sizes', '--repo', repo], { out: (s) => out.push(s), err: () => {} });
    return { code, text: out.join('\n') };
  };

  it('has the agreed limits', () => {
    expect(SIZE_LIMITS).toEqual({
      importedReadme: 20000,
      rule: 13000,
      agents: 13000,
      orchestrator: 27000,
      tasks: 30000,
      skill: 10000,
    });
  });

  it.each([
    ['under', -1],
    ['exactly at', 0],
  ])('passes every limited doc %s its limit and exits 0', (_label, extra) => {
    const repo = makeSizedRepo(extra);
    const res = checkSizes(repo);
    expect(res.limits.checked.map((d) => d.doc).sort()).toEqual(Object.keys(LIMITED).sort());
    expect(res.limits.over).toEqual([]);
    expect(runSizes(repo).code).toBe(0);
  });

  it('fails each doc one byte over, listing size and limit, and exits 1', () => {
    const repo = makeSizedRepo(1);
    const res = checkSizes(repo);
    expect(res.limits.over.map((d) => d.doc).sort()).toEqual(Object.keys(LIMITED).sort());

    const { code, text } = runSizes(repo);
    expect(code).toBe(1);
    for (const [doc, kind] of Object.entries(LIMITED)) {
      const limit = SIZE_LIMITS[kind];
      expect(text).toContain(`FAIL: ${doc}: ${limit + 1} bytes, limit ${limit}`);
    }
  });

  it('counts CRLF as LF and multi-byte characters as UTF-8 bytes', () => {
    expect(countBytes('a\r\nb\r\n')).toBe(4);
    expect(countBytes('\u00e9')).toBe(2);

    // At the limit as LF, over it if the carriage returns were counted.
    const repo = makeTempRepo({
      '.claude/rules/crlf.md': 'abc\r\n'.repeat(SIZE_LIMITS.rule / 4),
    });
    expect(checkSizes(repo).limits.checked).toEqual([
      { doc: '.claude/rules/crlf.md', bytes: SIZE_LIMITS.rule, limit: SIZE_LIMITS.rule },
    ]);
    expect(runSizes(repo).code).toBe(0);
  });

  it('catches a few very long lines that meet the line target', () => {
    const repo = makeTempRepo({
      'src/CLAUDE.md': '@./README.md\n',
      'src/README.md': `${'word '.repeat(2000)}\n`.repeat(3),
    });
    const res = checkSizes(repo);
    expect(res.docs.find((d) => d.doc === 'src/README.md')?.status).toBe('ok');
    expect(res.limits.over.map((d) => d.doc)).toEqual(['src/README.md']);
    expect(runSizes(repo).code).toBe(1);
  });

  it('limits a README only when the CLAUDE.md beside it imports it', () => {
    const big = 'x'.repeat(SIZE_LIMITS.importedReadme + 1);
    const repo = makeTempRepo({
      'plain/README.md': big,
      'other/CLAUDE.md': '@../shared/README.md\n',
      'other/README.md': big,
      'shared/README.md': big,
    });
    expect(checkSizes(repo).limits.checked).toEqual([]);
  });
});

describe('CLI options', () => {
  it('supports --help exiting 0 and rejects unknown subcommands', () => {
    const out = [];
    expect(runCli(['--help'], { out: (s) => out.push(s), err: () => {} })).toBe(0);
    expect(out.join('\n')).toContain('Subcommands:');

    const err = [];
    expect(runCli(['bogus'], { out: () => {}, err: (s) => err.push(s) })).toBe(1);
    expect(err.join('\n')).toContain('Unknown subcommand');
  });
});
