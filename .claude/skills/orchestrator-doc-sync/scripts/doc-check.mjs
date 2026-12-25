#!/usr/bin/env node
// OpenForge documentation health and coverage checker (read-only).
// Node 22 ESM, standard library only.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const USAGE = `Usage: node doc-check.mjs <subcommand> [options]

Options:
  --repo <path>   Repository root (default: current working directory)
  -h, --help      Show this help message and exit 0

Subcommands:
  refs
      Check backticked file paths and symbol references in active docs
      (excluding tasks/, docs/archive/, docs/handovers/, and .agents/skills/ stubs).
      Relative paths resolve against repo root, the doc's folder (and src/ for src/*/ docs).
      Supports ALLOW_REFS for genuine historical/example names, and skips refs that
      start with warhammerEditionData/ (the private data repo).
      Exit 0 if clean, 1 if broken references are found.

  rules
      Check every .claude/rules/*.md file's paths: frontmatter globs against repo files
      (git ls-files with filesystem fallback). Reports globs matching 0 files and
      non-doc repo file paths named in the rule body that are missing from paths:.
      Exit 0 if clean, 1 if errors are found.

  map <files...>
      For each file path, list covering docs: folder README.md (following CLAUDE.md @
      imports or nearest parent README.md), matching .claude/rules/*.md, matching skill
      SKILL.md (under .claude/skills/), and other active docs naming it or its exports.
      Exit 0 on success, 1 on invalid usage.

  sizes
      Report active doc line counts against targets (AGENTS.md <= 200, folder README.md
      <= 120, .claude/rules/*.md <= 40; informational only), check byte sizes against the
      limits in SIZE_LIMITS (UTF-8, CRLF counted as LF) and verify skill stub parity
      between .claude/skills/<name>/SKILL.md and .agents/skills/<name>/SKILL.md.
      Exit 0 if every doc is within its byte limit and stub parity passes, else 1.
`;

// Genuine historical, example, or runtime-only names mentioned in active docs.
export const ALLOW_REFS = new Set([
  'src/types/interfaces.ts',
  'BattleForgeApp.tsx',
  'BattleForgeApp',
  'factions/',
  'factions-v2/',
  'factions-v3/',
  'src/data/factions-v3',
  'src/data/factions-v3/',
  'chapterOverlays.json',
  'src/data/chapterOverlays.json',
  'stat-corrections.json',
  'src/data/stat-corrections.json',
  'space-marines.json',
  'factions-v3/space-marines.json',
  't-au-empire.json',
  'emperor-s-children.json',
  '@openforge-data/factions-v3/',
  '@openforge-data/chapterOverlays.json',
  '10th/',
  'units/',
  'raw-data/',
  'node_modules/',
  '.next/',
  'army.json',
  'old.md',
  'new.md',
  'foo.ts',
  'App.tsx',
  'Row',
  // QA loop scratchpad artifact filenames (orchestrator-qa-loop/SKILL.md)
  '1-failure-list.md',
  '2-fixes-changelog.md',
  '3-diff-stat.txt',
  '4-scope-note.md',
  // Sibling worktree path examples (orchestrator-worktree/SKILL.md)
  '../openforge-wt',
  '../openforge-wt2',
]);

// Standard JS/TS/DOM/React/Node/Vitest/Tooling identifiers that appear in docs.
const BUILTIN_SYMBOLS = new Set([
  'Array',
  'Boolean',
  'Buffer',
  'Date',
  'Error',
  'File',
  'Blob',
  'HTMLElement',
  'HTMLInputElement',
  'JSON',
  'Map',
  'Math',
  'Number',
  'Object',
  'Promise',
  'Record',
  'RegExp',
  'Set',
  'Storage',
  'String',
  'URL',
  'AbortController',
  'StorageEvent',
  'React',
  'StrictMode',
  'useCallback',
  'useContext',
  'useEffect',
  'useMemo',
  'useRef',
  'useState',
  'localStorage',
  'sessionStorage',
  'window',
  'document',
  'console',
  'process',
  'describe',
  'it',
  'test',
  'expect',
  'beforeEach',
  'afterEach',
  'vi',
  'require',
  'module',
  'exports',
  'innerText',
  'textContent',
  'stopPropagation',
  'preventDefault',
  'allSettled',
  'randomUUID',
  'isFinite',
  'isInteger',
  'parseInt',
  'parseFloat',
  'stringify',
  'prototype',
  'constructor',
  '__proto__',
  // Tool / agent / platform names frequently backticked in orchestrator/skill docs
  'Read',
  'Edit',
  'Write',
  'Bash',
  'Grep',
  'Glob',
  'Skill',
  'Agent',
  'Plan',
  'Explore',
  'TaskStop',
  'SendMessage',
  'SendUserFile',
  'Claude',
  'Haiku',
  'Sonnet',
  'Opus',
  'Gemini',
  'Hydrogen',
  'Flash',
  'Codex',
  'Antigravity',
  'GitHub',
  'Playwright',
  'Vitest',
  'Prettier',
  'ESLint',
  'TypeScript',
  'Tailwind',
  'Next',
  'OpenForge',
  'BSData',
  'Windows',
  'PowerShell',
  'Git',
  'Node',
  'APPROVE',
  'REQUEST_CHANGES',
  'BLOCK',
  'PASS',
  'FAIL',
  'VERDICT',
  'ORIG_HEAD',
  'HEAD',
  'CLAUDE_SKILL_DIR',
  'LIMIT_EXAMPLES',
  'NODE_OPTIONS',
]);

const KNOWN_FILE_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.mts',
  '.cts',
  '.json',
  '.md',
  '.css',
  '.html',
  '.yml',
  '.yaml',
  '.cat',
  '.gst',
  '.txt',
  '.sh',
  '.ps1',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
]);

const ROOT_DIR_PREFIXES = [
  'src/',
  'scripts/',
  'docs/',
  'tasks/',
  '.claude/',
  '.agents/',
  './',
  '../',
];

// A backticked reference under this prefix lives in the private data repo, which
// public CI can't see, so `refs` never reports it.
const DATA_REPO_PREFIX = 'warhammerEditionData/';

const WALK_SKIP_DIRS = new Set(['.git', 'node_modules', '.next', 'raw-data']);

const SIZE_TARGETS = {
  agents: 200,
  readme: 120,
  rule: 40,
};

// Byte limits (UTF-8, CRLF counted as LF). A doc over its limit fails `sizes`: line
// targets alone can be met with very long lines. `importedReadme` is a folder README.md
// that the CLAUDE.md beside it imports, so it loads into an agent's context by itself.
export const SIZE_LIMITS = {
  importedReadme: 20_000,
  rule: 13_000,
  agents: 13_000,
  orchestrator: 27_000,
  tasks: 30_000,
  skill: 10_000,
};

export function toPosix(p) {
  return String(p).replace(/\\/g, '/');
}

export function normalizeRepoRel(inputPath, repoRoot) {
  const posixInput = toPosix(inputPath).trim();
  const isWinAbs = /^[A-Za-z]:\//.test(posixInput);
  if (path.isAbsolute(inputPath) || isWinAbs) {
    const rel = path.relative(path.resolve(repoRoot), path.resolve(inputPath));
    return toPosix(rel).replace(/^\.\//, '').replace(/\/+$/, '');
  }
  return posixInput.replace(/^\.\//, '').replace(/\/+$/, '');
}

export function countLines(text) {
  if (!text) return 0;
  const normalized = text.replace(/\r\n/g, '\n');
  const parts = normalized.split('\n');
  return normalized.endsWith('\n') ? parts.length - 1 : parts.length;
}

export function countBytes(text) {
  return Buffer.byteLength(text.replace(/\r\n/g, '\n'), 'utf8');
}

function isImportedReadme(repoRoot, doc) {
  if (path.posix.basename(doc) !== 'README.md') return false;
  const dir = path.posix.dirname(doc);
  const claudeMd = path.join(repoRoot, dir, 'CLAUDE.md');
  if (!fs.existsSync(claudeMd)) return false;
  return extractAtImports(fs.readFileSync(claudeMd, 'utf8')).some(
    ({ raw }) => path.posix.join(dir, toPosix(raw)) === doc
  );
}

function byteLimitFor(repoRoot, doc) {
  if (doc === '.agents/AGENTS.md') return SIZE_LIMITS.agents;
  if (doc === '.agents/ORCHESTRATOR.md') return SIZE_LIMITS.orchestrator;
  if (doc === 'tasks/tasks.md') return SIZE_LIMITS.tasks;
  if (/^\.claude\/rules\/[^/]+\.md$/.test(doc)) return SIZE_LIMITS.rule;
  if (/^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(doc)) return SIZE_LIMITS.skill;
  return isImportedReadme(repoRoot, doc) ? SIZE_LIMITS.importedReadme : null;
}

export function isActiveDoc(relPath) {
  const p = toPosix(relPath);
  if (!p.endsWith('.md')) return false;
  if (p.startsWith('tasks/')) return false;
  if (p.startsWith('docs/archive/')) return false;
  if (p.startsWith('docs/handovers/')) return false;
  if (p.startsWith('.agents/skills/')) return false;
  return true;
}

function samePath(a, b) {
  const na = toPosix(path.resolve(a)).replace(/\/+$/, '');
  const nb = toPosix(path.resolve(b)).replace(/\/+$/, '');
  return process.platform === 'win32' ? na.toLowerCase() === nb.toLowerCase() : na === nb;
}

function loadGitignoreMatchers(repoRoot) {
  const giPath = path.join(repoRoot, '.gitignore');
  if (!fs.existsSync(giPath)) return [];
  const lines = fs.readFileSync(giPath, 'utf8').split(/\r?\n/);
  const matchers = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const cleaned = line.replace(/^\//, '').replace(/\/+$/, '');
    if (!cleaned) continue;
    matchers.push(cleaned);
  }
  return matchers;
}

function walkRepoFiles(repoRoot) {
  const ignoreNames = new Set([...WALK_SKIP_DIRS, ...loadGitignoreMatchers(repoRoot)]);
  const files = [];

  function walk(absDir, relPrefix) {
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (WALK_SKIP_DIRS.has(entry.name) || ignoreNames.has(entry.name) || ignoreNames.has(rel)) {
        continue;
      }
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(abs, rel);
      } else if (entry.isFile()) {
        files.push(rel);
      }
    }
  }

  walk(repoRoot, '');
  return files;
}

export function getRepoFiles(repoRoot) {
  const resolved = path.resolve(repoRoot);
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: resolved,
    encoding: 'utf8',
  });
  if (top.status === 0 && top.stdout && samePath(top.stdout.trim(), resolved)) {
    const ls = spawnSync('git', ['-c', 'core.quotePath=false', 'ls-files'], {
      cwd: resolved,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    if (ls.status === 0) {
      return ls.stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .map((f) => toPosix(f));
    }
  }
  return walkRepoFiles(resolved);
}

function unquoteYaml(val) {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function parseFrontmatter(content) {
  const stripped = content.replace(/^\uFEFF/, '');
  const lines = stripped.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    return { data: {}, body: stripped, bodyStartLine: 1 };
  }
  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      endIdx = i;
      break;
    }
  }
  if (endIdx === -1) {
    return { data: {}, body: stripped, bodyStartLine: 1 };
  }

  const data = {};
  let currentKey = null;
  let blockMode = null;
  let blockSep = '\n';

  for (let i = 1; i < endIdx; i++) {
    const line = lines[i];
    if (blockMode) {
      if (line.trim() === '' || /^\s+/.test(line)) {
        const chunk = line.replace(/^\s+/, '');
        data[blockMode] = data[blockMode] ? `${data[blockMode]}${blockSep}${chunk}` : chunk;
        continue;
      }
      blockMode = null;
    }

    const listMatch = /^\s*-\s+(.+)$/.exec(line);
    if (listMatch && currentKey) {
      if (!Array.isArray(data[currentKey])) data[currentKey] = [];
      data[currentKey].push(unquoteYaml(listMatch[1]));
      continue;
    }

    const kvMatch = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (kvMatch) {
      const [, key, rawVal] = kvMatch;
      currentKey = key;
      const val = rawVal.trim();
      if (val === '|' || val === '>') {
        data[key] = '';
        blockMode = key;
        blockSep = val === '>' ? ' ' : '\n';
      } else if (val === '') {
        data[key] = [];
      } else if (val.startsWith('[') && val.endsWith(']')) {
        const inner = val.slice(1, -1).trim();
        data[key] = inner ? inner.split(',').map((s) => unquoteYaml(s)) : [];
      } else {
        data[key] = unquoteYaml(val);
      }
    }
  }

  return {
    data,
    body: lines.slice(endIdx + 1).join('\n'),
    bodyStartLine: endIdx + 2,
  };
}

function escapeRegexChar(ch) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function globToRegex(pattern) {
  const norm = toPosix(pattern).replace(/^\.\//, '');
  let regex = '^';
  let i = 0;

  while (i < norm.length) {
    const ch = norm[i];
    if (ch === '*') {
      if (norm[i + 1] === '*') {
        if (norm[i + 2] === '/') {
          regex += '(?:.*/)?';
          i += 3;
          continue;
        }
        regex += '.*';
        i += 2;
        continue;
      }
      regex += '[^/]*';
      i += 1;
    } else if (ch === '?') {
      regex += '[^/]';
      i += 1;
    } else if (ch === '{') {
      const close = norm.indexOf('}', i);
      if (close !== -1) {
        const alts = norm
          .slice(i + 1, close)
          .split(',')
          .map((alt) => alt.split('').map(escapeRegexChar).join(''));
        regex += `(?:${alts.join('|')})`;
        i = close + 1;
        continue;
      }
      regex += escapeRegexChar(ch);
      i += 1;
    } else if (ch === '[') {
      const close = norm.indexOf(']', i);
      if (close !== -1) {
        regex += norm.slice(i, close + 1);
        i = close + 1;
        continue;
      }
      regex += escapeRegexChar(ch);
      i += 1;
    } else {
      regex += escapeRegexChar(ch);
      i += 1;
    }
  }

  regex += '$';
  return new RegExp(regex);
}

