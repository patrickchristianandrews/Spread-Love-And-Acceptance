// Finds the engine programs (llama-server and sd) and downloads extra builds on demand.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const store = require('./store');
const { ENGINES, pickAssets } = require('../shared/engine-spec');

let electron = null;
if (process.versions.electron) { try { electron = require('electron'); } catch {} }

const APP_ROOT = path.join(__dirname, '..', '..');

function bundledDir() {
  if (electron?.app?.isPackaged) return path.join(process.resourcesPath, 'engine');
  return path.join(APP_ROOT, 'engine');
}
const runtimeDir = () => store.dir('engines');

function findFile(root, names, depth = 4) {
  if (!fs.existsSync(root) || depth < 0) return null;
  for (const n of names) {
    const p = path.join(root, n);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const hit = findFile(path.join(root, entry.name), names, depth - 1);
      if (hit) return hit;
    }
  }
  return null;
}

// Every installed build of an engine: { variant, label, bin, source }
function installed(kind) {
  const spec = ENGINES[kind];
  const list = [];
  const env = { llama: process.env.QS_LLAMA_SERVER, sd: process.env.QS_SD_BIN, whisper: process.env.QS_WHISPER_BIN }[kind];
  if (env && fs.existsSync(env)) list.push({ variant: 'custom', label: 'Custom (environment)', bin: env, source: 'env' });
  const variants = spec.variants[process.platform] || {};
  for (const [variant, v] of Object.entries(variants)) {
    const bin = findFile(path.join(runtimeDir(), `${kind}-${variant}`), spec.binaries);
    if (bin) list.push({ variant, label: v.label, bin, source: 'downloaded' });
  }
  const bundled = findFile(path.join(bundledDir(), kind), spec.binaries);
  if (bundled) {
    const variant = spec.bundled[process.platform] || 'bundled';
    list.push({ variant, label: `${variants[variant]?.label || 'Bundled'} (included)`, bin: bundled, source: 'bundled' });
  }
  return list;
}

// The build to use: the user's choice, else CUDA on NVIDIA, else what's included.
function resolve(kind, hw) {
  const list = installed(kind);
  if (!list.length) return null;
  const choice = store.config().engine?.[kind] || 'auto';
  if (choice !== 'auto') {
    const hit = list.find((e) => e.variant === choice);
    if (hit) return hit;
  }
  if (hw?.nvidia) {
    const cuda = list.find((e) => e.variant === 'cuda');
    if (cuda) return cuda;
    // On the newest NVIDIA cards (RTX 50-series / Blackwell) the general-purpose Vulkan engine can
    // crash the graphics driver and reboot the PC even just by initialising. Until CUDA is installed,
    // prefer a plain CPU engine if one is present — slower, but it cannot take the machine down.
    if (hw.blackwell) { const cpu = list.find((e) => e.variant === 'cpu'); if (cpu) return cpu; }
  }
  return list.find((e) => e.source === 'env') || list.find((e) => e.source === 'bundled') || list[0];
}

function available(kind) {
  const variants = ENGINES[kind].variants[process.platform] || {};
  return Object.entries(variants).map(([variant, v]) => ({ variant, label: v.label, nvidiaOnly: Boolean(v.nvidiaOnly) }));
}

const downloads = new Map();

