// Quicksilver — main process: window, safe file access for the interface, and every action the
// interface can ask for (chat, models, stacks, studio, library, APIs, engines, settings).
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const store = require('./store');
const offline = require('./offline'); // must load before anything that uses the network
const catalog = require('../shared/catalog');
const hardware = require('./hardware');
const engines = require('./engines');
const models = require('./models');
const llama = require('./llama');
const providers = require('./providers');
const complete = require('./complete');
const quality = require('./quality');
const docs = require('./docs');
const knowledge = require('./knowledge');
const hfData = require('./hf-data');
const websearch = require('./websearch');
const media = require('./media');
const apiserver = require('./apiserver');
const agents = require('./agents');
const integrations = require('./integrations');
const mcp = require('./mcp');
const whisper = require('./whisper');
const phone = require('./phone');
const updater = require('./updater');

protocol.registerSchemesAsPrivileged([{ scheme: 'qsmedia', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let win = null;
const emit = (channel, data) => { if (win && !win.isDestroyed()) win.webContents.send(channel, data); };
const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...args) => {
  try { return { ok: true, value: await fn(...args) }; } catch (err) { return { ok: false, error: String(err?.message || err) }; }
});

// ---------- app data (chats, assistants, preferences) ----------
handle('data:load', () => store.readJSON(store.file('app-data.json'), null));
handle('data:save', (d) => { store.writeJSON(store.file('app-data.json'), d); return true; });

// ---------- config and secrets ----------
const publicConfig = () => {
  const c = store.config();
  return { ...c, secrets: Object.fromEntries(['huggingface', 'web:brave', 'web:tavily', 'apiServerKey'].map((k) => [k, store.hasSecret(k)])) };
};
handle('config:get', publicConfig);
handle('config:set', async (patch) => {
  store.saveConfig(patch);
  if (patch.apiServer) await apiserver.start();
  return publicConfig();
});
handle('secret:set', (name, value) => {
  if (!['huggingface', 'web:brave', 'web:tavily', 'apiServerKey'].includes(name)) throw new Error('Unknown setting.');
  store.setSecret(name, value);
  return true;
});
handle('vpn:status', () => require('./vpn').status());
handle('vpn:open', () => require('./vpn').open());
handle('vpn:go', (kind) => require('./vpn').go(kind === 'signin' ? 'signin' : 'free'));
handle('apiserver:newKey', () => {
  const key = `qs-${require('node:crypto').randomBytes(24).toString('base64url')}`;
  store.setSecret('apiServerKey', key);
  return key;
});
handle('apiserver:revealKey', () => store.getSecret('apiServerKey'));
handle('apiserver:status', () => apiserver.status());
// Coding agents (OpenCode, OpenHands) on Quicksilver's models.
handle('agents:status', () => agents.status());
handle('agents:opencode', async (model) => {
  if (!store.config().apiServer.enabled) { store.saveConfig({ apiServer: { ...store.config().apiServer, enabled: true } }); await apiserver.start(); }
  return agents.setupOpencode({ model });
});
handle('agents:docker', async (on) => {
  const cur = store.config().apiServer;
  if (on && !store.getSecret('apiServerKey')) store.setSecret('apiServerKey', `qs-${require('node:crypto').randomBytes(18).toString('base64url')}`);
  store.saveConfig({ apiServer: { ...cur, enabled: true, docker: Boolean(on) } });
  await apiserver.start();
  return agents.status();
});

// ---------- voice typing, phone access, updates ----------
handle('voice:status', () => whisper.status());
handle('app:version', () => app.getVersion());
handle('app:dev', () => !app.isPackaged || Boolean(process.env.QS_DEV));
handle('voice:setup', () => whisper.setup((p) => emit('app:event', { kind: 'voice:progress', ...p })));
handle('voice:transcribe', (bytes, opts) => whisper.transcribe(bytes, opts));
handle('phone:info', () => phone.info());
handle('phone:set', (patch) => phone.configure({ enabled: Boolean(patch.enabled), ...(patch.port ? { port: Math.max(1024, Math.min(65535, Number(patch.port))) } : {}) }));
handle('phone:newLink', () => phone.newToken());
handle('update:state', () => updater.state());
handle('import:chats', (name, bytes) => require('./importer').parse(name, bytes));
handle('update:check', () => updater.check());
handle('update:download', () => updater.download());
handle('update:install', () => updater.install({ starterDir: app.isPackaged ? path.join(process.resourcesPath, 'starter') : null }));

// ---------- hardware, catalog, estimates, advisor ----------
handle('hw:detect', (fresh) => hardware.detect({ fresh }));
handle('catalog:get', () => ({ liquid: catalog.LIQUID_MEMBERS, liquidAddons: catalog.LIQUID_ADDONS, liquidPro: catalog.LIQUID_PRO, liquidMax: catalog.LIQUID_MAX, picks: require('./catalog-remote').picks(), scores: catalog.SCORES, scoreBase: catalog.SCORE_BASE, text: catalog.TEXT_MODELS, textCategories: catalog.TEXT_CATEGORIES, media: catalog.MEDIA_MODELS, mediaCategories: catalog.MEDIA_CATEGORIES, jobs: catalog.JOBS }));
// Everything the model details view shows: how it runs here, why, and what it would need.
handle('catalog:details', async (id) => {
  const hw = await hardware.detect();
  const c = store.config().calib;
  const text = catalog.TEXT_MODELS.find((m) => m.id === id);
  const m = text || catalog.MEDIA_MODELS.find((x) => x.id === id);
  if (!m) throw new Error('Unknown model.');
  const kind = text ? 'text' : 'media';
  const est = text ? catalog.estimateText(m, hw, c.text) : catalog.estimateMedia(m, hw, c.media);
  const alt = text && est.fit === 'no' ? catalog.smallerAlternative(m, hw) : null;
  // Speed boost: a small same-family model that would let this one write faster.
  const fam = text && !m.activeGB && !m.vision ? catalog.DRAFT_FAMILIES.find((f) => f.targets.test(m.id)) : null;
  const helper = fam && catalog.TEXT_MODELS.find((x) => x.id === fam.drafts[0] && x.sizeGB <= m.sizeGB * 0.3);
  const boost = helper && { id: helper.id, name: helper.name, sizeGB: helper.sizeGB, installed: models.list().some((x) => x.catalogId === helper.id) };
  return { model: m, kind, est, hardware: hw, boost, req: catalog.requirements(m, hw, kind), alt: alt && { id: alt.id, name: alt.name, sizeGB: alt.sizeGB, est: catalog.estimateText(alt, hw, c.text) } };
});
handle('catalog:estimates', async () => {
  const hw = await hardware.detect();
  const c = store.config().calib;
  return {
    hardware: hw,
    text: Object.fromEntries(catalog.TEXT_MODELS.map((m) => [m.id, catalog.estimateText(m, hw, c.text)])),
    media: Object.fromEntries(catalog.MEDIA_MODELS.map((m) => [m.id, catalog.estimateMedia(m, hw, c.media)])),
    calibrated: c.text !== 1,
  };
});
// Low-cost upgrades and the difference each would make on this PC.
handle('upgrades:advise', async () => {
  const hw = await hardware.detect();
  return { hardware: hw, upgrades: require('./guide').applyUpgrades(catalog.upgradeAdvice(hw, { calib: store.config().calib.text, installed: models.list() })) };
});
// The buying guide: refreshed from the Quicksilver repository once a day when online.
handle('guide:get', () => require('./guide').get());
// Compare models by task: every model (catalog and yours) scored for the chosen tasks, with its
// accuracy and how fast it runs on this PC.
handle('compare:byTask', async (jobs) => {
  const hw = await hardware.detect();
  const calib = store.config().calib?.text || 1;
  const list = Array.isArray(jobs) && jobs.length ? jobs : ['general'];
  const installed = models.list().filter((m) => m.kind === 'text');
  const pool = [...catalog.TEXT_MODELS.map((m) => ({ m, inst: installed.find((x) => x.catalogId === m.id) })).filter((x) => !x.m.retired || x.inst),
    ...installed.filter((x) => !catalog.TEXT_MODELS.some((m) => m.id === x.catalogId)).map((x) => ({ m: catalog.profileInstalled(x), inst: x }))];
  return pool.map(({ m, inst }) => {
    const scores = Object.fromEntries(list.map((j) => [j, catalog.scoreFor(m, j)]));
    const skill = list.reduce((t, j) => t + scores[j], 0) / list.length;
    const est = catalog.estimateText(m, hw, calib);
    const accuracy = Math.min(10, Math.round(((m.judge ?? 5) + (m.jobs?.research ?? m.jobs?.general ?? 5)) / 2 + (m.reasoning ? 0.5 : 0)));
    return { id: m.id, name: inst?.name || m.name, maker: m.maker || '', sizeGB: m.sizeGB, open: Boolean(m.open || m.category === 'open'), vision: Boolean(m.vision), reasoning: Boolean(m.reasoning),
      installed: inst ? inst.id : null, catalog: catalog.TEXT_MODELS.some((x) => x.id === m.id), skill: Math.round(skill * 10) / 10, scores, accuracy,
      speed: { rating: est.rating, label: est.label, wps: Math.round(est.wordsPerSec || 0), fit: est.fit } };
  }).sort((a, b) => b.skill - a.skill || b.accuracy - a.accuracy || b.speed.wps - a.speed.wps);
});
// How fast Quicksilver would be on each kind of computer in the buying guide, next to this PC.
handle('guide:speeds', async (tiers) => {
  const hw = await hardware.detect();
  const calib = store.config().calib?.text || 1;
  const brain = catalog.TEXT_MODELS.find((m) => m.id === 'qwen3-4b');
  const here = catalog.estimateText(brain, hw, calib);
  const out = {};
  for (const t of tiers || []) {
    const vram = Number.isFinite(t.minVram) ? t.minVram : ({ 1: 0, 2: 8, 3: 16, 4: 24 })[t.n] ?? 0;
    const ram = Math.max(16, Number(String(t.ram || '').match(/\d+/)?.[0]) || 16);
    const h = { ramGB: ram, freeRamGB: ram * 0.7, vramGB: vram, vramFreeGB: vram ? vram - 0.5 : 0, cpuCores: vram >= 16 ? 12 : 8, gpuName: vram ? `${vram} GB graphics card` : '', backend: vram ? 'cuda' : 'cpu' };
    out[t.n] = pcEstimate(h, here);
  }
  return { here: { wps: Math.round(here.wordsPerSec || 0), answerSec: here.wordsPerSec ? Math.round(300 / here.wordsPerSec) : null, measured: Boolean(store.config().calib?.text) }, tiers: out };
});
// What a computer with these specs would do in Quicksilver (Your PC → the computer calculator).
function pcEstimate(h, here) {
  const brain = catalog.TEXT_MODELS.find((m) => m.id === 'qwen3-4b');
  const est = (m, hh) => catalog.estimateText(m, hh, 1);
  const big = ['qwen3-30b-a3b-uncensored', 'qwen3-14b-uncensored', 'qwen3-8b-uncensored'].map((id) => catalog.TEXT_MODELS.find((m) => m.id === id)).filter(Boolean);
  const q = est(brain, h);
  {
    const best = big.find((m) => ['great', 'good'].includes(est(m, h).rating));
    // The strongest setup this kind of PC could run, and what it would be able to do.
    const adv = catalog.advise('general', h, { calib: 1, installed: [] }).best;
    const profiles = adv ? adv.ids.map((id) => catalog.TEXT_MODELS.find((m) => m.id === id)).filter(Boolean) : [];
    const topImg = catalog.MEDIA_MODELS.filter((m) => m.kind === 'image' && !m.uncensored && !m.retired && catalog.estimateMedia(m, h).fit !== 'no').sort((a, b) => (b.quality || 0) - (a.quality || 0))[0];
    const topVid = catalog.MEDIA_MODELS.filter((m) => m.kind === 'video' && catalog.estimateMedia(m, h).fit !== 'no').sort((a, b) => (b.quality || 0) - (a.quality || 0))[0];
    return {
      wps: Math.round(q.wordsPerSec || 0), answerSec: q.wordsPerSec ? Math.round(300 / q.wordsPerSec) : null,
      times: here.wordsPerSec && q.wordsPerSec ? q.wordsPerSec / here.wordsPerSec : null,
      best: best ? { name: best.name, wps: Math.round(est(best, h).wordsPerSec || 0) } : null,
      bestSetup: adv ? { names: profiles.map((m) => m.name), stars: Math.min(5, Math.round((adv.quality / 2 + (adv.ids.length >= 2 ? 0.5 : 0)) * 2) / 2) } : null,
      caps: catalog.capabilities(profiles.length ? profiles : [catalog.TEXT_MODELS.find((m) => m.id === 'qwen3.5-4b')].filter(Boolean)).filter((c) => c.on).map((c) => c.label),
      image: topImg ? { name: topImg.name, sec: Math.round(catalog.estimateMedia(topImg, h).sec || 0) } : null,
      video: topVid ? { name: topVid.name, sec: Math.round(catalog.estimateMedia(topVid, h).sec || 0) } : null,
    };
  }
}
handle('guide:estimate', async (spec) => {
  const hw = await hardware.detect();
  const calib = store.config().calib?.text || 1;
  const brain = catalog.TEXT_MODELS.find((m) => m.id === 'qwen3-4b');
  const here = catalog.estimateText(brain, hw, calib);
  const n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const vram = n(spec?.vramGB, 0, 96, 0); const ram = n(spec?.ramGB, 4, 512, 16); const laptop = Boolean(spec?.laptop);
  // Laptop cards run at lower power: about 85% of the speed their memory alone would give.
  const bw = spec?.bandwidthGBs ? n(spec.bandwidthGBs, 50, 4000, 0) * (laptop && !spec.bandwidthIsLaptop ? 0.85 : 1) : 0;
  const h = { ramGB: ram, freeRamGB: ram * 0.7, vramGB: vram, vramFreeGB: vram ? vram - 0.5 : 0, cpuCores: n(spec?.cores, 2, 64, 8), gpuName: spec?.gpuName || (vram ? `${vram} GB graphics card` : ''), backend: vram ? (spec?.nvidia === false ? 'vulkan' : 'cuda') : 'cpu',
    ...(bw ? { bandwidthGBs: bw } : {}), cpuBandwidthGBs: spec?.ddr5 === false ? 40 : laptop ? 60 : 70 };
  const r = pcEstimate(h, here);
  // Which Liquid Editions it runs, the chat models that run well, and room for models.
  const fits = (P) => vram >= P.minVramGB - 0.5 && ram >= P.minRamGB - 2;
  const editions = [{ id: 'quicksilver', name: 'Liquid Edition', ok: true }, { id: 'quicksilver-max', name: 'Liquid Edition Max', ok: fits(catalog.LIQUID_MAX) }, { id: 'quicksilver-pro', name: 'Liquid Edition Pro', ok: fits(catalog.LIQUID_PRO) }];
  const runs = catalog.TEXT_MODELS.filter((m) => !m.retired).map((m) => ({ m, e: catalog.estimateText(m, h, 1) })).filter((x) => ['great', 'good'].includes(x.e.rating))
    .sort((a, b) => b.m.sizeGB - a.m.sizeGB).slice(0, 6).map((x) => ({ name: x.m.name, wps: Math.round(x.e.wordsPerSec), where: x.e.fit }));
  const disk = n(spec?.diskGB, 0, 64000, 0);
  const needGB = 32 + (editions[2].ok ? 75 : editions[1].ok ? 50 : 0);
  return { ...r, editions, runs, here: { wps: Math.round(here.wordsPerSec || 0) }, disk: disk ? { gb: disk, enough: disk >= needGB + 100, needGB } : null, laptop };
});
// Better models for what's installed (from the built-in and online model picks).
handle('models:upgrades', async () => require('./catalog-remote').upgradesFor(models.list(), await hardware.detect(), store.config().calib?.text || 1));
handle('catalog:refresh', () => require('./catalog-remote').refresh(true));
// User-submitted stacks (custom AIs people published), read from the repository once a day.
handle('community:list', () => require('./community').list());
handle('community:refresh', () => require('./community').refresh(true));
handle('guide:refresh', () => require('./guide').refresh(true));

// Speeds on this PC, so every screen can say how long something will take:
// models in words per second (stacks list each member), image/video models in seconds per item.
handle('speed:map', async () => {
  const hw = await hardware.detect();
  const calib = store.config().calib;
  const measuredSpeeds = require('./speeds').measured();
  const wpsOf = (t) => {
    const p = complete.parse(t);
    if (p.kind === 'api') return 40;
    if (p.kind !== 'local') return null;
    const m = models.get(p.id);
    if (!m) return null;
    const real = measuredSpeeds[m.id];
    return Math.max(0.1, real ? real.tps * 0.75 : catalog.estimateText(catalog.profileInstalled(m), hw, calib.text).wordsPerSec || 0.1);
  };
  const isMeasured = (t) => { const p = complete.parse(t); return p.kind === 'local' && Boolean(measuredSpeeds[p.id]); };
  // Expected quality (0-10) of each kind of output: a model's own score; for a stack, its best
  // member's, and "team" when a second model cross-checks it.
  const JOBS = ['general', 'reasoning', 'office', 'research', 'writing', 'coding', 'open'];
  const scoresOf = (t) => {
    const p = complete.parse(t);
    if (p.kind === 'api') return Object.fromEntries(JOBS.map((j) => [j, 8]));
    const m = p.kind === 'local' && models.get(p.id);
    if (!m) return null;
    const prof = catalog.profileInstalled(m);
    return Object.fromEntries(JOBS.map((j) => [j, j === 'open' ? (prof.open ? catalog.scoreFor(prof, 'general') : catalog.scoreFor(prof, 'general') - 2) : catalog.scoreFor(prof, j)]));
  };
  const best = (list) => Object.fromEntries(JOBS.map((j) => [j, Math.max(0, ...list.filter(Boolean).map((s) => s[j]))]));
  const out = { targets: {}, media: {} };
  for (const t of complete.targets()) {
    const p = complete.parse(t.target);
    if (p.kind === 'local' || p.kind === 'api') {
      const m = p.kind === 'local' && models.get(p.id);
      out.targets[t.target] = { kind: 'model', wps: wpsOf(t.target), measured: isMeasured(t.target), scores: scoresOf(t.target), vision: Boolean(t.vision), local: p.kind === 'local', ctx: m ? catalog.profileInstalled(m).ctx || 8192 : 131072, name: t.label };
    }
    else if (p.kind === 'stack') {
      const m = complete.stacks().find((x) => x.id === p.id)?.members || {};
      const all = [...new Set([...(m.drafters || []), m.judge, m.vision].filter(Boolean))];
      out.targets[t.target] = { kind: 'stack', measured: all.some(isMeasured), auto: m.mode === 'auto', drafters: (m.drafters || []).map(wpsOf).filter(Boolean), judge: m.judge ? wpsOf(m.judge) : null, vision: m.vision ? wpsOf(m.vision) : null, scores: best(all.map(scoresOf)), team: all.length >= 2 };
    } else if (p.kind === 'kbm') out.targets[t.target] = { kind: 'kbm', base: complete.kbModels().find((k) => k.id === p.id)?.base };
  }
  for (const m of models.list().filter((x) => x.kind !== 'text')) {
    const c = catalog.MEDIA_MODELS.find((x) => x.id === m.catalogId);
    // Where fast pictures are used by themselves, the time shown is the fast one (about a fifth).
    const fast = c && c.kind === 'image' && media.fastPicture(c, hw);
    if (c) out.media[m.id] = { sec: catalog.estimateMedia(c, hw, calib.media).sec * (fast ? 0.2 : 1), fast: Boolean(fast), canFast: Boolean(c.kind === 'image' && media.fastPicture(c, hw, { fast: true })), kind: c.kind, category: c.category, stars: Math.round(c.quality || 5) / 2, frames: c.defaults?.frames || null };
  }
  return out;
});

// Home and the Compare page: the best setup for this PC, and every stack type side by side.
handle('advisor:overview', async () => {
  const hw = await hardware.detect();
  const calib = store.config().calib.text;
  const installed = models.list();
  const nameOf = (id) => models.get(id)?.name || [...catalog.TEXT_MODELS, ...catalog.MEDIA_MODELS].find((m) => m.id === id)?.name || id;
  const textCaps = (ids, pool) => catalog.capabilities(ids.map((id) => pool.find((m) => m.id === id)).filter(Boolean));
  const mineProfiles = installed.filter((m) => m.kind === 'text').map(catalog.profileInstalled);
  const jobs = Object.keys(catalog.JOBS).map((job) => {
    const j = catalog.JOBS[job];
    const a = catalog.advise(job, hw, { calib, installed });
    const base = { job, kind: j.kind, label: j.label, icon: j.icon, pitch: j.pitch };
    if (j.kind === 'media') {
      const side = (s) => s && { roles: Object.entries(s.members).map(([role, id]) => ({ role, label: a.roleLabels[role], name: nameOf(id), sec: s.estimates[id]?.sec || null })), missingGB: s.missingGB || 0, better: s.better };
      return { ...base, mine: side(a.mine), best: a.best?.members[a.roles[0]] ? side(a.best) : null };
    }
    const side = (s, pool) => s && { names: s.ids.map(nameOf), stars: catalog.starsFor(s.quality, s.ids.length >= 2), seconds: s.secondsPerAnswer, missingGB: s.missingGB || 0, better: s.better, caps: textCaps(s.ids, pool) };
    return { ...base, mine: side(a.mine, mineProfiles), best: side(a.best, catalog.TEXT_MODELS) };
  });
  const quicksilver = (await complete.ensureQuicksilverStack()) ? await complete.explainStack('quicksilver') : null;
  const yours = [];
  for (const s of complete.stacks()) if (!complete.LIQUID_STACKS.has(s.id)) { const e = await complete.explainStack(s.id); if (e) yours.push(e); }
  const measured = require('./speeds').measured();
  return { hardware: hw, quicksilver, jobs, yours, measuredCount: Object.keys(measured).length };
});
handle('advisor:advise', async (job) => {
  const hw = await hardware.detect();
  return { hardware: hw, ...catalog.advise(job, hw, { calib: store.config().calib.text, installed: models.list() }) };
});

// Speed test: runs the smallest installed text model and compares the real speed to the estimate.
handle('bench:run', async () => {
  // The smallest model that is Quicksilver's own or in use; one from another app only if there is nothing else.
  const mineFirst = (m) => (m.source === 'bundled' || models.inUse(m) ? 0 : 1);
  const installed = models.list().filter((m) => m.kind === 'text').sort((a, b) => mineFirst(a) - mineFirst(b) || a.size - b.size);
  if (!installed.length) throw new Error('Download a text model first, then run the speed test.');
  const m = installed[0];
  const hw = await hardware.detect();
  emit('bench:status', `Loading ${m.name}…`);
  let tokens = 0;
  let tps = 0;
  for await (const ev of llama.chat({ id: m.id, name: m.name, file: m.files.model }, { messages: [{ role: 'user', content: 'Write a 200-word paragraph about the history of mapmaking.' }], temperature: 0.7, maxTokens: 200, contextSize: 4096, onStatus: (s) => emit('bench:status', s) })) {
    if (ev.type === 'text' || ev.type === 'reasoning') { tokens++; if (tokens % 10 === 0) emit('bench:status', `Writing… ${tokens} words`); }
    if (ev.type === 'stats') tps = ev.tps;
  }
  const spec = catalog.TEXT_MODELS.find((x) => x.id === m.catalogId) || { sizeGB: m.size / 1024 ** 3, mmprojGB: 0 };
  const expected = catalog.estimateText(spec, hw, 1).tps || 1;
  const factor = Math.max(0.2, Math.min(3, tps / expected));
  store.saveConfig({ calib: { ...store.config().calib, text: factor, media: Math.max(0.3, Math.min(3, 1 / factor)) } });
  require('./speeds').record(m.id, tps, Math.max(tokens, 24), expected);
  return { model: m.name, tps, expected, factor };
});

// Objective quality benchmark: run a model on public eval sets with verifiable answers and score it.
handle('quality:run', async ({ target, sets, n }) => {
  if (!target) throw new Error('Pick a model to benchmark.');
  sets = (sets || ['gsm8k']).filter((s) => quality.SETS[s]);
  if (!sets.length) sets = ['gsm8k'];
  n = Math.max(3, Math.min(40, Number(n) || 15));
  const results = await quality.run({ single: complete.single, target, sets, n, onProgress: (p) => emit('quality:status', p) });
  const qb = { ...(store.config().qbench || {}) };
  qb[target] = { at: Date.now(), n, results };
  store.saveConfig({ qbench: qb });
  return { target, n, results };
});
handle('quality:get', () => store.config().qbench || {});
handle('quality:sets', () => Object.fromEntries(Object.entries(quality.SETS).map(([k, v]) => [k, { label: v.label, needsPython: v.needsPython, total: v.total, hasPython: !v.needsPython || Boolean(quality.python()) }])));

// 15-task gauntlet: run a model on 15 built-in tasks of increasing difficulty, rating each
// for accuracy (right/wrong) and quality (how well-formed the answer is).
handle('quality:gauntlet', async ({ target }) => {
  if (!target) throw new Error('Pick a model to test.');
  const result = await quality.gauntlet({ single: complete.single, target, onProgress: (p) => emit('quality:gauntlet-status', p) });
  const qg = { ...(store.config().qgauntlet || {}) };
  qg[target] = { at: Date.now(), ...result };
  store.saveConfig({ qgauntlet: qg });
  return { target, ...result };
});
handle('quality:gauntlet-get', () => store.config().qgauntlet || {});

// ---------- models ----------
handle('models:list', () => ({ installed: models.list().map((m) => ({ ...m, inUse: models.inUse(m) })), downloading: models.active(), running: llama.status() }));
// Models → "Models in use": tick a model to let Quicksilver use it by itself (see models.inUse).
handle('models:use', async (id, on) => {
  if (!models.setUse(String(id), Boolean(on))) throw new Error('That model is no longer installed.');
  await complete.ensureQuicksilverStack().catch(() => {}); // an uncensored one joins or leaves the Liquid Edition's helpers
  return true;
});
handle('models:download', async (req) => {
  // A repository given with a catalog id (the built-in model's exact copy) is used as is.
  const plan = req.repo ? await models.planGguf(req.repo, { quant: req.quant, ...(req.catalogId ? { catalogId: req.catalogId, id: req.catalogId, name: req.name } : {}) }) : await models.planCatalog(req.catalogId);
  return models.start(plan, emit);
});
handle('models:options', (repo) => models.ggufOptions(repo));
handle('models:cancel', (id) => models.cancel(id));
handle('models:remove', (id) => {
  const m = models.get(id);
  // Models that are part of the Liquid Edition stay (an imported file from another app is yours to remove).
  // (The plain catalog build of the same model is not the Liquid Edition's: that one can go.)
  if (m && m.source !== 'imported' && models.liquidOwn(m)) throw new Error(`🔒 ${m.name} is part of Quicksilver Liquid Edition, so it can't be removed. Models outside the Liquid Edition can be.`);
  llama.stopAll();
  return models.remove(id);
});
// Stop a running model (or all of them) to free memory; it loads again the next time it's needed.
handle('models:stop', (file) => (file ? llama.stopFile(file) : (llama.stopAll(), true)));
handle('models:search', (q) => models.search(q));
// This PC's load right now, for the status light in chats.
let cpuPrev = null;
handle('system:load', () => {
  const os = require('node:os');
  const t = os.cpus().reduce((acc, c) => { const tot = Object.values(c.times).reduce((x, y) => x + y, 0); return { idle: acc.idle + c.times.idle, total: acc.total + tot }; }, { idle: 0, total: 0 });
  const cpu = cpuPrev && t.total > cpuPrev.total ? Math.max(0, Math.min(100, 100 * (1 - (t.idle - cpuPrev.idle) / (t.total - cpuPrev.total)))) : null;
  cpuPrev = t;
  return { cpu, memFreeGB: os.freemem() / 1024 ** 3, memTotalGB: os.totalmem() / 1024 ** 3, engines: llama.status() };
});
handle('models:trending', async (force) => ({ ...(await models.trending({ force, hw: await hardware.detect() })), spaces: await hfData.trendingSpaces({ force }) }));
// Hugging Face datasets as knowledge: search, look at what would come down, then add it.
handle('hf:datasets', (q, sort) => hfData.searchDatasets(q, sort));
handle('hf:dataset', (id) => hfData.datasetInfo(id));
// Hugging Face Spaces: browse (by likes/trending) and run a Gradio Space from inside the app.
handle('hf:spaces', (opts) => hfData.searchSpaces(opts || {}));
handle('hfspace:info', (id, token) => require('./hfspace').info(id, token || providers.secretOf?.('hf') || store.getSecret('hf:token') || ''));
handle('hfspace:run', async (id, req) => {
  const hfs = require('./hfspace');
  const token = (req && req.token) || store.getSecret('hf:token') || '';
  const r = await hfs.run(id, req || {}, token, (text) => emit('hfspace:status', { id, text }));
  const saved = [];
  for (const m of r.media.slice(0, 8)) {
    try { const { buf, ext } = await hfs.fetchToBuffer(m.url, token); const g = media.saveBuffer(buf, ext, { source: `Space: ${id}`, prompt: req?.prompt || '', kind: m.kind }); saved.push({ ...g, kind: m.kind, url: `qsmedia://g/${g.id}` }); } catch (e) { /* keep the link even if download failed */ saved.push({ kind: m.kind, url: m.url, remote: true }); }
  }
  return { ...r, saved };
});
handle('kb:dataset', (collectionId, id, max) => hfData.addDatasetSmart(knowledge, collectionId, id, { max: Math.min(20000, Math.max(100, Number(max) || 1000)), onProgress: (p) => emit('library:progress', p) }));
// Add many datasets into one knowledge bank in one go (each a bounded, instant sample).
handle('kb:datasetsAdd', async (collectionId, ids, max) => {
  const cap = Math.min(20000, Math.max(100, Number(max) || 1000));
  const done = []; const failed = [];
  for (let i = 0; i < (ids || []).length; i++) {
    const id = ids[i];
    emit('library:progress', { done: i, total: ids.length, name: `${id} (${i + 1} of ${ids.length})` });
    try { const r = await hfData.addDatasetSmart(knowledge, collectionId, id, { max: cap, onProgress: (p) => emit('library:progress', { ...p, name: `${id}: ${p.done} rows (${i + 1} of ${ids.length})` }) }); done.push({ id, added: r.added }); }
    catch (e) { failed.push({ id, error: String(e.message || e).slice(0, 120) }); }
  }
  return { done, failed, total: (ids || []).length };
});
// Big curated web knowledge (e.g. FineWeb-Edu): a bounded sample of rows → a knowledge base the
// local models search by meaning, so a small model gains a large reference library. No big download.
handle('kb:webSources', () => Object.entries(hfData.WEB_KNOWLEDGE).map(([id, s]) => ({ id, name: s.name, emoji: s.emoji, about: s.about })));
handle('kb:webknowledge', (collectionId, opts) => hfData.addWebKnowledge(knowledge, collectionId, { ...(opts || {}), onProgress: (p) => emit('library:progress', p) }));
handle('models:import', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Import a GGUF model', properties: ['openFile'], filters: [{ name: 'GGUF model', extensions: ['gguf'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  return models.importFile(r.filePaths[0], llama.readGguf);
});
handle('models:folder', () => shell.openPath(store.dir('models')));
handle('models:found', () => models.findChat(llama.readGguf));
handle('models:repair', (id) => { llama.stopAll(); return models.repair(id, emit); });
handle('models:addFound', (items) => models.addFound(items, llama.readGguf));
// At start-up: add every model found on this PC (other apps, Downloads) without asking.
// The starter model inside the installer (resources/starter), or QS_STARTER_DIR for tests.
handle('models:starter', async () => {
  // Once: take files that are not chat models, and second copies, off the list an older version built.
  let tidied = [];
  if (store.config().importTidy !== 1) {
    // Anything of yours that uses the model keeps it: a stack or fusion, a knowledge model, a
    // chat, an assistant, or your default model (the last three are in your saved app data).
    const saved = JSON.stringify(store.readJSON(store.file('app-data.json'), null) || {});
    const mine = (id) => complete.stacks().some((s) => !complete.LIQUID_STACKS.has(s.id) && JSON.stringify(s.members || {}).includes(`"local:${id}"`))
      || complete.kbModels().some((k) => k.base === `local:${id}`) || saved.includes(`"local:${id}"`);
    try { tidied = await models.tidyImported(llama.readGguf, mine); store.saveConfig({ importTidy: 1 }); } catch { /* tried again next start */ }
  }
  whisper.keepShipped().catch(() => {}); // voice typing's speech model: kept across updates
  media.keepHelpers().catch(() => {}); // the speed helpers for pictures and video: kept too
  const starterDir = process.env.QS_STARTER_DIR || (app.isPackaged ? path.join(process.resourcesPath, 'starter') : path.join(__dirname, '..', '..', 'starter'));
  const r = models.registerStarter(starterDir);
  // The big models the installer copied in leave the app's folder for your data folder straight
  // away (an instant move on the same drive; see keepPackModels). Installing a newer version over
  // this one, by any route, replaces the app's folder: this way it never takes 30 GB of models with it.
  if (app.isPackaged || process.env.QS_KEEP_PACK) { try { await models.keepPackModels(starterDir, { renameOnly: true }); } catch { /* they stay where they are */ } }
  return complete.ensureQuicksilverStack().then((stack) => {
    // The Liquid Edition comes with its free extra plug-ins (added once; each only runs when needed).
    let plugins = 0;
    if (stack) { try { plugins = mcp.addLiquidPack(); } catch {} }
    return { ...r, stack, tidied, retired: complete.takeRetired(), plugins };
  });
});
handle('quicksilver:rebuild', () => complete.ensureQuicksilverStack());
handle('models:autoAdd', async () => { const found = await models.findChat(llama.readGguf); return found.length ? models.addFound(found, llama.readGguf) : []; });