export function matchesAnyGlob(relPath, patterns) {
  const p = toPosix(relPath);
  return patterns.some((pat) => globToRegex(pat).test(p));
}

export function extractBacktickRefs(content, startLine = 1) {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  const refs = [];
  let fence = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const lineNum = startLine + idx;
    const fenceMatch = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!fence) {
        fence = { char: marker[0], len: marker.length };
        continue;
      }
      if (
        marker[0] === fence.char &&
        marker.length >= fence.len &&
        /^\s{0,3}(`{3,}|~{3,})\s*$/.test(line)
      ) {
        fence = null;
        continue;
      }
    }
    if (fence) continue;

    // Strip double-backtick spans first so stray ticks inside them don't misalign single-tick spans.
    const cleaned = line.replace(/``[^`]+``/g, ' ');
    const re = /`([^`]+)`/g;
    let m;
    while ((m = re.exec(cleaned)) !== null) {
      const raw = m[1].trim();
      if (raw) refs.push({ line: lineNum, raw });
    }
  }
  return refs;
}

export function extractAtImports(content) {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  const imports = [];
  let fence = null;
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const fenceMatch = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!fence) fence = { char: marker[0], len: marker.length };
      else if (marker[0] === fence.char && marker.length >= fence.len) fence = null;
      continue;
    }
    if (fence) continue;
    const m = /^@([^\s]+)\s*$/.exec(line.trim());
    if (m) imports.push({ line: idx + 1, raw: m[1] });
  }
  return imports;
}

function getFileExtension(p) {
  const base = path.posix.basename(p);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot).toLowerCase() : '';
}

function looksLikePath(raw, repoFilesSet) {
  if (!raw || /\s/.test(raw)) return false;
  if (/^(https?:|file:|mailto:)/.test(raw)) return false;
  if (/[*?<>{}$|"'`]/.test(raw)) return false;
  if (raw.endsWith('()')) return false;

  const trimmed = raw.startsWith('@') && raw.length > 1 ? raw.slice(1) : raw;
  const target = toPosix(trimmed);
  if (target.includes('..') && !target.startsWith('../')) return false;

  // Bare extension nouns like `.ts`, `.json`, `.test.ts`, `.d.ts` (unless an actual tracked dotfile).
  if (
    target.startsWith('.') &&
    !target.includes('/') &&
    /^\.(?:[a-z0-9]+\.)*[a-z0-9]+$/i.test(target) &&
    !repoFilesSet.has(target)
  ) {
    return false;
  }

  const ext = getFileExtension(target);
  if (ext && KNOWN_FILE_EXTS.has(ext)) return true;
  if (target.endsWith('/')) {
    const stripped = target.slice(0, -1);
    return /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(stripped);
  }
  if (target.includes('/')) {
    if (ROOT_DIR_PREFIXES.some((prefix) => target.startsWith(prefix))) {
      return /^[A-Za-z0-9_./-]+$/.test(target);
    }
  }
  return false;
}