// The newest release that actually contains the build we need. ("latest" alone isn't enough:
// llama.cpp tags version markers with no binaries, and publishes builds as numbered releases.)
async function findRelease(repo, variant, token) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Quicksilver', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  let seen = [];
  for (let page = 1; page <= 3; page++) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=30&page=${page}`, { headers });
    if (!res.ok) throw new Error(`Could not check ${repo} releases (HTTP ${res.status}).`);
    const list = await res.json();
    for (const release of list) {
      if (release.draft) continue;
      if (!seen.length && release.assets?.length > 1) seen = release.assets.map((a) => a.name);
      try { return { release, assets: pickAssets(release.assets || [], variant) }; } catch { /* no match in this one */ }
    }
    if (list.length < 30) break;
  }
  throw new Error(`No recent ${repo} release has a ${variant.label} build. Newest files: ${seen.slice(0, 40).join(', ')}`);
}

// A connection that stops sending data (it happens on long downloads) is given up after
// STALL_MS instead of waiting forever, so the caller can try again.
const STALL_MS = 90 * 1000;
function stallGuard(signal) {
  const ac = new AbortController();
  if (signal) { if (signal.aborted) ac.abort(); else signal.addEventListener('abort', () => ac.abort(), { once: true }); }
  let timer = null;
  const poke = () => { clearTimeout(timer); timer = setTimeout(() => { ac.stalled = true; ac.abort(); }, STALL_MS); timer.unref?.(); };
  poke();
  return { signal: ac.signal, poke, done: () => clearTimeout(timer), stalled: () => Boolean(ac.stalled) };
}
// Writing a download to disk. A write error (most often a full disk) is remembered on the stream
// and turned into a clear message; without this the loop would wait for ever for the disk to
// "catch up" and the download could never be cancelled.
function openForWrite(file, flags = 'w') {
  const out = fs.createWriteStream(file, { flags });
  out.on('error', (e) => { out.writeError = e; });
  return out;
}
function writeChunk(out, chunk) {
  if (out.writeError) return Promise.reject(out.writeError);
  if (out.write(chunk)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const ok = () => { out.off('error', bad); resolve(); };
    const bad = (e) => { out.off('drain', ok); reject(e); };
    out.once('drain', ok); out.once('error', bad);
  });
}
const closeWrite = (out) => new Promise((r) => { if (out.destroyed || out.writeError) r(); else out.end(() => r()); });
const diskError = (e) => new Error(e?.code === 'ENOSPC' ? 'the disk is full. Free some space, then start it again: it carries on where it stopped' : `the file couldn't be written (${e?.code || e?.message || e}). Start it again to carry on`);

// Downloads go through Chromium's network stack (Electron's net) when we're in the app, not Node's
// own http/https. Node ignores the Windows system proxy and the system certificate store, so on a
// PC behind a proxy or security software that inspects TLS, every request fails ("fetch failed")
// even though the browser — which uses exactly this stack — works fine. net follows redirects,
// honours the system proxy and trusts the OS certificates, and streams with back-pressure. Tests
// run under plain Node (no Electron), so they fall through to the Node path below.
function electronGet(url, { headers = {}, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { const e = new Error('This operation was aborted'); e.name = 'AbortError'; reject(e); return; }
    const req = electron.net.request({ url, method: 'GET', redirect: 'follow' });
    req.setHeader('User-Agent', 'Quicksilver');
    for (const [k, v] of Object.entries(headers)) { if (v != null) req.setHeader(k, String(v)); }
    const onAbort = () => { try { req.abort(); } catch {} const e = new Error('This operation was aborted'); e.name = 'AbortError'; reject(e); };
    req.on('response', (res) => {
      const code = res.statusCode || 0;
      const cancel = () => { try { req.abort(); } catch {} };
      signal?.addEventListener('abort', () => { try { req.abort(); } catch {} const e = new Error('This operation was aborted'); e.name = 'AbortError'; res.emit('error', e); }, { once: true });
      resolve({ status: code, ok: code >= 200 && code < 300, headers: { get: (k) => { const v = res.headers[String(k).toLowerCase()]; return v == null ? null : String(Array.isArray(v) ? v[0] : v); } }, body: res, cancel });
    });
    req.on('error', reject);
    req.on('abort', () => { const e = new Error('This operation was aborted'); e.name = 'AbortError'; reject(e); });
    signal?.addEventListener('abort', onAbort, { once: true });
    req.end();
  });
}

