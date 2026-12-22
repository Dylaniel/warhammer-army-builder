---
name: qa-browser-harness
description: Browser QA of the OpenForge app with the built-in browser. A tested helper script for setup, localStorage snapshot/restore and seeding, simulated file picks, download capture, storage-full (quota) simulation, other-tab writes, console capture and cleanup.
user-invocable: false
---

# QA browser harness

Use with [`.agents/RUNBOOK.md`](../../../.agents/RUNBOOK.md) (general quirks: hidden pane, React inputs, shared runtime, no `npm run build` while the dev server runs). This skill adds one tested helper file so you don't rebuild these techniques.

Helper: `${CLAUDE_SKILL_DIR}/helpers.js`. If that variable isn't filled in, the folder is `.claude/skills/qa-browser-harness/` in the main checkout. Read the file, then pass its text verbatim to `mcp__Claude_Browser__javascript_tool` (`action: "javascript_exec"`). Pasting twice is harmless (returns `already installed`).

## Setup

1. `preview_start` with `{name: "openforge-dev"}` (reuses a running server), then `tabs_context`.
2. Park every other app tab on `http://localhost:3000/__none`. A second app instance reacts to storage events and rewrites storage mid-test.
3. `navigate` to `http://localhost:3000`, paste `helpers.js`, then call `__qa.snapshot()` FIRST, before seeding anything. A second `snapshot()` keeps the earlier one and returns its `savedAt` and `ageSeconds`. If the snapshot predates your run (it was left by an earlier run), call `snapshot(true)` to overwrite it.
4. After every reload or navigation, re-paste `helpers.js`: `sessionStorage` (the snapshot) survives a reload, `window.__qa` and all stubs don't.

## Reading and acting

- The pane is often hidden, so screenshots can time out. When they work, wait about 200 ms after a click or a theme change: colours fade, and a shot taken mid-fade looks like a bug. Do the action and read `document.body.innerText` in the same `javascript_tool` call. `read_page` / `get_page_text` can be stale.
- Leave a render between clicks when testing a disabled boundary: `await new Promise(r => setTimeout(r, 100))`.
- Reads that depend on async work: `await __qa.waitFor(() => document.body.innerText.includes('...'), 3000)`.

## Helpers (all on `window.__qa`)

| Call | Does |
|---|---|
| `snapshot(force?)` / `restore(clear?)` | Save all localStorage to sessionStorage; put it back exactly, removing keys added since (backups, future keys). `restore` never writes, removes or compares `theme`. It reports `theme` as `'unchanged'` or `'differs from snapshot (left as is)'`. Returns `{byteEqual (every key except theme), differing, extra, removed, theme}`. |
| `seed(envelopeOrString)` | Writes `armies-v2`. Reload after. Pass `{schemaVersion: 6, armies: [...]}`, each army a `StoredArmy` (`src/types/storedArmy.ts`: `edition` is `"10th"` or `"11th"`; units are references `{instanceId, datasheetId, name, ...}`, not full datasheets; `roster` only for a unit that is not from the army's faction or chapter). Versions 1 to 5 have no `edition` (they are 10th) and 1 to 4 name every roster; they still load, and the app rewrites them as 6. A bare array is unreadable data to the app. Pass a raw string to test corrupt data. |
| `read()` / `listBackups()` | `{schemaVersion, armies, chars}` parsed from `armies-v2`; `armies-unreadable-backup*` keys with sizes. |
| `setInput(el, v)` / `setSelect(el, v)` | Native setter plus `input`/`change`, so React sees it. |
| `byText(text, selector?)` | Element by visible text (exact, else innermost substring). |
| `pickFile(input, {name, content, type})` | Simulates a file pick on `#importJsonFile`. `content: ''` gives an empty file. |
| `captureDownloads()` / `releaseDownloads()` | `<a download>` saves go to `__qa.downloads` as `{filename, type, size, text}` and no file is written. `text` fills in asynchronously, so `waitFor(() => __qa.downloads[0]?.text != null)`. |
| `stubQuota({keys})` / `unstubQuota()` | `localStorage.setItem` throws `QuotaExceededError` for those keys (all keys if omitted). Original method kept pristine. |
| `captureConsole()` / `consoleLog(clear?)` / `releaseConsole()` | Buffer `console.error` and `console.warn`. |
| `otherTabWrite(key, value)` | Writes storage (`null` removes) and fires a `StorageEvent`, as another tab would. The "changed in another tab" notice only shows while an army view is open. |
| `waitFor(pred, ms)` | Async poll; returns the truthy value or `false`. |
| `releaseAll()` | Releases downloads, quota and console stubs. |

## Blocked storage

A browser that refuses storage throws on reading `localStorage`, which `stubQuota` can't imitate because the app reads it as it starts. Run the app in a same-origin frame and block the frame's storage before its first script (tried 2026-12-21). From `http://localhost:3000/__none`:

```js
document.body.innerHTML = '';
const f = document.createElement('iframe');
f.id = 'f'; f.style = 'position:fixed;left:0;top:0;width:430px;height:760px;border:0;z-index:9999'; f.src = '/';
document.body.appendChild(f);
const first = f.contentWindow.document, mc = new MessageChannel(), t0 = performance.now();
const blockedInTime = await new Promise((res) => {
  mc.port1.onmessage = () => {
    const w = f.contentWindow;
    if (w.document !== first && w.location.href.startsWith('http')) {
      const scripts = w.document.scripts.length;
      Object.defineProperty(w, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
      return res(scripts === 0);
    }
    if (performance.now() - t0 > 8000) return res(false);
    mc.port2.postMessage(0);
  };
  mc.port2.postMessage(0);
});
blockedInTime; // must be true, else reload and try again
```

Then read and click through `f.contentDocument`. The outer page's real storage must stay byte-equal. A `sandbox` frame without `allow-same-origin` shows blank in the pane, so don't use one.

## Switching 11th edition on, in the page only

Until 11.60 the 11th edition is empty and can't be chosen. To test its flows without touching a file (tried 2026-12-21, dev server only), run this once the app has loaded:

```js
let req; window.webpackChunk_N_E.push([[Symbol('qa')], {}, (r) => { req = r; }]);
const R = req('(app-pages-browser)/./src/editions/registry.ts');
const t = R.getEdition('10th'), e = R.getEdition('11th');
Object.assign(e, { selectable: true, factions: t.factions, subFactions: t.subFactions, detachments: t.detachments,
  chapterOverlays: t.chapterOverlays, genericUnits: [], importFactionFile: t.importFactionFile });
```

It borrows 10th's faction files, so 11th armies can be created, filled and priced. The screen shows it at the next render (open and close Create Army), and a reload undoes it. An 11th army already loaded as placeholders gets its units after `otherTabWrite`, not after a reload.

## Cleanup checklist

1. `__qa.releaseAll()` (stubs are in-page and also vanish on reload).
2. `__qa.restore(true)`, check `byteEqual: true`. Check `theme: 'unchanged'` too. If it says `'differs from snapshot (left as is)'`, `restore()` did not touch it, so set the theme back yourself or report it. If the app rewrote storage after, reload, re-paste, `restore()` again, and report it.
3. Navigate parked tabs back to `http://localhost:3000`.
4. Leave the dev server running (no `preview_stop`).
5. Say in your report whether the runtime was shared with other agents.