function resolvePathCandidates(ref, docPath, repoFilesSet, repoDirPrefixes, basenamesMap) {
  const docDir = path.posix.dirname(docPath);
  const cleanRef = toPosix(ref.startsWith('@') && ref.length > 1 ? ref.slice(1) : ref).replace(
    /^\.\//,
    ''
  );
  const candidates = [path.posix.normalize(cleanRef)];

  if (docDir !== '.') {
    candidates.push(path.posix.normalize(path.posix.join(docDir, cleanRef)));
    if (docDir.includes('/') && !cleanRef.startsWith('../')) {
      candidates.push(path.posix.normalize(path.posix.join(path.posix.dirname(docDir), cleanRef)));
    }
    if (docDir.startsWith('src/')) {
      candidates.push(path.posix.normalize(path.posix.join('src', cleanRef)));
    }
  }

  for (const cand of candidates) {
    if (cand.endsWith('/')) {
      const stripped = cand.slice(0, -1);
      if (repoDirPrefixes.has(stripped)) return [cand];
    } else if (repoFilesSet.has(cand) || repoDirPrefixes.has(cand)) {
      return [cand];
    }
  }

  // Bare directory name (e.g. `factions-v3/`, `agents/`) matching any tracked directory segment.
  if (cleanRef.endsWith('/') && !cleanRef.slice(0, -1).includes('/')) {
    const dirName = cleanRef.slice(0, -1);
    const dirMatches = [];
    for (const prefix of repoDirPrefixes) {
      if (prefix === dirName || prefix.endsWith(`/${dirName}`)) {
        dirMatches.push(`${prefix}/`);
      }
    }
    if (dirMatches.length > 0) return dirMatches;
  }

  // Bare filename (e.g. `storedArmies.ts`, `OpenForgeApp.tsx`) resolved against tracked basenames.
  if (!cleanRef.includes('/')) {
    const matches = basenamesMap.get(cleanRef);
    if (matches && matches.length > 0) return matches;
  }

  return [];
}

