// OpenForge QA helpers. Paste verbatim into mcp__Claude_Browser__javascript_tool.
// Installs window.__qa. Safe to paste twice (second paste is a no-op).
// window.__qa is lost on reload; sessionStorage (the snapshot) survives it.
(() => {
  if (window.__qa && window.__qa._installed) return 'already installed';

  const SNAP_KEY = '__qa_snapshot';
  const ARMIES_KEY = 'armies-v2';
  const THEME_KEY = 'theme'; // never written, removed or compared by restore(); reported only
  const proto = Storage.prototype;
  const origSetItem = proto.setItem; // pristine reference, taken before any stub
  const origCreateObjectURL = URL.createObjectURL;
  const origAnchorClick = HTMLAnchorElement.prototype.click;
  const origError = console.error;
  const origWarn = console.warn;

  const qa = { _installed: true, downloads: [], _console: [], _blobs: new Map() };

  const dump = () => {
    const o = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      o[k] = localStorage.getItem(k);
    }
    return o;
  };
  const rawSet = (k, v) => origSetItem.call(localStorage, k, v);

  // ---- storage snapshot / restore -------------------------------------------------
  // Stored as {at: epochMs, data: {key: value}}. Reads a legacy bare dump too (at: null).
  const parseSnap = (raw) => {
    const o = JSON.parse(raw);
    return o && typeof o.at === 'number' && o.data && typeof o.data === 'object' ? o : { at: null, data: o };
  };
  // Call first. A second call keeps the earlier snapshot unless force=true,
  // and reports its age in seconds so a snapshot left by an earlier run can be spotted.
  qa.snapshot = (force) => {
    const raw = sessionStorage.getItem(SNAP_KEY);
    if (raw && !force) {
      const s = parseSnap(raw);
      return {
        kept: 'existing snapshot',
        keys: Object.keys(s.data),
        savedAt: s.at ? new Date(s.at).toISOString() : 'unknown',
        ageSeconds: s.at ? Math.round((Date.now() - s.at) / 1000) : null,
      };
    }
    const d = dump();
    const at = Date.now();
    sessionStorage.setItem(SNAP_KEY, JSON.stringify({ at, data: d }));
    return { saved: Object.keys(d), chars: JSON.stringify(d).length, savedAt: new Date(at).toISOString() };
  };

  // Puts localStorage back exactly, except theme: restore() never writes, removes or
  // compares theme, it only reports it. byteEqual covers every other key.
  // Does not clear the snapshot, so it can be re-run; pass clear=true at the very end.
  qa.restore = (clear) => {
    const raw = sessionStorage.getItem(SNAP_KEY);
    if (!raw) return { error: 'no snapshot' };
    const snap = parseSnap(raw).data;
    const themeSnap = Object.prototype.hasOwnProperty.call(snap, THEME_KEY) ? snap[THEME_KEY] : null;
    const themeBefore = localStorage.getItem(THEME_KEY);
    const removed = [];
    Object.keys(dump()).forEach((k) => {
      if (k !== THEME_KEY && !(k in snap)) {
        localStorage.removeItem(k);
        removed.push(k);
      }
    });
    Object.keys(snap).forEach((k) => {
      if (k !== THEME_KEY && localStorage.getItem(k) !== snap[k]) rawSet(k, snap[k]);
    });
    const now = dump();
    const differing = Object.keys(snap).filter((k) => k !== THEME_KEY && now[k] !== snap[k]);
    const extra = Object.keys(now).filter((k) => k !== THEME_KEY && !(k in snap));
    if (clear) sessionStorage.removeItem(SNAP_KEY);
    return {
      byteEqual: differing.length === 0 && extra.length === 0,
      differing,
      extra,
      removed,
      keys: Object.keys(snap),
      theme: themeBefore === themeSnap ? 'unchanged' : 'differs from snapshot (left as is)',
    };
  };

  // ---- armies ---------------------------------------------------------------------
  // seed(envelope object | raw string). Reload afterwards (and re-paste this file).
  // Envelope: {schemaVersion: 6, armies: [StoredArmy]}, each army with its `edition`
  // (src/types/storedArmy.ts); 1 to 5 still load.
  qa.seed = (v) => {
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    rawSet(ARMIES_KEY, s);
    return { chars: s.length };
  };
  qa.read = () => {
    const raw = localStorage.getItem(ARMIES_KEY);
    if (raw === null) return { schemaVersion: null, armies: null, chars: 0 };
    try {
      const { schemaVersion = null, armies = null } = JSON.parse(raw) || {};
      return { schemaVersion, armies, chars: raw.length };
    } catch (e) {
      return { schemaVersion: null, armies: null, chars: raw.length, parseError: String(e), raw: raw.slice(0, 200) };
    }
  };
  qa.listBackups = () =>
    Object.keys(dump())
      .filter((k) => k.startsWith('armies-unreadable-backup'))
      .map((k) => ({ key: k, chars: localStorage.getItem(k).length }));

  // ---- DOM ------------------------------------------------------------------------
  // Returns null on success, or an error string when el has no native value setter
  // (null, or a non-input element).
  const setNative = (el, value) => {
    const p = el && typeof el === 'object' ? Object.getPrototypeOf(el) : null;
    const desc = p ? Object.getOwnPropertyDescriptor(p, 'value') : undefined;
    if (!desc || !desc.set) return 'no input element';
    desc.set.call(el, value);
    return null;
  };
  // Works for input and textarea. React only sees native-setter + events.
  qa.setInput = (el, value) => {
    const err = setNative(el, value);
    if (err) return { error: err };
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return el.value;
  };
  qa.setSelect = (el, value) => {
    const err = setNative(el, value);
    if (err) return { error: err };
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return el.value;
  };
  // Smallest element whose visible text matches (exact first, then substring).
  qa.byText = (text, selector) => {
    const els = [...document.querySelectorAll(selector || 'button, a, [role=button], label, h1, h2, h3, span, div, p')];
    const t = (e) => (e.innerText || e.textContent || '').trim();
    const exact = els.filter((e) => t(e) === text);
    if (exact.length) return exact[exact.length - 1];
    const part = els.filter((e) => t(e).includes(text));
    // innermost match: one containing no other match
    return part.find((e) => !part.some((o) => o !== e && e.contains(o))) || null;
  };
  // Simulates choosing a file in <input type=file>. content may be '' (empty file).
  qa.pickFile = (input, { name = 'army.json', content = '', type = 'application/json' } = {}) => {
    if (!input || input.tagName !== 'INPUT' || input.type !== 'file') return { error: 'no input element' };
    const file = new File([content], name, { type });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { name, size: file.size };
  };
  qa.waitFor = async (predicate, timeoutMs = 3000) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      try {
        const r = predicate();
        if (r) return r;
      } catch (e) {
        /* keep waiting */
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  };

  // ---- download capture -----------------------------------------------------------
  // Records <a download> saves into __qa.downloads: {filename, type, text, size}.
  // text fills in asynchronously: await __qa.waitFor(() => __qa.downloads[0]?.text != null).
  qa.captureDownloads = () => {
    if (qa._dl) return 'already capturing';
    qa._dl = true;
    qa.downloads.length = 0; // a new capture starts empty; releaseDownloads() keeps the list readable
    URL.createObjectURL = function (obj) {
      const url = origCreateObjectURL.call(URL, obj);
      qa._blobs.set(url, obj);
      return url;
    };
    HTMLAnchorElement.prototype.click = function () {
      if (this.hasAttribute('download')) {
        const blob = qa._blobs.get(this.href);
        const rec = { filename: this.getAttribute('download'), type: blob ? blob.type : null, size: blob ? blob.size : null, text: null };
        qa.downloads.push(rec);
        if (blob) blob.text().then((t) => (rec.text = t));
        else rec.text = '(no blob: href was ' + this.href + ')';
        return; // no file written
      }
      return origAnchorClick.apply(this, arguments);
    };
    return 'capturing';
  };
  qa.releaseDownloads = () => {
    URL.createObjectURL = origCreateObjectURL;
    HTMLAnchorElement.prototype.click = origAnchorClick;
    qa._dl = false;
    qa._blobs.clear();
    return { recorded: qa.downloads.length };
  };

  // ---- storage-full simulation ----------------------------------------------------
  // setItem throws QuotaExceededError for listed keys (all keys if none given).
  qa.stubQuota = ({ keys } = {}) => {
    const list = keys && keys.length ? keys : null;
    proto.setItem = function (k, v) {
      if (this === localStorage && (!list || list.includes(k))) {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }
      return origSetItem.call(this, k, v);
    };
    return { stubbed: list || 'all keys' };
  };
  qa.unstubQuota = () => {
    proto.setItem = origSetItem;
    return 'restored';
  };

  // ---- console capture ------------------------------------------------------------
  qa.captureConsole = () => {
    if (qa._cc) return 'already capturing';
    qa._cc = true;
    const wrap = (level, orig) =>
      function () {
        qa._console.push({ level, msg: [...arguments].map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch (e) { return String(a); } })())).join(' ') });
        return orig.apply(console, arguments);
      };
    console.error = wrap('error', origError);
    console.warn = wrap('warn', origWarn);
    return 'capturing';
  };
  qa.consoleLog = (clear) => {
    const out = qa._console.slice();
    if (clear) qa._console.length = 0;
    return out;
  };
  qa.releaseConsole = () => {
    console.error = origError;
    console.warn = origWarn;
    qa._cc = false;
    return 'restored';
  };

  // ---- another tab ----------------------------------------------------------------
  // Writes storage (value null removes) and fires a StorageEvent, like a second tab.
  qa.otherTabWrite = (key, value) => {
    const oldValue = localStorage.getItem(key);
    const nv = value === null || value === undefined ? null : typeof value === 'string' ? value : JSON.stringify(value);
    if (nv === null) localStorage.removeItem(key);
    else rawSet(key, nv);
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: nv, storageArea: localStorage, url: location.href }));
    return { key, chars: nv ? nv.length : 0 };
  };

  // Release every stub in one go.
  qa.releaseAll = () => ({ downloads: qa.releaseDownloads(), quota: qa.unstubQuota(), console: qa.releaseConsole() });

  window.__qa = qa;
  return 'installed';
})();