// ---------- providers (APIs) ----------
handle('providers:presets', () => providers.PRESETS);
handle('providers:list', () => providers.publicList());
handle('providers:save', (p, key) => providers.upsert(p, key));
handle('providers:remove', (id) => providers.remove(id));
handle('providers:refresh', (id) => providers.refreshModels(id));
handle('providers:health', () => providers.health());
handle('providers:ping', (id) => providers.ping(id));
handle('netlog:recent', () => require('./netlog').recent.slice(-50));

// ---------- stacks and chat ----------
handle('targets:list', () => complete.targets());
handle('models:warm', (target, opts) => complete.warm(target, opts).catch(() => false));
handle('models:prefill', (target, messages, opts) => complete.prefill(target, messages, opts).catch(() => false));
// Microscope: the token-by-token output of one local model (with per-token probabilities), used to
// observe a model and to compare two (e.g. two quantizations) and see where they first diverge.
handle('microscope:tokens', (modelId, prompt, opts) => require('./microscope').tokens(modelId, prompt, { ...(opts || {}), onStatus: (text) => emit('microscope:status', { modelId, text }) }));
// Code in answers is compiled, never run: syntax errors are found without any risk.
handle('code:check', (blocks) => {
  const vm = require('node:vm');
  const out = [];
  for (const b of (blocks || []).slice(0, 6)) {
    const code = String(b.code || '');
    try {
      if (b.lang === 'json') JSON.parse(code);
      else if (!/^\s*(import|export)\s/m.test(code) && !/<[A-Z][\w.]*[\s/>]/.test(code)) new vm.Script(code, { filename: 'answer.js' });
    } catch (err) { out.push(`The ${b.lang === 'json' ? 'JSON' : 'JavaScript'} code doesn't ${b.lang === 'json' ? 'parse' : 'compile'}: ${String(err.message).split('\n')[0]}`); }
  }
  return out;
});
// A web page from an answer is opened in a hidden, sealed-off window for a moment to catch
// JavaScript errors (nothing can load from the internet or touch your files).
handle('page:check', (html) => new Promise((resolve) => {
  const file = path.join(store.dir('tmp'), `check-${Date.now().toString(36)}.html`);
  fs.writeFileSync(file, String(html));
  const errs = [];
  const w = new BrowserWindow({ show: false, width: 1100, height: 800, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: `page-check-${Date.now()}` } });
  w.webContents.session.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|blob|about|devtools):/.test(d.url) }));
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (ev) => ev.preventDefault());
  w.webContents.on('console-message', (e, level, message) => { const lvl = e?.level ?? level; const msg = e?.message ?? message; if ((lvl === 3 || lvl === 'error') && msg && !/Failed to load resource|net::ERR_BLOCKED/i.test(msg)) errs.push(String(msg).slice(0, 200)); });
  const done = () => { try { w.destroy(); } catch {} fs.rmSync(file, { force: true }); resolve([...new Set(errs)].slice(0, 5)); };
  const timer = setTimeout(done, 8000);
  w.webContents.once('did-finish-load', () => { w.webContents.executeJavaScript("document.querySelectorAll('button, a, [onclick]').forEach((b, i) => { if (i < 12) try { b.click(); } catch (e) { console.error(String(e)); } }); true").catch(() => {}); setTimeout(() => { clearTimeout(timer); done(); }, 1500); });
  w.loadFile(file).catch(() => { clearTimeout(timer); done(); });
}));
handle('stacks:list', () => complete.stacks());
// The Liquid Edition is locked: it can't be edited or deleted (choose another model or stack instead).
const LIQUID_LOCKED = '🔒 Quicksilver Liquid Edition is locked: it can\'t be changed or deleted. You can still choose any other model or stack.';
handle('stacks:save', (s) => { if (complete.LIQUID_STACKS.has(s?.id) || complete.LIQUID_STACKS.has(s?.builtFor)) throw new Error(LIQUID_LOCKED); return complete.saveStack(s); });
handle('stacks:delete', (id) => { if (complete.LIQUID_STACKS.has(id)) throw new Error(LIQUID_LOCKED); return complete.deleteStack(id); });
handle('quicksilver:pro', () => complete.ensureQuicksilverProStack());
// The user pressed "Get Liquid Edition Pro": the only way Pro is ever set up.
handle('quicksilver:proGet', () => { store.saveConfig({ liquidProWanted: true }); return complete.ensureQuicksilverProStack(); });
handle('quicksilver:max', () => complete.ensureQuicksilverMaxStack());
// The user pressed "Get Liquid Edition Max": the only way Max is ever set up.
handle('quicksilver:maxGet', () => { store.saveConfig({ liquidMaxWanted: true }); return complete.ensureQuicksilverMaxStack(); });
handle('kbm:list', () => complete.kbModels());
handle('kbm:save', (m) => complete.saveKbModel(m));
handle('kbm:delete', (id) => complete.deleteKbModel(id));