// Big downloads go through Node's own http/https streams, not fetch(): under heavy back-pressure
// (a slow disk while gigabytes arrive) fetch's parser can hit an internal assertion when the
// connection closes, which throws outside any try/catch and kills the whole process. A plain
// response stream pauses and resumes safely. Redirects are followed (Hugging Face sends files
// from its CDN), and the Authorization header is not sent on to another host.
function httpGet(url, opts = {}, hops = 0) {
  // In the app, use Chromium's stack (system proxy + certificates). net follows redirects itself,
  // and strips Authorization across origins, so the manual hop handling below isn't needed there.
  if (electron?.net && hops === 0) { try { return electronGet(url, opts); } catch { /* fall back to Node */ } }
  const { headers = {}, signal } = opts;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { const e = new Error('This operation was aborted'); e.name = 'AbortError'; reject(e); return; }
    const u = new URL(url);
    const lib = u.protocol === 'http:' ? require('node:http') : require('node:https');
    const req = lib.get(u, { headers: { 'User-Agent': 'Quicksilver', ...headers } }, (res) => {
      const code = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location) {
        res.resume();
        if (hops >= 8) { reject(new Error('Download failed (too many redirects).')); return; }
        const next = new URL(res.headers.location, u);
        const h = { ...headers };
        if (next.host !== u.host) { delete h.Authorization; delete h.authorization; }
        resolve(httpGet(next.toString(), { headers: h, signal }, hops + 1));
        return;
      }
      const cancel = () => { try { res.destroy(); } catch {} };
      signal?.addEventListener('abort', () => { const e = new Error('This operation was aborted'); e.name = 'AbortError'; res.destroy(e); }, { once: true });
      resolve({ status: code, ok: code >= 200 && code < 300, headers: { get: (k) => { const v = res.headers[String(k).toLowerCase()]; return v == null ? null : String(v); } }, body: res, cancel });
    });
    req.on('error', reject);
    signal?.addEventListener('abort', () => { const e = new Error('This operation was aborted'); e.name = 'AbortError'; req.destroy(e); }, { once: true });
  });
}

async function downloadTo(url, dest, onProgress, signal) {
  const g = stallGuard(signal);
  const out = openForWrite(dest);
  try {
    const res = await httpGet(url, { signal: g.signal });
    if (!res.ok) { res.cancel(); throw new Error(`Download failed (HTTP ${res.status}).`); }
    const total = Number(res.headers.get('content-length')) || 0;
    let done = 0;
    for await (const chunk of res.body) {
      g.poke();
      done += chunk.length;
      await writeChunk(out, chunk);
      onProgress?.(done, total);
    }
    if (out.writeError) throw out.writeError;
    if (total && done < total) throw new Error(`the connection closed at ${done} of ${total} bytes`);
  } catch (err) {
    if (g.stalled()) throw new Error('the connection stalled (no data for 90 seconds)');
    if (out.writeError || err?.code === 'ENOSPC') throw diskError(out.writeError || err);
    throw err;
  } finally {
    g.done();
    await closeWrite(out);
  }
}

function extract(archive, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  if (/\.zip$/i.test(archive)) {
    const AdmZip = require('adm-zip');
    new AdmZip(archive).extractAllTo(destDir, true);
  } else {
    require('node:child_process').execFileSync('tar', ['-xzf', archive, '-C', destDir]);
  }
  if (process.platform !== 'win32') {
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (!/\.(txt|md|json|h|hpp|py)$/i.test(e.name)) fs.chmodSync(p, 0o755);
    });
    walk(destDir);
  }
}

// Downloads one build from the official GitHub releases and unpacks it.
async function install(kind, variant, onProgress) {
  const spec = ENGINES[kind];
  const v = spec.variants[process.platform]?.[variant];
  if (!v) throw new Error('That engine build is not available for this system.');
  const key = `${kind}-${variant}`;
  if (downloads.has(key)) return downloads.get(key).promise;
  const controller = new AbortController();
  const promise = (async () => {
    const { release, assets } = await findRelease(spec.repo, v);
    const target = path.join(runtimeDir(), key);
    const tmpTarget = `${target}.tmp`;
    fs.rmSync(tmpTarget, { recursive: true, force: true });
    const totalBytes = assets.reduce((t, a) => t + a.size, 0);
    let before = 0;
    for (const a of assets) {
      const tmp = path.join(os.tmpdir(), `qs-${Date.now()}-${a.name}`);
      await downloadTo(a.browser_download_url, tmp, (d) => onProgress?.({ downloaded: before + d, total: totalBytes, version: release.tag_name }), controller.signal);
      before += a.size;
      extract(tmp, tmpTarget);
      fs.rmSync(tmp, { force: true });
    }
    fs.writeFileSync(path.join(tmpTarget, 'VERSION.txt'), release.tag_name);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(tmpTarget, target);
    return { variant, version: release.tag_name };
  })();
  downloads.set(key, { promise, controller });
  try { return await promise; } finally { downloads.delete(key); }
}

function cancelInstall(kind, variant) { downloads.get(`${kind}-${variant}`)?.controller.abort(); }

function remove(kind, variant) {
  fs.rmSync(path.join(runtimeDir(), `${kind}-${variant}`), { recursive: true, force: true });
}