function extractSymbolCandidate(raw) {
  if (!raw || raw.startsWith('-') || raw.startsWith('.') || raw.startsWith('[')) return null;
  if (/[/*?<>{}$="'`:\\]/.test(raw)) return null;

  // Function call like `getUnitTypeView(unit)` or `main()`
  const callMatch = /^([A-Za-z_][A-Za-z0-9_]*)\([^)]*\)$/.exec(raw);
  if (callMatch) {
    const id = callMatch[1];
    return BUILTIN_SYMBOLS.has(id) ? null : id;
  }

  if (/\s/.test(raw)) return null;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(raw)) return null;
  if (BUILTIN_SYMBOLS.has(raw)) return null;

  const isCamel = /^[a-z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*$/.test(raw);
  const isPascal = /^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*$/.test(raw) && raw.length >= 4;
  const isUpperSnake = /^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/.test(raw) && raw.length >= 5;

  return isCamel || isPascal || isUpperSnake ? raw : null;
}

function buildRepoIndexes(repoRoot, repoFiles) {
  const repoFilesSet = new Set(repoFiles);
  const repoDirPrefixes = new Set();
  const basenamesMap = new Map();

  for (const f of repoFiles) {
    const parts = f.split('/');
    for (let i = 1; i < parts.length; i++) {
      repoDirPrefixes.add(parts.slice(0, i).join('/'));
    }
    const base = parts[parts.length - 1];
    if (!basenamesMap.has(base)) basenamesMap.set(base, []);
    basenamesMap.get(base).push(f);
  }

  const codeSymbols = new Set();
  const codeExts = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.mts', '.cts']);
  for (const f of repoFiles) {
    const ext = getFileExtension(f);
    const isJsonConfig = f === 'package.json' || f === 'tsconfig.json';
    if (!codeExts.has(ext) && !isJsonConfig) continue;
    const abs = path.join(repoRoot, f);
    if (!fs.existsSync(abs)) continue;
    const text = fs.readFileSync(abs, 'utf8');
    const matches = text.match(/[A-Za-z_][A-Za-z0-9_]*/g);
    if (matches) {
      for (const id of matches) codeSymbols.add(id);
    }
  }

  return { repoFilesSet, repoDirPrefixes, basenamesMap, codeSymbols };
}