const chats = new Map();
ipcMain.on('chat:send', async (_e, p) => {
  const controller = new AbortController();
  chats.set(p.requestId, controller);
  const send = (ev) => emit('chat:event', { requestId: p.requestId, ev });
  try {
    const cfg = store.config();
    for await (const ev of complete.run(p.target, {
      messages: p.messages, temperature: p.temperature, maxTokens: p.maxTokens, contextSize: p.contextSize, gpu: p.gpu,
      effort: p.effort, level: p.level, signal: controller.signal, useTools: Boolean(p.tools), ...(p.fallback ? { fallback: String(p.fallback) } : {}), ...(p.safeSearch ? { safeSearch: String(p.safeSearch) } : {}), council: Boolean(p.council), councilCloud: Boolean(p.councilCloud), noMuse: Boolean(p.noMuse), ...(p.noSteps ? { stepByStep: false } : {}),
      approve: (q) => askApproval(p.requestId, q, controller.signal), requestId: p.requestId,
      onStatus: (text) => send({ type: 'status', text }),
      onStep: (step) => send({ type: 'step', step: { ...step } }),
      onCloud: (c) => send({ type: 'cloud', service: String(c.service || ''), model: String(c.model || '') }),
      onRotate: (r) => send({ type: 'rotated', from: String(r.from || ''), to: String(r.to || ''), allUsed: Boolean(r.allUsed) }),
      calib: cfg.calib,
    })) send(ev);
    send({ type: 'done', aborted: controller.signal.aborted });
  } catch (err) {
    send({ type: controller.signal.aborted ? 'done' : 'error', aborted: controller.signal.aborted, message: String(err?.message || err) });
  } finally {
    chats.delete(p.requestId);
  }
});
ipcMain.on('chat:abort', (_e, id) => chats.get(id)?.abort());
// "Answer now" while the Thinker is working: the Brain answers straight away.
handle('chat:answerNow', (id) => complete.answerNow(id));