function version(bin) {
  const v = path.join(path.dirname(bin), 'VERSION.txt');
  try { return fs.readFileSync(v, 'utf8').trim(); } catch { return ''; }
}

// On an NVIDIA PC, make sure the fastest engine (CUDA) is installed, downloading it once in the
// background. The included Vulkan build runs on most cards, but on brand-new NVIDIA cards (the
// 50-series / Blackwell) it often isn't engaged and the model falls back to the slow processor;
// the CUDA build fixes that. Guarded so it tries only once per machine and never blocks startup or
// breaks anything if the download fails (the included engine stays in place, and if a CUDA build
// can't launch the model loader already retries on the processor).
async function autoInstallBest(hw, onEvent) {
  if (process.platform !== 'win32' || !hw?.nvidia) return;
  // On a 50-series card (Blackwell) the bundled Vulkan engine can crash the PC. Fetch the small
  // CPU engines FIRST, so there is an immediate, safe (non-Vulkan) way to run while the larger CUDA
  // engines download in the background. resolve() prefers these over Vulkan on a Blackwell card.
  if (hw.blackwell) {
    for (const kind of ['llama', 'sd']) {
      try {
        if (!(ENGINES[kind].variants.win32 || {}).cpu) continue;
        const choice = store.config().engine?.[kind] || 'auto';
        if (choice === 'vulkan') continue; // the user explicitly wants Vulkan
        if (installed(kind).some((e) => e.variant === 'cpu' && e.source === 'downloaded')) continue;
        const flags = store.config().engineAuto || {};
        const flagKey = `cpu-${kind}`;
        if (Date.now() - (flags[flagKey] || 0) < 6 * 3600 * 1000) continue;
        store.saveConfig({ engineAuto: { ...flags, [flagKey]: Date.now() } });
        onEvent?.({ kind: 'engine', text: 'Setting up a safe processor engine for your graphics card…' });
        await install(kind, 'cpu', (p) => onEvent?.({ kind: 'engine', text: `Downloading the safe processor engine… ${p.total ? Math.round((p.downloaded / p.total) * 100) : 0}%` }));
        { const f2 = store.config().engineAuto || {}; delete f2[flagKey]; store.saveConfig({ engineAuto: f2 }); }
      } catch { /* keep the included engine; nothing is broken */ }
    }
  }
  for (const kind of ['llama', 'sd']) {
    try {
      if (!(ENGINES[kind].variants.win32 || {}).cuda) continue;
      const choice = store.config().engine?.[kind] || 'auto';
      if (choice === 'cpu' || choice === 'vulkan') continue; // the user chose a different engine
      if (installed(kind).some((e) => e.variant === 'cuda' && e.source === 'downloaded')) continue; // already have it
      const flags = store.config().engineAuto || {};
      const flagKey = `cuda-${kind}`;
      // Retry on a later launch if a previous attempt failed (don't let one network blip strand an
      // NVIDIA card on the processor forever); once the CUDA engine is installed the check above skips.
      if (Date.now() - (flags[flagKey] || 0) < 6 * 3600 * 1000) continue;
      store.saveConfig({ engineAuto: { ...flags, [flagKey]: Date.now() } });
      const what = kind === 'llama' ? 'text & vision' : 'image & video';
      onEvent?.({ kind: 'engine', text: `Setting up the NVIDIA ${what} engine for your graphics card…` });
      await install(kind, 'cuda', (p) => onEvent?.({ kind: 'engine', text: `Downloading the NVIDIA ${what} engine… ${p.total ? Math.round((p.downloaded / p.total) * 100) : 0}%` }));
      // Clear the timestamp on success so it is never re-attempted (the installed-check handles it).
      { const f2 = store.config().engineAuto || {}; delete f2[flagKey]; store.saveConfig({ engineAuto: f2 }); }
      onEvent?.({ kind: 'engine', text: `NVIDIA ${what} engine ready — your graphics card will be used from now on.` });
    } catch { /* keep the included engine; nothing is broken */ }
  }
  onEvent?.({ kind: 'engine', text: '' });
}

module.exports = { httpGet, installed, resolve, available, install, autoInstallBest, cancelInstall, remove, version, bundledDir, downloadTo, stallGuard, openForWrite, writeChunk, closeWrite, diskError, extract, findRelease };