export function checkRefs(repoRoot, options = {}) {
  const resolvedRoot = path.resolve(repoRoot);
  const allowList = options.allowList ?? ALLOW_REFS;
  const repoFiles = getRepoFiles(resolvedRoot);
  const { repoFilesSet, repoDirPrefixes, basenamesMap, codeSymbols } = buildRepoIndexes(
    resolvedRoot,
    repoFiles
  );

  const activeDocs = repoFiles.filter(isActiveDoc);
  const errors = [];
  const allowListed = [];

  for (const doc of activeDocs) {
    const abs = path.join(resolvedRoot, doc);
    if (!fs.existsSync(abs)) continue;
    const content = fs.readFileSync(abs, 'utf8');

    // Check CLAUDE.md @ imports
    if (path.posix.basename(doc) === 'CLAUDE.md') {
      for (const imp of extractAtImports(content)) {
        if (allowList.has(imp.raw)) {
          allowListed.push({ doc, line: imp.line, ref: `@${imp.raw}` });
          continue;
        }
        const resolved = resolvePathCandidates(
          imp.raw,
          doc,
          repoFilesSet,
          repoDirPrefixes,
          basenamesMap
        );
        if (resolved.length === 0) {
          errors.push({ doc, line: imp.line, ref: `@${imp.raw}`, kind: 'import' });
        }
      }
    }

    const refs = extractBacktickRefs(content);
    for (const { line, raw } of refs) {
      if (allowList.has(raw) || raw.startsWith(DATA_REPO_PREFIX)) {
        allowListed.push({ doc, line, ref: raw });
        continue;
      }

      if (looksLikePath(raw, repoFilesSet)) {
        const resolved = resolvePathCandidates(
          raw,
          doc,
          repoFilesSet,
          repoDirPrefixes,
          basenamesMap
        );
        if (resolved.length === 0) {
          errors.push({ doc, line, ref: raw, kind: 'path' });
        }
        continue;
      }

      const sym = extractSymbolCandidate(raw);
      if (sym) {
        if (allowList.has(sym)) {
          allowListed.push({ doc, line, ref: raw });
          continue;
        }
        if (!codeSymbols.has(sym)) {
          errors.push({ doc, line, ref: raw, kind: 'symbol' });
        }
      }
    }
  }

  return { docsChecked: activeDocs.length, errors, allowListed };
}

export function checkRules(repoRoot) {
  const resolvedRoot = path.resolve(repoRoot);
  const repoFiles = getRepoFiles(resolvedRoot);
  const { repoFilesSet, repoDirPrefixes, basenamesMap } = buildRepoIndexes(resolvedRoot, repoFiles);

  const ruleFiles = repoFiles.filter((f) => /^\.claude\/rules\/[^/]+\.md$/.test(f));
  const errors = [];
  const rules = [];

  for (const rulePath of ruleFiles) {
    const abs = path.join(resolvedRoot, rulePath);
    if (!fs.existsSync(abs)) continue;
    const content = fs.readFileSync(abs, 'utf8');
    const { data, body, bodyStartLine } = parseFrontmatter(content);

    const patterns = Array.isArray(data.paths)
      ? data.paths.map(toPosix)
      : typeof data.paths === 'string' && data.paths
        ? [toPosix(data.paths)]
        : [];

    if (patterns.length === 0) {
      errors.push({
        rule: rulePath,
        line: 1,
        kind: 'missing-paths',
        message: `${rulePath}:1 -> missing or empty paths: frontmatter`,
      });
    }

    const unmatchedGlobs = [];
    for (const pat of patterns) {
      const matched = repoFiles.filter((f) => globToRegex(pat).test(f));
      if (matched.length === 0) {
        unmatchedGlobs.push(pat);
        errors.push({
          rule: rulePath,
          line: 1,
          kind: 'unmatched-glob',
          pattern: pat,
          message: `${rulePath} -> paths: glob "${pat}" matches 0 files`,
        });
      }
    }

    const bodyRefs = extractBacktickRefs(body, bodyStartLine);
    const missingFromPaths = [];
    const seenTargets = new Set();

    for (const { line, raw } of bodyRefs) {
      if (ALLOW_REFS.has(raw)) continue;
      if (!looksLikePath(raw, repoFilesSet) || raw.endsWith('/')) continue;
      if (getFileExtension(raw) === '.md') continue;

      const resolved = resolvePathCandidates(
        raw,
        rulePath,
        repoFilesSet,
        repoDirPrefixes,
        basenamesMap
      );
      if (resolved.length === 0) continue;

      // For a bare basename matching multiple files, treat as covered if any match is in paths:
      const anyCovered = resolved.some((target) => matchesAnyGlob(target, patterns));
      if (!anyCovered) {
        const targetLabel = resolved.length === 1 ? resolved[0] : resolved.join(' | ');
        const key = `${line}:${targetLabel}`;
        if (seenTargets.has(key)) continue;
        seenTargets.add(key);
        missingFromPaths.push({ line, raw, resolved: targetLabel });
        errors.push({
          rule: rulePath,
          line,
          kind: 'missing-from-paths',
          raw,
          resolved: targetLabel,
          message: `${rulePath}:${line} -> ${targetLabel} (named as "${raw}", missing from paths:)`,
        });
      }
    }

    rules.push({
      rule: rulePath,
      patternsCount: patterns.length,
      unmatchedGlobs,
      missingFromPaths,
    });
  }

  return { rulesChecked: ruleFiles.length, rules, errors };
}