// Approvals: a tool that changes something waits here until you allow or deny it.
const approvals = new Map();
function askApproval(requestId, q, signal) {
  return new Promise((resolve) => {
    const approvalId = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    approvals.set(approvalId, resolve);
    signal?.addEventListener('abort', () => { approvals.delete(approvalId); resolve({ ok: false }); });
    emit('chat:event', { requestId, ev: { type: 'approve', approvalId, ...q } });
  });
}
ipcMain.on('chat:approval', (_e, { approvalId, ok, always }) => { approvals.get(approvalId)?.({ ok, always }); approvals.delete(approvalId); });

// ---------- integrations and MCP ----------
handle('int:list', () => integrations.list());
handle('int:save', (id, values, token) => integrations.save(id, values, token));
handle('int:disable', (id) => integrations.disable(id));
handle('int:tools', async () => (await require('./tools').available()).map((t) => ({ name: t.name, description: t.description, write: Boolean(t.write), source: t.source })));
handle('mcp:presets', () => mcp.PRESETS);
handle('mcp:registry', (query) => require('./mcp-catalog').searchRegistry(query));
const customapi = require('./customapi');
handle('capi:list', () => customapi.list());
handle('capi:save', (api, key) => customapi.save(api, key));
handle('capi:remove', (id) => customapi.remove(id));
handle('capi:test', (id) => customapi.test(id));
handle('mcp:list', () => mcp.status());
handle('mcp:liquidPack', () => mcp.addLiquidPack());
handle('mcp:save', (s, token) => mcp.upsert(s, token));
handle('mcp:remove', (id) => mcp.remove(id));
handle('mcp:test', (id) => mcp.testServer(id));
handle('tools:allowed', () => store.config().toolAllow || []);
handle('tools:auto', (on) => { if (on !== undefined) store.saveConfig({ toolAutoApprove: Boolean(on) }); return Boolean(store.config().toolAutoApprove); });
handle('tools:forget', (name) => { store.saveConfig({ toolAllow: (store.config().toolAllow || []).filter((n) => n !== name) }); return true; });
handle('kb:github', async (collectionId, repo, maxFiles) => {
  const files = await integrations.githubRepoFiles(repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/+$/, ''), { maxFiles });
  return knowledge.addTexts(collectionId, files.map((f) => ({ name: `${repo}/${f.path}`, path: f.url, kind: /\.(md|mdx|txt|rst|adoc)$/i.test(f.path) ? 'document' : 'code', text: f.text })));
});