export function extractExportedSymbols(content) {
  const symbols = new Set();
  const stripped = content.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, '');

  const declRe =
    /\bexport\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|type|interface|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
  let m;
  while ((m = declRe.exec(stripped)) !== null) {
    symbols.add(m[1]);
  }

  const listRe = /\bexport\s+(?:type\s+)?\{([^}]+)\}/g;
  while ((m = listRe.exec(stripped)) !== null) {
    const items = m[1].split(',');
    for (const item of items) {
      const part = item.trim().replace(/^type\s+/, '');
      if (!part) continue;
      const asMatch = /^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/.exec(part);
      const name = asMatch ? asMatch[2] : part;
      if (name && name !== 'default' && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) {
        symbols.add(name);
      }
    }
  }

  symbols.delete('Props');
  return [...symbols].filter((s) => s.length >= 3);
}

function findFolderDocs(fileRel, repoFilesSet, repoRoot) {
  const found = [];
  let dir = path.posix.dirname(fileRel);

  while (true) {
    const claudeRel = dir === '.' ? 'CLAUDE.md' : `${dir}/CLAUDE.md`;
    const readmeRel = dir === '.' ? 'README.md' : `${dir}/README.md`;

    if (repoFilesSet.has(claudeRel)) {
      const claudeText = fs.readFileSync(path.join(repoRoot, claudeRel), 'utf8');
      const imports = extractAtImports(claudeText);
      const resolvedImports = [];
      for (const imp of imports) {
        const target =
          dir === '.'
            ? path.posix.normalize(imp.raw)
            : path.posix.normalize(path.posix.join(dir, imp.raw));
        if (repoFilesSet.has(target)) resolvedImports.push(target);
      }
      if (resolvedImports.length > 0) {
        for (const t of resolvedImports) {
          if (!found.includes(t)) found.push(t);
        }
        break;
      }
    }

    if (repoFilesSet.has(readmeRel)) {
      found.push(readmeRel);
      break;
    }

    if (dir === '.') break;
    const parent = path.posix.dirname(dir);
    dir = parent === '' ? '.' : parent;
  }

  return found;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function mapFiles(repoRoot, files) {
  const resolvedRoot = path.resolve(repoRoot);
  const repoFiles = getRepoFiles(resolvedRoot);
  const repoFilesSet = new Set(repoFiles);

  const activeDocs = repoFiles.filter(isActiveDoc);
  const docTexts = new Map();
  for (const d of activeDocs) {
    const abs = path.join(resolvedRoot, d);
    if (fs.existsSync(abs)) docTexts.set(d, fs.readFileSync(abs, 'utf8'));
  }

  const ruleDefs = [];
  for (const r of repoFiles.filter((f) => /^\.claude\/rules\/[^/]+\.md$/.test(f))) {
    const text = docTexts.get(r) ?? fs.readFileSync(path.join(resolvedRoot, r), 'utf8');
    const { data } = parseFrontmatter(text);
    const patterns = Array.isArray(data.paths)
      ? data.paths.map(toPosix)
      : typeof data.paths === 'string' && data.paths
        ? [toPosix(data.paths)]
        : [];
    ruleDefs.push({ rule: r, patterns });
  }

  const results = [];
  for (const rawFile of files) {
    const file = normalizeRepoRel(rawFile, resolvedRoot);
    const absFile = path.join(resolvedRoot, file);
    const exists = repoFilesSet.has(file) || fs.existsSync(absFile);

    const folderDocs = findFolderDocs(file, repoFilesSet, resolvedRoot);
    const rules = ruleDefs.filter((r) => matchesAnyGlob(file, r.patterns)).map((r) => r.rule);

    const skillDocs = [];
    const skillMatch = /^\.claude\/skills\/([^/]+)\//.exec(file);
    if (skillMatch) {
      const skillDoc = `.claude/skills/${skillMatch[1]}/SKILL.md`;
      if (repoFilesSet.has(skillDoc)) skillDocs.push(skillDoc);
    }

    const coveredSet = new Set([...folderDocs, ...rules, ...skillDocs]);
    const basename = path.posix.basename(file);
    const baseRe = new RegExp(`(?<![A-Za-z0-9_.-])${escapeRegExp(basename)}(?![A-Za-z0-9_])`);

    let exportsList = [];
    if (fs.existsSync(absFile) && fs.statSync(absFile).isFile()) {
      exportsList = extractExportedSymbols(fs.readFileSync(absFile, 'utf8'));
    }
    const symbolRes = exportsList.map((sym) => ({
      sym,
      re: new RegExp(`\\b${escapeRegExp(sym)}\\b`),
    }));

    const otherDocs = [];
    for (const d of activeDocs) {
      if (d === file || coveredSet.has(d)) continue;
      const text = docTexts.get(d);
      if (!text) continue;
      const reasons = [];
      if (baseRe.test(text)) reasons.push(basename);
      for (const { sym, re } of symbolRes) {
        if (re.test(text)) reasons.push(sym);
      }
      if (reasons.length > 0) {
        otherDocs.push({ doc: d, matched: reasons });
      }
    }

    results.push({ file, exists, folderDocs, rules, skillDocs, otherDocs });
  }

  return results;
}

export function checkSizes(repoRoot) {
  const resolvedRoot = path.resolve(repoRoot);
  const repoFiles = getRepoFiles(resolvedRoot);
  const activeDocs = repoFiles.filter(isActiveDoc);

  const docs = [];
  for (const doc of activeDocs) {
    const abs = path.join(resolvedRoot, doc);
    if (!fs.existsSync(abs)) continue;
    const lines = countLines(fs.readFileSync(abs, 'utf8'));

    let target = null;
    if (doc === 'AGENTS.md' || doc === '.agents/AGENTS.md') {
      target = SIZE_TARGETS.agents;
    } else if (path.posix.basename(doc) === 'README.md') {
      target = SIZE_TARGETS.readme;
    } else if (/^\.claude\/rules\/[^/]+\.md$/.test(doc)) {
      target = SIZE_TARGETS.rule;
    }

    const status = target === null ? 'info' : lines <= target ? 'ok' : 'over-target';
    docs.push({ doc, lines, target, status });
  }

  const checked = [];
  for (const doc of repoFiles.filter((f) => f.endsWith('.md'))) {
    const limit = byteLimitFor(resolvedRoot, doc);
    const abs = path.join(resolvedRoot, doc);
    if (limit === null || !fs.existsSync(abs)) continue;
    checked.push({ doc, bytes: countBytes(fs.readFileSync(abs, 'utf8')), limit });
  }
  const over = checked.filter((d) => d.bytes > d.limit);

  const claudeSkills = new Map();
  const agentStubs = new Map();
  for (const f of repoFiles) {
    const cm = /^\.claude\/skills\/([^/]+)\/SKILL\.md$/.exec(f);
    if (cm) claudeSkills.set(cm[1], f);
    const am = /^\.agents\/skills\/([^/]+)\/SKILL\.md$/.exec(f);
    if (am) agentStubs.set(am[1], f);
  }

  const issues = [];
  const allSkillNames = new Set([...claudeSkills.keys(), ...agentStubs.keys()]);
  const skills = [];

  for (const name of [...allSkillNames].sort()) {
    const cPath = claudeSkills.get(name) ?? null;
    const aPath = agentStubs.get(name) ?? null;

    if (!aPath) {
      issues.push({
        skill: name,
        kind: 'missing-stub',
        message: `${cPath}: missing stub .agents/skills/${name}/SKILL.md`,
      });
      skills.push({ skill: name, ok: false, reason: 'missing stub' });
      continue;
    }
    if (!cPath) {
      issues.push({
        skill: name,
        kind: 'orphaned-stub',
        message: `${aPath}: orphaned stub without .claude/skills/${name}/SKILL.md`,
      });
      skills.push({ skill: name, ok: false, reason: 'orphaned stub' });
      continue;
    }

    const cFm = parseFrontmatter(fs.readFileSync(path.join(resolvedRoot, cPath), 'utf8')).data;
    const aFm = parseFrontmatter(fs.readFileSync(path.join(resolvedRoot, aPath), 'utf8')).data;
    const mismatches = [];
    if (cFm.name !== aFm.name) {
      mismatches.push(`name (${JSON.stringify(cFm.name)} vs ${JSON.stringify(aFm.name)})`);
    }
    if (cFm.description !== aFm.description) {
      mismatches.push('description differs');
    }

    if (mismatches.length > 0) {
      issues.push({
        skill: name,
        kind: 'metadata-mismatch',
        message: `${name}: stub parity mismatch in ${mismatches.join(', ')}`,
      });
      skills.push({ skill: name, ok: false, reason: mismatches.join(', ') });
    } else {
      skills.push({ skill: name, ok: true });
    }
  }

  return {
    docs,
    limits: { checked, over, ok: over.length === 0 },
    parity: {
      checked: allSkillNames.size,
      ok: issues.length === 0,
      skills,
      issues,
    },
  };
}

export function formatRefsReport(res) {
  const lines = [`Checked ${res.docsChecked} active doc(s).`];
  if (res.allowListed.length > 0) {
    lines.push(`Allow-listed historical/example ref(s) skipped: ${res.allowListed.length}`);
  }
  if (res.errors.length === 0) {
    lines.push('No broken references found.');
  } else {
    lines.push(`Found ${res.errors.length} broken reference(s):`);
    for (const e of res.errors) {
      lines.push(`  [${e.kind}] ${e.doc}:${e.line} -> ${e.ref}`);
    }
  }
  return lines.join('\n');
}

export function formatRulesReport(res) {
  const lines = [`Checked ${res.rulesChecked} rule file(s).`];
  if (res.errors.length === 0) {
    lines.push('All rules paths: globs match tracked files and cover named files.');
  } else {
    lines.push(`Found ${res.errors.length} rule issue(s):`);
    for (const e of res.errors) {
      lines.push(`  [${e.kind}] ${e.message}`);
    }
  }
  return lines.join('\n');
}

export function formatMapReport(results) {
  const lines = [];
  for (const r of results) {
    lines.push(`${r.file}${r.exists ? '' : ' (not found in repo)'}`);
    lines.push(`  Folder README: ${r.folderDocs.length ? r.folderDocs.join(', ') : '(none)'}`);
    lines.push(`  Rules:         ${r.rules.length ? r.rules.join(', ') : '(none)'}`);
    if (r.skillDocs.length) {
      lines.push(`  Skill doc:     ${r.skillDocs.join(', ')}`);
    }
    if (r.otherDocs.length) {
      lines.push('  Other mentions:');
      for (const m of r.otherDocs) {
        const preview = m.matched.slice(0, 5).join(', ') + (m.matched.length > 5 ? ', ...' : '');
        lines.push(`    - ${m.doc} (${preview})`);
      }
    } else {
      lines.push('  Other mentions: (none)');
    }
  }
  return lines.join('\n');
}

export function formatSizesReport(res) {
  const lines = [
    'Doc sizes (targets: AGENTS.md <= 200, README.md <= 120, rule <= 40; informational):',
  ];
  const targeted = res.docs.filter((d) => d.target !== null);
  const other = res.docs.filter((d) => d.target === null);

  for (const d of targeted) {
    const tag = d.status === 'ok' ? 'OK' : 'OVER (info)';
    lines.push(
      `  ${tag.padEnd(11)} ${String(d.lines).padStart(4)} / ${String(d.target).padEnd(3)}  ${d.doc}`
    );
  }
  lines.push(`Other active docs (${other.length}):`);
  for (const d of other) {
    lines.push(`  INFO        ${String(d.lines).padStart(4)}        ${d.doc}`);
  }

  lines.push('');
  lines.push(
    `Byte limits (UTF-8, CRLF counted as LF), ${res.limits.checked.length} doc(s) checked:`
  );
  if (res.limits.ok) {
    lines.push('  OK: every doc is within its limit.');
  } else {
    for (const d of res.limits.over) {
      lines.push(`  FAIL: ${d.doc}: ${d.bytes} bytes, limit ${d.limit}`);
    }
  }

  lines.push('');
  lines.push(
    `Skill stub parity (.claude/skills vs .agents/skills, ${res.parity.checked} skill(s)):`
  );
  if (res.parity.ok) {
    lines.push('  OK: all skills and stubs match on name and description.');
  } else {
    for (const issue of res.parity.issues) {
      lines.push(`  FAIL: ${issue.message}`);
    }
  }
  return lines.join('\n');
}

export function parseArgs(argv) {
  const opts = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--repo') {
      if (i + 1 >= argv.length) throw new Error('Option --repo needs a value');
      opts.repo = argv[++i];
    } else if (arg.startsWith('--repo=')) {
      opts.repo = arg.slice('--repo='.length);
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      pos.push(arg);
    }
  }
  return { opts, pos };
}

export function runCli(
  argv,
  io = { out: (s) => process.stdout.write(`${s}\n`), err: (s) => process.stderr.write(`${s}\n`) }
) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (e) {
    io.err(`ERROR: ${e.message}`);
    return 1;
  }

  const { opts, pos } = parsed;
  const sub = pos[0];
  if (opts.help || !sub || sub === 'help') {
    io.out(USAGE.trimEnd());
    return 0;
  }

  const repoRoot = path.resolve(opts.repo || process.cwd());
  if (!fs.existsSync(repoRoot)) {
    io.err(`ERROR: Repo path does not exist: ${repoRoot}`);
    return 1;
  }

  switch (sub) {
    case 'refs': {
      const res = checkRefs(repoRoot);
      io.out(formatRefsReport(res));
      return res.errors.length === 0 ? 0 : 1;
    }
    case 'rules': {
      const res = checkRules(repoRoot);
      io.out(formatRulesReport(res));
      return res.errors.length === 0 ? 0 : 1;
    }
    case 'map': {
      const files = pos.slice(1);
      if (files.length === 0) {
        io.err('ERROR: map needs at least one file path');
        return 1;
      }
      const res = mapFiles(repoRoot, files);
      io.out(formatMapReport(res));
      return 0;
    }
    case 'sizes': {
      const res = checkSizes(repoRoot);
      io.out(formatSizesReport(res));
      return res.parity.ok && res.limits.ok ? 0 : 1;
    }
    default:
      io.err(`ERROR: Unknown subcommand "${sub}".\n\n${USAGE.trimEnd()}`);
      return 1;
  }
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return samePath(fileURLToPath(import.meta.url), process.argv[1]);
  } catch {
    return false;
  }
})();

if (isMain) {
  process.exitCode = runCli(process.argv.slice(2));
}