// ---------- documents, library, web ----------
handle('docs:extract', (name, bytes) => docs.extract(name, Buffer.from(bytes)));
handle('kb:list', () => ({ collections: knowledge.collections(), live: knowledge.LIVE }));
knowledge.onProgress = (p) => emit('library:progress', p);
handle('kb:semantic', () => knowledge.semanticStatus());
// Smart memory: the memories that matter for a question, found by meaning (the same small embedding
// model as Your knowledge). Vectors are cached by text; without the model, it says so and the
// app falls back to matching words.
const memVec = new Map();
handle('memory:rank', async (question, items) => {
  const e = require('./embed');
  if (!e.installed() || !Array.isArray(items) || !items.length) return null;
  const need = items.filter((m) => !memVec.has(m.text)).map((m) => m.text);
  for (let i = 0; i < need.length; i += 32) {
    const vs = await e.embed(need.slice(i, i + 32), 'document');
    need.slice(i, i + 32).forEach((t, j) => memVec.set(t, vs[j]));
  }
  const [qv] = await e.embed([String(question || '').slice(0, 2000)], 'query');
  if (!qv) return null;
  return items.map((m) => ({ id: m.id, s: e.cosine(qv, memVec.get(m.text)) })).sort((a, b) => b.s - a.s).map((x) => x.id);
});
handle('kb:semanticOn', async () => {
  const e = require('./embed');
  if (e.installed()) { knowledge.indexPending((p) => emit('library:progress', p)).catch(() => {}); return { started: false, installed: true }; }
  return models.start(await models.planCatalog(e.EMBED.id), (ch, d) => { emit(ch, d); if (ch === 'models:done') knowledge.indexPending((p) => emit('library:progress', p)).catch(() => {}); });
});
handle('kb:reindex', () => knowledge.indexPending((p) => emit('library:progress', p)));
// Sharper search: the reranker download.
handle('kb:rerankOn', async () => {
  const r = require('./rerank');
  if (r.installed()) return { installed: true };
  return models.start(await models.planCatalog(r.RERANK.id), (ch, d) => emit(ch, d));
});
handle('kb:create', (c) => knowledge.createCollection(c));
handle('kb:update', (id, patch) => knowledge.updateCollection(id, patch));
handle('kb:delete', (id) => knowledge.deleteCollection(id));
handle('kb:docs', (id) => knowledge.docs(id));
handle('kb:removeDoc', (id) => knowledge.removeDoc(id));
handle('kb:add', async (collectionId, kind) => {
  const r = await dialog.showOpenDialog(win, kind === 'folder'
    ? { title: 'Add a folder', properties: ['openDirectory', 'multiSelections'] }
    : { title: 'Add files', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Documents', extensions: ['pdf', 'docx', 'xlsx', 'csv', 'pptx', 'txt', 'md', 'html', 'json'] }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled) return { added: 0, errors: [] };
  return knowledge.addPaths(collectionId, r.filePaths, (p) => emit('library:progress', p));
});
handle('kb:website', (collectionId, url, maxPages) => knowledge.addWebsite(collectionId, url, { maxPages, onProgress: (p) => emit('library:progress', p) }));
handle('kb:search', async (q, k, ids) => { const r = await knowledge.search(q, { k, collectionIds: ids }); return { results: [...r], failures: r.failures || [] }; });
// Web search: the Safe search setting comes with every request (validated in websearch.js) and the
// resolved parameters come back with the results.
handle('web:search', async (q, opts = {}) => { const r = await websearch.search(q, { safe: opts?.safeSearch }); return { results: [...r], meta: r.meta }; });
handle('web:images', async (q, opts = {}) => { const list = await websearch.images(String(q || ''), { count: Math.max(1, Math.min(12, Number(opts?.count) || 6)), safe: opts?.safeSearch || 'on', skip: Math.max(0, Math.min(60, Number(opts?.skip) || 0)) }); return list.map((x) => ({ title: x.title, source: x.source, page: x.page, full: x.full, src: `qsmedia://w/${x.file}` })); });
handle('web:videos', async (q, opts = {}) => { const list = await websearch.videos(String(q || ''), { count: Math.max(1, Math.min(12, Number(opts?.count) || 6)), safe: opts?.safeSearch || 'on', skip: Math.max(0, Math.min(60, Number(opts?.skip) || 0)) }); return list.map((x) => ({ title: x.title, source: x.source, page: x.page, duration: x.duration, author: x.author, src: x.src, embed: x.embed })); });
// Live weather — Open-Meteo (keyless, free, no sign-up). Returns a structured forecast
// the chat renders as a visual card: current conditions, an hourly strip and a 7-day row.
handle('web:weather', async (q, opts = {}) => {
  const fetchJson = async (url, ms = 6000) => { const r = await fetch(url, { headers: { 'User-Agent': 'Quicksilver' }, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
  // Work out the place, most specific first: (1) a city named in the question always wins, then
  // (2) the user's saved home location (Settings → Web), then (3) only as a last resort this
  // device's rough IP location. IP geolocation is unreliable (VPN, ISP hub), so it's the fallback.
  let place = '';
  { const m = String(q || '').match(/\b(?:weather|forecast|temperature|temp|rain|snow|humidity|wind|climate)\b[^.?!\n]*?\b(?:in|at|for|near|around)\s+([A-Za-z0-9 .,'’\-]{2,60})/i) || String(q || '').match(/\b(?:in|at|for)\s+([A-Za-z0-9 .,'’\-]{2,60})\b.*\b(?:weather|forecast|temperature)\b/i); if (m) place = m[1].replace(/\b(today|tonight|tomorrow|this (week|weekend)|right now|now|please)\b.*$/i, '').trim(); }
  const saidLocal = /\b(local|here|my (area|location|city|town)|current location|where i am|outside|around me|near me)\b/i.test(q || '');
  if (!place && opts?.place) place = String(opts.place).trim(); // the user's saved home location
  let lat; let lon; let name; let country; let admin; let cc = '';
  if (!place) {
    // No city in the question and no home location saved: fall back to rough IP location.
    try { const ip = await fetchJson('https://ipapi.co/json/', 4000); if (ip && ip.latitude != null) { lat = ip.latitude; lon = ip.longitude; name = ip.city; admin = ip.region; country = ip.country_name; cc = String(ip.country_code || ip.country || '').toUpperCase(); } } catch { /* fall through */ }
  }
  if (lat == null && place) {
    const g = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=en&format=json`);
    const hit = g?.results?.[0]; if (!hit) throw new Error(`Could not find a place called “${place}”. Set your home location in Settings → Web, or say “weather in <your city>”.`);
    lat = hit.latitude; lon = hit.longitude; name = hit.name; admin = hit.admin1; country = hit.country; cc = String(hit.country_code || '').toUpperCase();
  }
  if (lat == null) throw new Error(saidLocal ? 'I don\'t know where you are. Set your home location in Settings → Web, or say “weather in <your city>”.' : 'No location given. Set your home location in Settings → Web, or try “weather in <city>”.');
  // Units precedence: what the question says wins; then the caller's preference (the user's locale
  // or setting); then the country of the place (the US and a few others use °F/mph).
  const qF = /\b(fahrenheit|°f|imperial)\b/i.test(q || '');
  const qC = /\b(celsius|°c|centigrade|metric)\b/i.test(q || '');
  let useF;
  if (qF || qC) useF = qF;
  else if (opts?.units === 'f' || opts?.units === 'c') useF = opts.units === 'f';
  else useF = ['US', 'USA', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH', 'LR'].includes(cc);
  const units = useF ? { t: 'fahrenheit', w: 'mph', p: 'inch', sym: '°F' } : { t: 'celsius', w: 'kmh', p: 'mm', sym: '°C' };
  const u = `temperature_unit=${units.t}&wind_speed_unit=${units.w}&precipitation_unit=${units.p}`;
  const f = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&${u}&timezone=auto&forecast_days=7&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,precipitation&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,wind_speed_10m_max`);
  const nowIso = f.current?.time;
  const hStart = Math.max(0, (f.hourly?.time || []).findIndex((t) => t >= nowIso));
  const hours = [];
  for (let i = hStart; i < Math.min(hStart + 24, (f.hourly?.time || []).length); i += 1) hours.push({ time: f.hourly.time[i], temp: Math.round(f.hourly.temperature_2m[i]), code: f.hourly.weather_code[i], pop: f.hourly.precipitation_probability?.[i] ?? null });
  const days = (f.daily?.time || []).map((d, i) => ({ date: d, code: f.daily.weather_code[i], max: Math.round(f.daily.temperature_2m_max[i]), min: Math.round(f.daily.temperature_2m_min[i]), pop: f.daily.precipitation_probability_max?.[i] ?? null, sunrise: f.daily.sunrise?.[i], sunset: f.daily.sunset?.[i], wind: Math.round(f.daily.wind_speed_10m_max?.[i] ?? 0) }));
  return {
    place: [name, admin && admin !== name ? admin : null, country].filter(Boolean).join(', '),
    unit: units.sym, windUnit: units.w === 'mph' ? 'mph' : 'km/h',
    current: { temp: Math.round(f.current.temperature_2m), feels: Math.round(f.current.apparent_temperature), code: f.current.weather_code, humidity: f.current.relative_humidity_2m, wind: Math.round(f.current.wind_speed_10m), isDay: !!f.current.is_day, precip: f.current.precipitation },
    hours, days,
  };
});
// One solid source for universally-understood information — a Wikipedia summary (keyless). Used
// instead of a broad multi-engine search when the question is encyclopedic, so simple facts come
// from a single trusted place quickly rather than a noisy fan-out across many sites.
handle('web:wiki', async (q) => {
  const term = String(q || '').trim(); if (!term) return null;
  const r = await fetch(`https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&generator=search&gsrlimit=1&gsrsearch=${encodeURIComponent(term)}&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exchars=1500&origin=*`, { headers: { 'User-Agent': 'Quicksilver' }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const pages = j?.query?.pages; if (!pages) return null;
  const p = Object.values(pages).sort((a, b) => (a.index || 0) - (b.index || 0))[0];
  if (!p || !p.extract) return null;
  return { title: p.title, text: p.extract, url: p.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(String(p.title).replace(/ /g, '_'))}` };
});
handle('kb:peek', (q) => knowledge.peek(q));
// Paste text straight into a knowledge base (notes, a policy, an email).
handle('kb:addText', (collectionId, name, text) => knowledge.addTexts(collectionId, [{ name: String(name || 'Note').slice(0, 120), text: String(text || '') }]));

// ---------- studio (photo & video) ----------
handle('media:gallery', () => media.gallery().map((g) => ({ ...g, url: `qsmedia://g/${g.id}` })));
handle('media:remove', (id) => media.removeFromGallery(id));
handle('media:saveDataUrl', (dataUrl, meta) => { const g = media.saveDataUrl(dataUrl, meta); return { ...g, url: `qsmedia://g/${g.id}` }; });
handle('media:importPath', async (p) => {
  const ext = path.extname(p).slice(1).toLowerCase();
  const kind = /^(mp4|mov|webm|mkv|avi|m4v)$/.test(ext) ? 'video' : /^(mp3|wav|m4a|aac|flac|ogg|opus|wma)$/.test(ext) ? 'audio' : 'image';
  const dest = path.join(media.mediaDir(), `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${ext}`);
  fs.copyFileSync(p, dest);
  const g = media.addToGallery({ kind, file: dest, title: path.basename(p) });
  return { ...g, url: `qsmedia://g/${g.id}` };
});
const mediaJobs = new Map();
handle('media:generate', (jobId, req) => {
  jobId = String(jobId || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 64); // it becomes part of file names
  if (!jobId) throw new Error('Missing job id.');
  const g = media.gallery();
  // A picture that was asked for but is no longer in the gallery is an error, not a new picture.
  const resolveInput = (id) => { if (!id) return undefined; const f = g.find((x) => x.id === id)?.file; if (!f) throw new Error('That picture is no longer in the gallery.'); return f; };
  let maskFile;
  if (req.maskDataUrl) {
    maskFile = path.join(store.dir('tmp'), `${jobId}-mask.png`);
    fs.writeFileSync(maskFile, Buffer.from(req.maskDataUrl.split(',')[1], 'base64'));
  }
  const p = media.generate(jobId, { ...req, image: resolveInput(req.imageId), mask: maskFile }, {
    onProgress: (f) => emit('media:event', { jobId, type: 'progress', value: f }),
    onStatus: (text) => emit('media:event', { jobId, type: 'status', text }),
  }).then((item) => emit('media:event', { jobId, type: 'done', item: { ...item, url: `qsmedia://g/${item.id}` } }))
    .catch((err) => emit('media:event', { jobId, type: 'error', message: err.message }))
    .finally(() => mediaJobs.delete(jobId));
  mediaJobs.set(jobId, p);
  return true;
});
handle('media:stop', (jobId) => media.stop(jobId));
// A picture from a cloud service, awaited and returned. Services with their own picture endpoint
// (Venice uncensored, Pollinations free, fal, Replicate, Stability) go through cloudmedia; the rest
// (OpenAI, Together…) use the OpenAI /images endpoint.
const CLOUD_MEDIA_PRESETS = ['venice', 'pollinations', 'fal', 'replicate', 'stability'];
handle('media:apiImage', async (providerId, model, req) => {
  const g = media.gallery();
  const input = req.imageId ? `data:image/png;base64,${fs.readFileSync(g.find((x) => x.id === req.imageId).file).toString('base64')}` : undefined;
  const pre = providerId === 'pollinations' ? { id: 'pollinations', preset: 'pollinations', name: 'Pollinations' } : providers.get(providerId);
  if (pre && CLOUD_MEDIA_PRESETS.includes(pre.preset)) {
    const item = await require('./cloudmedia').generate(pre, pre.preset === 'pollinations' ? '' : providers.secretOf(pre.id), input ? 'edit' : 'image', model, { ...req, imageDataUrl: input }, () => {});
    return { ...item, url: `qsmedia://g/${item.id}` };
  }
  const buf = await providers.image(providerId, model, { ...req, image: input, mask: req.maskDataUrl });
  const item = media.saveBuffer(buf, 'png', { prompt: req.prompt, model, mode: input ? 'edit' : 'generate' });
  return { ...item, url: `qsmedia://g/${item.id}` };
});
// Cloud photo, video and music (fal.ai): progress as media events, the file lands in the gallery.
handle('media:cloudModels', () => require('./cloudmedia').SERVICES);
handle('media:cloud', async (jobId, providerId, kind, model, req) => {
  const p = providerId === 'pollinations' ? { id: 'pollinations', preset: 'pollinations', name: 'Pollinations' } : providers.get(providerId);
  if (!p) throw new Error('That connection was removed.');
  const g = media.gallery();
  const src = req.imageId && g.find((x) => x.id === req.imageId);
  const imageDataUrl = src ? `data:image/${/\.png$/i.test(src.file) ? 'png' : 'jpeg'};base64,${fs.readFileSync(src.file).toString('base64')}` : undefined;
  require('./cloudmedia').generate(p, p.preset === 'pollinations' ? '' : providers.secretOf(p.id), kind, model, { ...req, imageDataUrl }, (text) => emit('media:event', { jobId, type: 'status', text }))
    .then((item) => emit('media:event', { jobId, type: 'done', item: { ...item, url: `qsmedia://g/${item.id}` } }))
    .catch((err) => emit('media:event', { jobId, type: 'error', message: err.message }));
  return true;
});
handle('media:editVideo', async (id, ops, jobId) => {
  const g = media.gallery().find((x) => x.id === id);
  if (!g) throw new Error('That video is no longer in the gallery.');
  const item = await media.editVideo(g.file, ops, { onProgress: (v) => emit('media:event', { jobId, type: 'progress', value: v }) });
  return { ...item, url: `qsmedia://g/${item.id}` };
});
handle('media:videoFrames', (id, n) => media.videoFrames(media.gallery().find((x) => x.id === id).file, n));
handle('media:probe', (id) => media.probe(media.gallery().find((x) => x.id === id)?.file));
handle('media:frame', async (id, at) => {
  const item = await media.extractFrame(media.gallery().find((x) => x.id === id).file, at);
  return { ...item, url: `qsmedia://g/${item.id}` };
});
// Meme battle's template pictures (Drake, Distracted Boyfriend…): from Imgflip's public list of
// popular memes the first time, then kept on this PC so they work offline too.
let imgflipList = null;
handle('memes:image', async (id, fallbackUrl) => {
  if (!/^\d{1,12}$/.test(String(id))) throw new Error('Unknown meme template.');
  const dir = path.join(store.dir('media'), 'meme-templates');
  fs.mkdirSync(dir, { recursive: true });
  const kept = fs.readdirSync(dir).find((f) => f.startsWith(`${id}.`));
  const asData = (f) => `data:image/${/\.png$/i.test(f) ? 'png' : 'jpeg'};base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`;
  if (kept) return asData(kept);
  if (require('./offline').isOffline()) throw new Error('offline');
  if (!imgflipList || Date.now() - imgflipList.at > 864e5) {
    try {
      const r = await fetch('https://api.imgflip.com/get_memes', { headers: { 'User-Agent': 'Quicksilver' }, signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      imgflipList = { at: Date.now(), byId: Object.fromEntries((j?.data?.memes || []).map((m) => [String(m.id), m.url])) };
    } catch { imgflipList = { at: Date.now(), byId: {} }; }
  }
  const url = imgflipList.byId[String(id)] || fallbackUrl;
  if (!/^https:\/\/i\.imgflip\.com\/[\w.-]+\.(jpe?g|png)$/i.test(String(url || ''))) throw new Error('No picture for that template.');
  const res = await fetch(url, { headers: { 'User-Agent': 'Quicksilver' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok || !/^image\//.test(res.headers.get('content-type') || '')) throw new Error(`The template picture returned HTTP ${res.status}.`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 6 * 1024 * 1024) throw new Error('That template picture is too large.');
  const file = `${id}.${/\.png$/i.test(url) ? 'png' : 'jpg'}`;
  fs.writeFileSync(path.join(dir, file), buf);
  return asData(file);
});
handle('media:dataUrl', (id) => {
  const g = media.gallery().find((x) => x.id === id);
  const ext = path.extname(g.file).slice(1).toLowerCase();
  return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${fs.readFileSync(g.file).toString('base64')}`;
});
handle('media:export', async (id) => {
  const g = media.gallery().find((x) => x.id === id);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.basename(g.file) });
  if (r.canceled || !r.filePath) return false;
  fs.copyFileSync(g.file, r.filePath);
  return true;
});
// Audio, video and photo tools (see avtools.js). Jobs report through the same events as Studio.
const avtools = require('./avtools');
const toolJob = (jobId, work) => {
  work({ onProgress: (v) => emit('media:event', { jobId, type: 'progress', value: v }) })
    .then((item) => emit('media:event', { jobId, type: 'done', item: { ...item, url: `qsmedia://g/${item.id}` } }))
    .catch((err) => emit('media:event', { jobId, type: 'error', message: err.message }));
  return true;
};
handle('tools:run', (jobId, kind, op, src) => toolJob(jobId, (o) => avtools.run(kind, op, src, o)));
handle('tools:speak', (jobId, text, opts) => toolJob(jobId, (o) => avtools.speak(text, { ...opts, ...o })));
handle('tools:voices', () => avtools.voices());
handle('tools:saveWav', async (dataUrl, meta) => { const g = await avtools.saveWav(dataUrl, meta); return { ...g, url: `qsmedia://g/${g.id}` }; });

// Apps made by the "Build an app" skills open in their own window: sandboxed, no access to
// Quicksilver or your files, and no network (the page must be self-contained).
handle('app:preview', async (html, title) => {
  const file = path.join(store.dir('tmp'), `app-${Date.now().toString(36)}.html`);
  fs.writeFileSync(file, String(html));
  const w = new BrowserWindow({ width: 1100, height: 800, title: `${String(title || 'App').slice(0, 60)} · Quicksilver`, autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: `app-preview-${Date.now()}` } });
  w.webContents.session.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|blob|about|devtools):/.test(d.url) }));
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('file:')) ev.preventDefault(); });
  w.on('closed', () => fs.rmSync(file, { force: true }));
  await w.loadFile(file);
  return true;
});
handle('media:reveal', (id) => shell.showItemInFolder(media.gallery().find((x) => x.id === id).file));

// ---------- engines ----------
handle('engines:list', async () => {
  const hw = await hardware.detect();
  const out = {};
  for (const kind of ['llama', 'sd']) {
    const active = engines.resolve(kind, hw);
    out[kind] = { installed: engines.installed(kind).map((e) => ({ ...e, version: engines.version(e.bin) })), available: engines.available(kind), active: active?.variant || null, choice: store.config().engine[kind] };
  }
  return out;
});
handle('engines:install', async (kind, variant) => {
  const r = await engines.install(kind, variant, (p) => emit('engines:progress', { kind, variant, ...p }));
  llama.stopAll();
  return r;
});
handle('engines:cancel', (kind, variant) => engines.cancelInstall(kind, variant));
handle('engines:remove', (kind, variant) => { llama.stopAll(); engines.remove(kind, variant); return true; });

// ---------- files ----------
handle('file:saveText', async (name, text) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, text);
  return true;
});
handle('file:saveXlsx', async (name, rows) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: [{ name: 'Excel workbook', extensions: ['xlsx'] }] });
  if (r.canceled || !r.filePath) return false;
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Table');
  rows.forEach((row, i) => {
    const added = ws.addRow(row.map((v) => (i > 0 && /^-?[\d,]*\.?\d+%?$/.test(String(v).trim()) && !/^0\d/.test(String(v).trim()) ? Number(String(v).replace(/[,%]/g, '')) : v)));
    if (i === 0) added.font = { bold: true };
  });
  ws.columns.forEach((c) => { c.width = Math.min(50, Math.max(10, ...rows.map((r) => String(r[c.number - 1] ?? '').length + 2))); });
  await wb.xlsx.writeFile(r.filePath);
  return true;
});
handle('export:file', async (format, { markdown, html, title }) => {
  const ext = { docx: 'docx', pptx: 'pptx', pdf: 'pdf', md: 'md' }[format];
  const names = { docx: 'Word document', pptx: 'PowerPoint presentation', pdf: 'PDF', md: 'Markdown' };
  const safe = String(title || 'Quicksilver').replace(/[^\w .-]/g, '').trim().slice(0, 80) || 'Quicksilver';
  const r = await dialog.showSaveDialog(win, { defaultPath: `${safe}.${ext}`, filters: [{ name: names[format], extensions: [ext] }] });
  if (r.canceled || !r.filePath) return false;
  const exporters = require('./exporters');
  if (format === 'docx') await exporters.toDocx(markdown, r.filePath, { title });
  else if (format === 'pptx') await exporters.toPptx(markdown, r.filePath, { title });
  else if (format === 'pdf') await exporters.toPdf(html, r.filePath, { title });
  else fs.writeFileSync(r.filePath, markdown);
  shell.showItemInFolder(r.filePath);
  return true;
});
// ---------- diagnostics ----------
// Recent errors and warnings (no chats, no files, no keys) so a problem report can include them.
const recentErrors = [];
for (const level of ['error', 'warn']) {
  const orig = console[level].bind(console);
  console[level] = (...a) => { recentErrors.push(`${new Date().toISOString()} ${level}: ${a.map((x) => (x instanceof Error ? x.stack || x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ').slice(0, 600)}`); if (recentErrors.length > 100) recentErrors.shift(); orig(...a); };
}
process.on('uncaughtException', (e) => console.error('uncaught', e));
async function diagnostics() {
  const os = require('node:os');
  const hw = await hardware.detect().catch(() => null);
  const lines = [`Quicksilver ${app.getVersion()} · ${os.type()} ${os.release()} ${os.arch()} · Electron ${process.versions.electron}`, `Made: ${new Date().toISOString()}`, ''];
  if (hw) lines.push('## This PC', `CPU: ${os.cpus()[0]?.model} (${os.cpus().length} threads)`, `Memory: ${hw.ramGB.toFixed(1)} GB (${(hw.freeRamGB || 0).toFixed(1)} GB free)`, `Graphics: ${(hw.gpus || []).map((g) => `${g.name} ${g.vramGB.toFixed(1)} GB`).join(', ') || 'none found'}`, '');
  const cfg = store.config();
  lines.push('## Settings', `Offline: ${Boolean(cfg.offline)} · VPN only: ${Boolean(cfg.vpnOnly)} · Calibration: ${JSON.stringify(cfg.calib || {})}`, '');
  lines.push('## Engines', ...['llama', 'sd', 'whisper'].map((k) => { try { const e = engines.resolve(k, hw || {}); return `${k}: ${e ? `${e.variant || ''} ${e.source || ''} ${e.bin ? engines.version(e.bin) : ''}` : 'none'}`; } catch (err) { return `${k}: ${err.message}`; } }), '');
  lines.push('## Models', ...models.list().map((m) => `${m.name} · ${m.kind} · ${m.catalogId || 'custom'} · ${((m.size || 0) / 1e9).toFixed(2)} GB · ${m.source || 'downloaded'} · files ${Object.values(m.files || {}).every((f) => fs.existsSync(f)) ? 'ok' : 'MISSING'}`), '');
  lines.push('## Stacks and fusions', ...complete.stacks().map((s) => `${s.name}: ${[...(s.members?.drafters || []), s.members?.judge, s.members?.vision].filter(Boolean).join(', ')} (${s.members?.mode || 'blend'})`), '');
  lines.push('## Connectors on', integrations.list().filter((c) => c.enabled).map((c) => c.name).join(', ') || 'none', '');
  lines.push('## Running engines', ...llama.status().map((s) => `${path.basename(s.file)} · ${s.layers} layers on GPU · ctx ${s.ctx} · ${s.ready ? 'running' : 'stopped'}`), '');
  for (const t of llama.logTails()) lines.push(`## Engine log: ${t.file}`, t.lines, '');
  lines.push('## Recent errors', ...(recentErrors.length ? recentErrors : ['none']), '');
  // The last picture or video that failed: the engine's command line and what it said.
  try { lines.push('## Create: last failure', fs.readFileSync(path.join(store.dir('logs'), 'create-last-failure.log'), 'utf8').slice(-6000)); } catch { lines.push('## Create: last failure', 'none'); }
  return lines.join('\n');
}
// The speed helpers for the Liquid Edition's pictures and video: which are here, and (when
// asked) fetching the missing ones in the background.
handle('media:helpers', (fetch) => (fetch ? media.fetchHelpers() : { got: [], have: media.helpers() }));
handle('disk:info', () => {
  try {
    const s = fs.statfsSync(store.dir('models'));
    return { freeBytes: s.bfree * s.bsize, totalBytes: s.blocks * s.bsize, modelsBytes: models.list().reduce((t, m) => t + (m.size || 0), 0) };
  } catch { return null; }
});
handle('diag:text', () => diagnostics());
handle('diag:save', async () => {
  const r = await dialog.showSaveDialog(win, { defaultPath: `Quicksilver-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`, filters: [{ name: 'Text', extensions: ['txt'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, await diagnostics());
  shell.showItemInFolder(r.filePath);
  return true;
});
handle('shell:open', (url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });
// Giant models (Your PC → Giant models): colibri, optional.
const giant = require('./giant');
handle('giant:info', async () => ({ ...giant.fit(await hardware.detect()), ...giant.status() }));
handle('giant:install', async () => { const r = await giant.install(await hardware.detect(), (text) => emit('app:event', { kind: 'giant', text })); emit('app:event', { kind: 'giant', text: '' }); return r; });
handle('giant:start', () => giant.start((text) => emit('app:event', { kind: 'giant', text })));
handle('giant:stop', () => giant.stop());
// Torrent downloads (Your Crew → Downloads).
const torrents = require('./torrents');
handle('torrents:list', () => torrents.list());
handle('torrents:add', (src) => torrents.add(src));
handle('torrents:act', (id, what) => torrents.act(String(id), String(what)));
handle('torrents:search', (q, kind) => torrents.search(q, { kind }));
handle('torrents:seed', (on) => { store.saveConfig({ torrents: { ...(store.config().torrents || {}), seed: Boolean(on) } }); return true; });
handle('torrents:pickFolder', async () => { const r = await dialog.showOpenDialog(win, { title: 'Where should downloads go?', defaultPath: torrents.defaultFolder(), properties: ['openDirectory', 'createDirectory'] }); return r.canceled || !r.filePaths[0] ? null : torrents.setFolder(r.filePaths[0]); });
handle('torrents:pickFile', async () => { const r = await dialog.showOpenDialog(win, { title: 'Pick a .torrent file', filters: [{ name: 'Torrent files', extensions: ['torrent'] }], properties: ['openFile'] }); return r.canceled ? null : r.filePaths[0] || null; });
// Unfinished downloads carry on a little after start-up (only when there are some).
setTimeout(() => { if ((store.config().torrents?.list || []).some((t) => !t.done && !t.paused)) torrents.resumeSaved().catch(() => {}); }, 20000).unref?.();
handle('shell:openPath', (p) => { const f = path.resolve(String(p || '')); if (fs.existsSync(f)) return shell.openPath(f); return 'not found'; });
// Send what Quicksilver made to your cloud storage (Google Drive, OneDrive, Dropbox).
handle('cloud:targets', () => integrations.cloudTargets());
handle('cloud:sendAnswer', async (dest, format, { markdown, html, title }) => {
  const ext = { docx: 'docx', pptx: 'pptx', pdf: 'pdf', md: 'md' }[format] || 'md';
  const safe = String(title || 'Quicksilver').replace(/[^\w .-]/g, '').trim().slice(0, 80) || 'Quicksilver';
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'qs-cloud-'));
  const file = path.join(dir, `${safe}.${ext}`);
  try {
    const exporters = require('./exporters');
    if (ext === 'docx') await exporters.toDocx(markdown, file, { title });
    else if (ext === 'pptx') await exporters.toPptx(markdown, file, { title });
    else if (ext === 'pdf') await exporters.toPdf(html, file, { title });
    else fs.writeFileSync(file, markdown);
    return await integrations.cloudUpload(dest, file);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
handle('cloud:sendMedia', async (dest, id) => {
  const g = media.gallery().find((x) => x.id === id);
  if (!g) throw new Error('That item is gone.');
  return integrations.cloudUpload(dest, g.file);
});
// Share by email: opens your email app with the subject and text filled in (nothing is sent by Quicksilver).
handle('share:email', ({ subject, body }) => shell.openExternal(`mailto:?subject=${encodeURIComponent(String(subject || '').slice(0, 200))}&body=${encodeURIComponent(String(body || '').slice(0, 2400))}`));

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 900, minHeight: 600,
    title: 'Quicksilver',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    backgroundColor: '#0b1020',
    webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  win.setMenuBarVisibility(false);
  // Spell check in the message box and every text field: misspelt words are underlined, and a
  // right-click offers corrections, "Add to dictionary", and cut / copy / paste.
  try {
    const ses = win.webContents.session;
    if (process.platform !== 'win32' && process.platform !== 'darwin') {
      const want = [app.getLocale(), 'en-US'].filter((l) => ses.availableSpellCheckerLanguages.includes(l));
      if (want.length) ses.setSpellCheckerLanguages([...new Set(want)]);
    }
  } catch {}
  win.webContents.on('context-menu', (_e, params) => {
    const { Menu, MenuItem } = require('electron');
    const menu = new Menu();
    if (params.misspelledWord) {
      for (const s of (params.dictionarySuggestions || []).slice(0, 6)) menu.append(new MenuItem({ label: s, click: () => win.webContents.replaceMisspelling(s) }));
      if (!params.dictionarySuggestions?.length) menu.append(new MenuItem({ label: 'No suggestions', enabled: false }));
      menu.append(new MenuItem({ label: `Add "${params.misspelledWord}" to dictionary`, click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) }));
      menu.append(new MenuItem({ type: 'separator' }));
    }
    if (params.isEditable) {
      menu.append(new MenuItem({ role: 'cut', enabled: params.editFlags.canCut }));
      menu.append(new MenuItem({ role: 'copy', enabled: params.editFlags.canCopy }));
      menu.append(new MenuItem({ role: 'paste', enabled: params.editFlags.canPaste }));
      menu.append(new MenuItem({ role: 'selectAll' }));
    } else if (params.selectionText) menu.append(new MenuItem({ role: 'copy' }));
    if (menu.items.length) menu.popup({ window: win });
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (ev) => ev.preventDefault());
}

// ---------- deep links ----------
// "Open in Quicksilver" from a web page: quicksilver://model/<owner>/<repo> adds that Hugging Face
// model, quicksilver://space/<owner>/<repo> opens that Space's run panel — the desktop-app
// integration Hugging Face model pages use. Safe: only two shapes, both owner/name, nothing else.
const { parseDeepLink } = require('./deeplink');
try { if (process.defaultApp && process.argv[1]) app.setAsDefaultProtocolClient('quicksilver', process.execPath, [path.resolve(process.argv[1])]); else app.setAsDefaultProtocolClient('quicksilver'); } catch {}
let pendingDeepLink = parseDeepLink((process.argv || []).find((a) => String(a).startsWith('quicksilver://')) || '');
const routeDeepLink = (urlOrObj) => { const d = typeof urlOrObj === 'string' ? parseDeepLink(urlOrObj) : urlOrObj; if (!d) return; if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); emit('app:deeplink', d); } else pendingDeepLink = d; };
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else {
  app.on('second-instance', (_e, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } const link = (argv || []).find((a) => String(a).startsWith('quicksilver://')); if (link) routeDeepLink(link); });
  app.on('open-url', (e, url) => { e.preventDefault(); routeDeepLink(url); });
}
handle('app:consumeDeepLink', () => { const d = pendingDeepLink; pendingDeepLink = null; return d || null; });

if (gotLock) app.whenReady().then(() => { try { require('./guide').start(); require('./catalog-remote').start(() => emit('app:event', { kind: 'catalog' })); } catch {} }).then(() => {
  // Gallery files are served to the interface by id only, never by arbitrary path.
  protocol.handle('qsmedia', (req) => {
    // Pictures from the web, downloaded by the picture search (qsmedia://w/<file>).
    if (new URL(req.url).host === 'w') {
      const name = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''));
      const f = path.join(store.dir('tmp'), 'web-images', name);
      if (!/^[a-f0-9]{20}\.(jpg|png|webp|gif)$/.test(name) || !fs.existsSync(f)) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(f).toString());
    }
    const id = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''));
    const g = media.gallery().find((x) => x.id === id);
    if (!g) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(g.file).toString(), { headers: req.headers });
  });
  createWindow();
  apiserver.start();
  phone.start(emit);
  updater.init(emit);
  // On an NVIDIA PC, fetch the fast CUDA engine in the background so the graphics card is actually
  // used (the included engine can fall back to the processor on the newest cards). Runs once.
  setTimeout(() => { hardware.detect().then((hw) => engines.autoInstallBest(hw, (d) => emit('app:event', d))).catch(() => {}); }, 8000);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', () => { try { require('./torrents').stopAll(); } catch {} try { require('./giant').stop(); } catch {} llama.stopAll(); media.stopAll(); apiserver.stop(); phone.stop(); mcp.disconnectAll(); });
app.on('window-all-closed', () => { llama.stopAll(); media.stopAll(); if (process.platform !== 'darwin') app.quit(); });
