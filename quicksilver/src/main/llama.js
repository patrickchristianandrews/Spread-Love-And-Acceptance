// Runs local text and vision models with llama.cpp's llama-server, one process per loaded model.
// Several models can stay loaded at once while they fit in memory; the least recently used is
// stopped to make room. Each server speaks the OpenAI chat format on 127.0.0.1.
const { spawn, execFile } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const engines = require('./engines');
const hardware = require('./hardware');
const oai = require('./oai');
const speeds = require('./speeds');

// ---------- GGUF header reader (layer count, context length, name) ----------

// Bytes per weight for the common GGML types (block size / weights per block).
const TYPE_BYTES = { 0: 4, 1: 2, 2: 18 / 32, 3: 20 / 32, 6: 22 / 32, 7: 24 / 32, 8: 34 / 32, 10: 84 / 256, 11: 110 / 256, 12: 144 / 256, 13: 176 / 256, 14: 210 / 256, 15: 292 / 256, 30: 2, 39: 17 / 32 };

// GGUF is also the file format of picture and video models (Wan, Flux, SDXL…), their text encoders
// (T5, CLIP), search models (BERT) and speech models. None of those can hold a conversation.
const NOT_CHAT_ARCH = /^(clip|t5|t5encoder|umt5|bert|nomic-bert|nomic-bert-moe|jina-bert-v2|jina-bert-v3|neo-bert|modern-bert|eurobert|whisper|wavtokenizer-dec|wan|flux|sd1|sd2|sdxl|sd3|aura|ltxv|hyvid|cosmos|lumina2|qwen_image|z_image|hidream|chroma|pig|vae|gemma-embedding)$/i;
async function readGguf(file) {
  const fh = await fs.promises.open(file, 'r');
  const CHUNK = 1 << 20;
  let buf = Buffer.alloc(0);
  let fileOff = 0;
  let pos = 0;
  async function need(n) {
    while (buf.length - pos < n) {
      const b = Buffer.alloc(CHUNK);
      const { bytesRead } = await fh.read(b, 0, CHUNK, fileOff);
      if (!bytesRead) throw new Error('Unexpected end of model file');
      fileOff += bytesRead;
      buf = Buffer.concat([buf.subarray(pos), b.subarray(0, bytesRead)]);
      pos = 0;
    }
  }
  const u32 = async () => { await need(4); const v = buf.readUInt32LE(pos); pos += 4; return v; };
  const u64 = async () => { await need(8); const v = Number(buf.readBigUInt64LE(pos)); pos += 8; return v; };
  const str = async () => { const n = await u64(); await need(n); const s = buf.toString('utf8', pos, pos + n); pos += n; return s; };
  const SIZES = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
  async function value(type) {
    if (type === 8) return str();
    if (type === 9) {
      const t = await u32();
      const n = await u64();
      if (t === 8) { for (let i = 0; i < n; i++) await str(); return `[${n} strings]`; }
      const size = SIZES[t];
      if (!size) throw new Error('Unsupported GGUF array');
      let left = n * size;
      while (left > 0) { const step = Math.min(left, CHUNK); await need(step); pos += step; left -= step; }
      return `[${n} values]`;
    }
    const size = SIZES[type];
    await need(size);
    let v;
    switch (type) {
      case 0: v = buf.readUInt8(pos); break; case 1: v = buf.readInt8(pos); break;
      case 2: v = buf.readUInt16LE(pos); break; case 3: v = buf.readInt16LE(pos); break;
      case 4: v = buf.readUInt32LE(pos); break; case 5: v = buf.readInt32LE(pos); break;
      case 6: v = buf.readFloatLE(pos); break; case 7: v = buf.readUInt8(pos) !== 0; break;
      case 10: v = Number(buf.readBigUInt64LE(pos)); break; case 11: v = Number(buf.readBigInt64LE(pos)); break;
      case 12: v = buf.readDoubleLE(pos); break;
    }
    pos += size;
    return v;
  }
  try {
    await need(4);
    if (buf.toString('ascii', 0, 4) !== 'GGUF') throw new Error('Not a GGUF model file');
    pos = 4;
    await u32(); // version
    const tensorCount = await u64();
    const kvCount = await u64();
    const meta = {};
    for (let i = 0; i < kvCount; i++) {
      const key = await str();
      const type = await u32();
      meta[key] = await value(type);
    }
    const arch = meta['general.architecture'];
    // Tensor list: the data of the last tensor must end inside the file, or the download was cut off.
    let lastOff = -1; let lastN = 0; let lastType = 0;
    for (let i = 0; i < tensorCount; i++) {
      await str();
      const dims = await u32();
      let n = 1;
      for (let d = 0; d < dims; d++) n *= await u64();
      const type = await u32();
      const off = await u64();
      if (off >= lastOff) { lastOff = off; lastN = n; lastType = type; }
    }
    const align = Number(meta['general.alignment']) || 32;
    const here = fileOff - (buf.length - pos);
    const dataStart = Math.ceil(here / align) * align;
    const size = (await fh.stat()).size;
    const needBytes = tensorCount ? dataStart + lastOff + Math.floor(lastN * (TYPE_BYTES[lastType] || 0)) : 0;
    return {
      name: meta['general.name'],
      architecture: arch,
      layers: meta[`${arch}.block_count`],
      experts: Number(meta[`${arch}.expert_count`]) || 0,
      contextLength: meta[`${arch}.context_length`],
      isProjector: arch === 'clip' || Boolean(meta['clip.has_vision_encoder']),
      // (An embedding model built on a chat architecture says so with a pooling type.)
      chat: !NOT_CHAT_ARCH.test(String(arch || '')) && !meta['clip.has_vision_encoder'] && meta[`${arch}.pooling_type`] == null,
      size,
      complete: size >= needBytes,
      needBytes,
    };
  } finally {
    await fh.close();
  }
}

// ---------- server pool ----------

const servers = new Map(); // key -> { proc, port, file, sizeGB, lastUsed, ready, log }

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

// ---------- the reading cache ----------
// Before a model is unloaded (to make room, after a while unused, or to grow its memory), what it
// has already read (the conversation, the instructions) is saved to disk; when the same model
// loads again it is put back, so the next answer starts without re-reading the whole chat. On a
// PC without a graphics card re-reading is most of the wait. Uses llama.cpp's own slot save and
// restore; engines without it just skip this.
const cacheDir = () => { const d = path.join(require('./store').dir('tmp'), 'reading-cache'); fs.mkdirSync(d, { recursive: true }); return d; };
const cacheName = (file, ctx) => `${require('node:crypto').createHash('sha1').update(`${file}|${ctx}`).digest('hex').slice(0, 16)}.bin`;
const savedReading = new Map(); // model file -> { name, ctx, at }
async function slotCall(s, pathAndQuery, body, ms) {
  const res = await fetch(`http://127.0.0.1:${s.port}${pathAndQuery}`, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json().catch(() => ({}));
}
async function saveReading(s) {
  if (!s?.slotCache || s.exited || s.loading) return;
  try {
    const slots = await slotCall(s, '/slots', null, 3000);
    const used = (x) => Number(x?.n_past ?? x?.n_ctx_used ?? x?.next_token?.[0]?.n_past ?? x?.prompt_tokens ?? 0);
    const best = (Array.isArray(slots) ? slots : []).filter((x) => !x.is_processing).sort((a, b) => used(b) - used(a))[0];
    if (!best || used(best) < 64) return; // nothing worth keeping
    const name = cacheName(s.file, s.ctx);
    await slotCall(s, `/slots/${best.id ?? 0}?action=save`, { filename: name }, 20000);
    savedReading.set(s.file, { name, ctx: s.ctx, at: Date.now() });
    // Keep the newest few: each is the size of what the model had read.
    const all = fs.readdirSync(cacheDir()).map((f) => ({ f, t: fs.statSync(path.join(cacheDir(), f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const old of all.slice(6)) { fs.rmSync(path.join(cacheDir(), old.f), { force: true }); for (const [k, v] of savedReading) if (v.name === old.f) savedReading.delete(k); }
  } catch { /* an engine without slot saving, or a busy one: just unload */ }
}
async function restoreReading(s) {
  const saved = savedReading.get(s.file);
  if (!s.slotCache || !saved || !fs.existsSync(path.join(cacheDir(), saved.name))) return false;
  try {
    // (Saved at another size: the cache is put back into the bigger memory, it still fits.)
    await slotCall(s, '/slots/0?action=restore', { filename: saved.name }, 60000);
    s.restored = true;
    return true;
  } catch { savedReading.delete(s.file); return false; }
}
// Unload a model, keeping what it had read.
async function park(key, why) {
  const s = servers.get(key);
  if (!s || s.parking) return;
  s.parking = why;
  try { await saveReading(s); } finally { if (servers.get(key) === s) stop(key); }
}

function stop(key) {
  const s = servers.get(key);
  if (!s) return;
  servers.delete(key);
  s.stopped = true; // on purpose (unloaded, replaced, removed): not a graphics-card failure
  try { s.proc.kill(); } catch {}
}
// A model that is answering right now is never unloaded or reloaded underneath its answer.
const isBusy = (s) => (s.busy || 0) > 0;
async function whenFree(s, maxMs = 15 * 60 * 1000) {
  const until = Date.now() + maxMs;
  while (isBusy(s) && !s.exited && Date.now() < until) await new Promise((r) => setTimeout(r, 200));
}
function stopAll() { for (const k of [...servers.keys()]) stop(k); }
// Graphics memory held by loaded chat models, and a way to hand it back: pictures and video need
// the room. Every loaded model that is not answering right now is unloaded from the card (it
// loads again when you next chat); one in the middle of an answer is left alone.
const gpuHeld = () => [...servers.values()].reduce((t, s) => t + (s.exited ? 0 : s.vramGB || 0), 0);
function releaseGpu() {
  let n = 0;
  for (const [k, s] of [...servers.entries()]) if ((s.vramGB || 0) > 0 && !isBusy(s)) { stop(k); n++; }
  return n;
}
// The same for ordinary memory (a PC without a graphics card keeps its models there): every loaded
// model that is not answering right now is unloaded. Returns how many were, and how much they held.
async function releaseIdle() {
  let n = 0; let gb = 0;
  for (const [k, s] of [...servers.entries()]) if (!isBusy(s) && !s.exited) { gb += s.sizeGB || 0; await park(k, 'picture'); n++; }
  return { n, gb };
}
const ramHeld = () => [...servers.values()].reduce((t, s) => t + (s.exited ? 0 : s.sizeGB || 0), 0);
// Stops one model (every copy of it that's running), giving its memory back to the PC.
function stopFile(file) { let n = 0; for (const [k, s] of [...servers.entries()]) if (s.file === file) { stop(k); n++; } return n; }

async function waitReady(s, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (s.exited) throw new Error(lastError(s.log) || 'The engine stopped while loading the model.');
    try {
      const r = await fetch(`http://127.0.0.1:${s.port}/health`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('The model took too long to load.');
}

// The engine's last line is usually just "exiting due to model loading error"; the cause is
// a few lines earlier. Pick the most specific line and drop the timestamp and source prefixes.
function lastError(log) {
  const lines = log.join('').split('\n').map((l) => l.trim()).filter(Boolean);
  const clean = (l) => l.replace(/^[\d.:]+\s+[A-Z]\s+/, '').replace(/^(srv|main|common_init_from_params|llama_model_load(_from_file_impl)?|llama_init_from_model|load_model|gguf_init_from_file(_impl)?|ggml_\w+|clip_\w+|mtmd_\w+)\s*:?\s*/i, '').trim();
  const generic = /exiting due to|server_run|failed to load model, '|main: exiting|^error: failed to/i;
  const specific = [...lines].reverse().filter((l) => !generic.test(l));
  const hit = specific.find((l) => /error loading model|not within the file bounds|unexpected end|failed to (read|open|allocate|create)|out of memory|ErrorOutOfDeviceMemory|unknown model architecture|unsupported|invalid|corrupt|cannot|unable/i.test(l))
    || [...lines].reverse().find((l) => /error|failed/i.test(l));
  return hit ? clean(hit) : lines.slice(-2).join(' ');
}

// Graphics memory held by Quicksilver's loaded models that must still be taken off the hardware
// reading. The reading is up to a minute old: a model loaded before it was taken is already in
// its "free" figure (taking it off again would push the next model onto the processor for no
// reason); one loaded after it is not (leaving it out would overfill the card). Where the card
// reports no live free figure, every loaded model counts.
function countedVram(list, hw) {
  return list.reduce((t, s) => t + (hw.vramFreeLive && s.startedAt && hw.readAt && s.startedAt <= hw.readAt ? 0 : (s.vramGB || 0)), 0);
}
// How many layers go on the graphics card: all if it fits, else a share, else none.
function gpuLayers(model, info, hw, setting, otherVramGB = 0) {
  if (setting === 0 || setting === 'cpu') return 0;
  if (!hw.vramGB) return 0;
  const sizeGB = (info.size + (model.mmprojSize || 0)) / 1024 ** 3;
  // otherVramGB: graphics memory held by Quicksilver's other loaded models that the free-memory
  // reading does not already include (see countedVram).
  const free = (hw.vramFreeGB || hw.vramGB) * 0.9 - 0.8 - otherVramGB;
  if (free <= 0.5) return 0;
  if (sizeGB <= free) return 999;
  const layers = info.layers || 32;
  return Math.max(0, Math.floor((layers * free) / sizeGB));
}

// Which options this engine build understands (llama.cpp renames some now and then), read once
// from its --help.
const helpCache = new Map();
function engineHelp(bin) {
  if (!helpCache.has(bin)) helpCache.set(bin, new Promise((resolve) => execFile(bin, ['--help'], { windowsHide: true, timeout: 15000, maxBuffer: 4 << 20 }, (_e, out, err) => resolve(`${out || ''}${err || ''}`))));
  return helpCache.get(bin);
}
// The speculative-decoding options for this engine build, or null if it has none.
async function draftArgs(bin, draftFile, onGpu) {
  const help = await engineHelp(bin);
  const has = (flag) => help.includes(flag);
  if (!has('--model-draft') && !has('-md,')) return null;
  const args = ['--model-draft', draftFile];
  if (has('--gpu-layers-draft')) args.push('--gpu-layers-draft', onGpu ? '999' : '0');
  if (has('--spec-draft-n-max')) args.push('--spec-draft-n-max', '16');
  else if (/--draft-max\b(?![^\n]*removed)/.test(help)) args.push('--draft-max', '16');
  if (has('--spec-draft-n-min')) args.push('--spec-draft-n-min', '2');
  else if (/--draft-min\b(?![^\n]*removed)/.test(help)) args.push('--draft-min', '2');
  return args;
}

// Whether this engine build can keep a mixture-of-experts model's experts in normal memory.
const moeCache = new Map();
function cpuMoe(bin) { return moeCache.get(bin); }
async function checkCpuMoe(bin) { if (!moeCache.has(bin)) moeCache.set(bin, (await engineHelp(bin)).includes('--n-cpu-moe')); return moeCache.get(bin); }

// Models that failed to start with an 8-bit KV cache (they get a normal cache from then on),
// and models that failed to start with a draft model.
const kvPlain = new Set();
const noDraft = new Set();
const noLogprobs = new Set(); // engines that refused to report word probabilities

// Loads the rest of a stack's team in the background while the first model is writing, but only
// when everything fits in memory at once (never pushing out a model that's in use).
async function prefetch(list, { contextSize = 8192, gpu = 'auto' } = {}) {
  const hw = await hardware.detect();
  const budget = Math.max(hw.vramGB, 0) + hw.ramGB * 0.7 - 2;
  const loadedGB = [...servers.values()].reduce((t, s) => t + s.sizeGB, 0);
  const todo = list.filter((m) => !isLoaded(m.file));
  const needGB = todo.reduce((t, m) => t + (m.size || 0) / 1024 ** 3, 0);
  if (!todo.length || loadedGB + needGB > budget) return false;
  for (const m of todo) await ensure(m, { contextSize: Math.min(contextSize || 8192, 8192), gpu }).catch(() => {});
  return true;
}

// Context: the memory a model sets aside for the conversation. Reserving the maximum (often
// 32K tokens) wastes gigabytes on short chats, so each request asks for the smallest size that
// fits it, from these steps; the server is restarted bigger only when a chat grows past it.
const CTX_STEPS = [4096, 8192, 16384, 32768, 65536, 131072];
function contextFor(messages, maxTokens = 2048, limit = 32768) {
  const chars = messages.reduce((n, msg) => n + (typeof msg.content === 'string' ? msg.content.length : (msg.content || []).reduce((k, p) => k + (p.text?.length || 0) + (p.type === 'image_url' ? 3000 : 0), 0)), 0);
  const need = Math.ceil(chars / 3.2) + Math.min(maxTokens || 2048, 8192) + 512;
  return Math.min(limit, CTX_STEPS.find((c) => c >= need) || CTX_STEPS[CTX_STEPS.length - 1]);
}

// Keep a conversation inside the context the model is ALREADY loaded with, by dropping the oldest
// turns (never the system instructions) when it would otherwise overflow. This is what lets a model
// stay loaded as a chat grows: without it the context would have to be enlarged, which means killing
// the server and loading the model again from disk — the "it reloads on every message" slowness.
// reserveChars: extra prompt text that isn't in `messages` but still counts against the context,
// above all the tool definitions (their JSON schemas) sent alongside a tools request — without
// reserving room for them a long chat with tools loaded overflows ("request … exceeds … context").
function fitToContext(messages, ctx, maxTokens = 2048, reserveChars = 0) {
  if (!ctx || !Array.isArray(messages) || messages.length <= 1) return messages;
  const budget = Math.max(1024, Math.max(1024, ctx - Math.min(maxTokens || 2048, 8192) - 512) * 3.2 - Math.max(0, reserveChars));
  const cost = (m) => (typeof m.content === 'string' ? m.content.length : (m.content || []).reduce((k, p) => k + (p.text?.length || 0) + (p.type === 'image_url' ? 3000 : 0), 0)) + 8;
  if (messages.reduce((n, m) => n + cost(m), 0) <= budget) return messages;
  const sys = messages.filter((m) => m.role === 'system');
  const rest = messages.filter((m) => m.role !== 'system');
  let used = sys.reduce((n, m) => n + cost(m), 0);
  const kept = [];
  for (let i = rest.length - 1; i >= 0; i--) {
    const c = cost(rest[i]);
    if (kept.length && used + c > budget) break; // always keep at least the latest message
    used += c; kept.unshift(rest[i]);
  }
  return [...sys, ...kept];
}

// Models nobody has used for a while are unloaded, giving the memory back to the PC. How long is
// a setting (Settings → Chat → Keep models loaded): minutes, 0 = until Quicksilver closes, or
// automatic: 2 hours with 32 GB of memory or more, 1 hour with 16 GB, else 20 minutes. Reloading
// a model from disk is what makes a chat you already used slow to start again.
let hwCache = null;
hardware.detect().then((h) => { hwCache = h; }).catch(() => {});
function idleMs() {
  let v;
  try { v = require('./store').config().keepLoaded; } catch {}
  if (v === 0) return Infinity;
  if (Number.isFinite(v) && v > 0) return v * 60 * 1000;
  const ram = hwCache?.ramGB || 0;
  return (ram >= 32 ? 120 : ram >= 16 ? 60 : 20) * 60 * 1000;
}
setInterval(() => { const ms = idleMs(); for (const [k, s] of [...servers.entries()]) if (!isBusy(s) && !s.parking && Date.now() - s.lastUsed > ms) park(k, 'idle').catch(() => {}); }, 60 * 1000).unref?.();

// Starting a model with room for a longer chat costs a little memory but saves a full reload when
// the chat grows: with plenty of memory to spare it starts at 16K or 32K tokens (never above your
// Conversation memory setting), instead of the smallest size that fits the first message.
function roomyContext(asked, limit, headroomGB) {
  const roomy = headroomGB >= 6 ? 32768 : headroomGB >= 1.5 ? 16384 : 8192;
  return Math.max(asked, Math.min(roomy, limit || 16384));
}

// Starts (or reuses) a server for a model. model = { id, file, mmproj?, ctx? }
// Callers for the same model take turns: when a chat opens, the warm-up, the read-ahead and the
// message itself all ask at once, and without this each would start its own copy (leaving
// untracked engines running) or stop the one another caller was still loading.
const loading = new Map(); // model file -> the latest ensure in progress
async function ensure(model, opts = {}) {
  const key = model.file;
  const prev = loading.get(key);
  const run = (prev ? prev.catch(() => {}) : Promise.resolve()).then(() => ensureNow(model, opts));
  loading.set(key, run);
  try { return await run; } finally { if (loading.get(key) === run) loading.delete(key); }
}
async function ensureNow(model, { contextSize = 8192, limit, gpu = 'auto', onStatus } = {}) {
  // One running copy per model, whoever asks (a chat, the warm-up when a chat opens, a stack
  // step): once it's loaded it is reused, never loaded a second time. A model whose graphics
  // card failed earlier stays on the processor for every caller.
  if (cpuOnly.has(model.file)) gpu = 0;
  const key = model.file;
  if (model.draft && noDraft.has(model.file)) model = { ...model, draft: null };
  const existing = servers.get(key);
  // (Reloaded only if the chat outgrew its memory, or you switched it to "Processor only".)
  if (existing && !existing.exited && existing.ctx >= Math.min(contextSize, existing.maxCtx || contextSize) && !(gpu === 0 && existing.layers > 0)) {
    existing.lastUsed = Date.now();
    await existing.ready;
    return existing;
  }
  // Its context was too small for this conversation: restart it bigger, once it has finished
  // any answer it is writing.
  if (existing) { await whenFree(existing); if (servers.get(key) === existing) await park(key, 'grow'); }
  const hw = await hardware.detect();
  const engine = engines.resolve('llama', hw);
  if (!engine) throw new Error('The text engine is missing. Reinstall Quicksilver, or download an engine in Settings → Engines.');
  let info;
  try { info = await readGguf(model.file); } catch (err) { throw damaged(model, err.message); }
  if (!info.complete) throw damaged(model, `the file is ${(info.size / 1024 ** 3).toFixed(2)} GB but should be at least ${(info.needBytes / 1024 ** 3).toFixed(2)} GB`);
  const sizeGB = info.size / 1024 ** 3;

  // Make room: stop least recently used servers until this one fits alongside the rest.
  const budget = Math.max(hw.vramGB, 0) + hw.ramGB * 0.7 - 2;
  const used = () => [...servers.values()].reduce((t, s) => t + s.sizeGB, 0);
  const chatModel = [...servers.values()].filter((s) => s.lastChat).sort((a, b) => b.lastChat - a.lastChat)[0];
  while (servers.size && used() + sizeGB > budget) {
    const oldest = [...servers.entries()].filter(([, s]) => !isBusy(s) && !s.loading).sort((a, b) => (a[1] === chatModel) - (b[1] === chatModel) || a[1].lastUsed - b[1].lastUsed)[0]; // (one still loading is being waited for: not idle)
    if (!oldest) break; // everything loaded is answering: load alongside rather than cut an answer off
    await park(oldest[0], 'memory');
  }

  const headroomGB = budget - used() - sizeGB;
  const want = roomyContext(contextSize, limit, headroomGB);
  const ctx = Math.min(want, info.contextLength || want);
  const otherVram = countedVram([...servers.values()], hw);
  let ngl = gpuLayers(model, info, hw, gpu, otherVram);
  // Safety for the newest NVIDIA cards (RTX 50-series / Blackwell): the general-purpose Vulkan engine
  // can crash the graphics driver — and the whole PC — or simply fail to load on these cards. Until
  // the NVIDIA (CUDA) engine is installed, run on the processor instead of risking a crash. CUDA is
  // downloaded automatically for these cards; once it is in place this no longer applies.
  if (ngl > 0 && hw.blackwell && !/cuda/i.test(engine.variant || '') && gpu !== 'gpu') ngl = 0;
  // The model's working memory (KV cache) is stored at 8-bit: about half the memory, with no
  // noticeable change in answers. Engines that can't do it get a normal cache instead.
  let kvq = !kvPlain.has(model.file);
  let useDraft = Boolean(model.draft && fs.existsSync(model.draft));
  if (info.experts > 1 && ngl > 0 && ngl < 999) await checkCpuMoe(engine.bin);
  let mine = null; // the server this call started
  // Stopped on purpose while it was loading ("Stop all models", removed, replaced): that is not
  // a failed start, so nothing is retried and nothing is learned about the model from it.
  const halted = () => { const e = new Error(`${model.name || 'The model'} was stopped while it was loading. Send the message again.`); e.code = 'stopped'; return e; };
  const stopMine = () => { if (!mine) return; if (servers.get(key) === mine) stop(key); else { mine.stopped = true; try { mine.proc.kill(); } catch {} } mine = null; };
  const start = async (layers) => {
    const port = await freePort();
    // --cache-reuse lets follow-up messages and stack steps reuse text the model already read.
    const args = ['-m', model.file, '--host', '127.0.0.1', '--port', String(port), '-c', String(ctx), '-ngl', String(layers), '--jinja', '--cache-reuse', '256'];
    // On the processor, keep the graphics card out of it completely (a broken or built-in GPU
    // driver can otherwise still fail the load even with no layers on it).
    if (!layers) args.push('--device', 'none');
    const help = await engineHelp(engine.bin);
    const canCache = /--slot-save-path/.test(help) && !model.embedding && !model.rerank;
    if (canCache) args.push('--slot-save-path', cacheDir());
    if (model.embedding) args.push('--embedding');
    if (model.rerank) args.push('--reranking');
    if (kvq && !model.embedding && !model.rerank) args.push('--cache-type-k', 'q8_0', '--cache-type-v', 'q8_0');
    // Flash attention computes attention in one fused, memory-light pass: faster, and it frees
    // memory so models stay loaded instead of reloading. Only the modern "auto" form is used, so
    // the engine turns it on where it's known to be safe and skips it otherwise.
    if (/-fa\b[^\n]*\bauto\b|--flash-attn[^\n]*\bauto\b/i.test(await engineHelp(engine.bin))) args.push('-fa', 'auto');
    // Mixture-of-experts models (like Qwen3 30B-A3B) that don't fit on the graphics card: keep
    // every layer's shared part on the card and only the experts that don't fit in memory, instead
    // of moving whole layers. Each word only uses a few experts, so this is often 2-3x faster.
    if (layers > 0 && layers < 999 && info.experts > 1 && cpuMoe(engine.bin)) {
      const blocks = info.layers || 32;
      const onCard = Math.max(0, Math.floor((layers - 0.12 * blocks) / 0.88));
      args[args.indexOf('-ngl') + 1] = '999';
      args.push('--n-cpu-moe', String(Math.max(1, blocks - onCard)));
    }
    // Speculative decoding with a small same-family model (see catalog.draftFor).
    if (useDraft) { const da = await draftArgs(engine.bin, model.draft, layers > 0); if (da) args.push(...da); else useDraft = false; }
    if (model.mmproj) args.push('--mmproj', model.mmproj);
    if (layers >= 999 && hw.vramGB - sizeGB >= 2 && (await engineHelp(engine.bin)).includes('--ubatch-size')) args.push('-b', '2048', '-ub', '1024');
    const proc = spawn(engine.bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const blocks = info.layers || 32;
    const vramGB = layers >= 999 ? sizeGB : layers ? (sizeGB * Math.min(layers, blocks)) / blocks : 0;
    const s = { proc, port, file: model.file, draft: useDraft ? model.draft : null, sizeGB, vramGB, startedAt: Date.now(), lastUsed: Date.now(), log: [], ctx, maxCtx: info.contextLength || ctx, layers, exited: false, slotCache: canCache };
    const keep = (d) => { s.log.push(d.toString()); if (s.log.length > 200) s.log.shift(); };
    proc.stdout.on('data', keep);
    proc.stderr.on('data', keep);
    proc.on('exit', () => { s.exited = true; if (servers.get(key) === s) servers.delete(key); });
    proc.on('error', (e) => { s.exited = true; s.log.push(String(e)); });
    servers.set(key, s);
    mine = s;
    s.loading = true;
    s.ready = waitReady(s, 600000);
    try { await s.ready; } finally { s.loading = false; }
    if (await restoreReading(s)) onStatus?.(`${model.name || 'Model'} loaded; picking up where it left off…`);
    return s;
  };
  const t0 = Date.now();
  const tick = setInterval(() => onStatus?.(`Loading ${model.name || 'model'} into memory… ${Math.round((Date.now() - t0) / 1000)} s (only the first time)`), 1000);
  onStatus?.(`Loading ${model.name || 'model'} into memory${ngl ? '' : ' (on the processor)'}…`);
  try {
    try {
      try {
        return await start(ngl);
      } catch (err) {
        if (mine?.stopped) throw halted();
        if (!useDraft || err?.code === 'damaged') throw err;
        // The draft model didn't work with this one: run without it from now on.
        stopMine(); useDraft = false; noDraft.add(model.file);
        return await start(ngl);
      }
    } catch (err) {
      if (err?.code === 'stopped' || mine?.stopped) throw halted();
      if (!kvq || err?.code === 'damaged') throw err;
      // This engine or device couldn't use the 8-bit cache: remember that, and use a normal one.
      stopMine(); kvq = false; kvPlain.add(model.file);
      return await start(ngl);
    }
  } catch (err) {
    if (err?.code === 'stopped' || mine?.stopped) { mine = null; throw halted(); }
    stopMine();
    if (ngl > 0 && err?.code !== 'damaged') {
      // Didn't fit on the graphics card: try again on the processor.
      onStatus?.(`Retrying ${model.name || 'model'} on the processor…`);
      try { return await start(0); } catch (e2) { stopMine(); throw friendly(e2); }
    }
    throw friendly(err);
  } finally {
    clearInterval(tick);
  }
}

function damaged(model, why) {
  const e = new Error(`${model.name || 'This model'}'s file is incomplete or damaged (${why}), usually because the download was cut off. Open Models → On this PC and press Repair to fix it.`);
  e.code = 'damaged';
  return e;
}

function friendly(err) {
  const msg = String(err?.message || err);
  if (err?.code === 'damaged') return err;
  if (/not within the file bounds|unexpected end|tensor data|failed to read|corrupt|invalid magic|truncat/i.test(msg)) return new Error(`The model file is incomplete or damaged (${msg}). Open Models → On this PC and press Repair to download it again.`);
  if (/unknown model architecture|unsupported model/i.test(msg)) return new Error(`This model needs a newer engine (${msg}). Update it in Settings → Engines.`);
  if (/failed to open|no such file|cannot open/i.test(msg)) return new Error(`Quicksilver couldn't open the model file (${msg}). If it was moved or deleted, remove it under Models and add it again.`);
  if (/out of memory|failed to allocate|ErrorOutOfDeviceMemory|cudaMalloc/i.test(msg)) return new Error('Not enough memory to load this model. Try a smaller model, close other apps, or lower the context size.');
  if (/mmproj|clip/i.test(msg)) return new Error(`The vision part of this model failed to load: ${msg}`);
  return new Error(msg);
}

// Models that failed on the graphics card this session run on the processor from then on.
const cpuOnly = new Set();
const GPU_FAILURE = /decode|eval|vk::|vulkan|device lost|ErrorDeviceLost|CUDA error|ggml_backend|out of memory|failed to allocate|HTTP 5\d\d|Internal Server Error/i;
// A connection that dropped says nothing by itself: it is a graphics-card fault only when the
// engine has died (a long wait for the first word used to be taken for one).
const CONN_LOST = /socket hang up|fetch failed|ECONNRESET|ECONNREFUSED|EPIPE|terminated|\baborted\b/i;
// Stop is honoured while a model is still loading: the wait ends at once, and the model goes
// on loading in the background, ready for the next message.
function untilStopped(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const stopped = () => { const e = new Error('This operation was aborted'); e.name = 'AbortError'; return e; };
    if (signal.aborted) { promise.catch(() => {}); reject(stopped()); return; }
    const onAbort = () => reject(stopped());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

// Some chat templates (Qwen3.5's among them) refuse a system message anywhere but first. Quicksilver
// often adds a short instruction just before the latest message (the working to answer from, a
// role, tool results); here every such instruction goes at the start of the next user message,
// right where it applies (marked <instructions>), and the system messages at the start become one.
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((p) => p.type === 'text').map((p) => p.text).join('\n') : String(c ?? ''));
function tidyRoles(messages) {
  if (!messages.some((m, i) => m.role === 'system' && i > 0)) return messages;
  const lead = []; let i = 0;
  while (i < messages.length && messages[i].role === 'system') lead.push(textOf(messages[i++].content));
  const out = []; let notes = [];
  for (; i < messages.length; i++) {
    const m = messages[i];
    if (m.role === 'system') { notes.push(textOf(m.content)); continue; }
    if (notes.length && m.role === 'user') {
      const note = `<instructions>\n${notes.join('\n\n')}\n</instructions>`; notes = [];
      out.push({ ...m, content: Array.isArray(m.content) ? [{ type: 'text', text: note }, ...m.content] : `${note}\n\n${textOf(m.content)}` });
      continue;
    }
    out.push(m);
  }
  if (notes.length) out.push({ role: 'user', content: `<instructions>\n${notes.join('\n\n')}\n</instructions>` });
  return lead.length ? [{ role: 'system', content: lead.join('\n\n') }, ...out] : out;
}

// Streams a chat from a local model. messages are OpenAI-format (images as image_url parts).
// If the graphics card fails before any text arrives, the model restarts on the processor
// and the request is retried once.
async function* chat(model, opts) {
  const { temperature, maxTokens, contextSize, gpu, signal, onStatus, level, tools, noThink } = opts;
  let messages = tidyRoles(opts.messages);
  const hasImages = messages.some((m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url'));
  if (hasImages && !model.mmproj) throw new Error(`${model.name} can't see images. Use a vision model or a stack with a vision member.`);
  const useGpu = cpuOnly.has(model.file) ? 0 : gpu;
  let produced = false;
  let srv = null;
  try {
    // Load at a STABLE context (the roomy size for this PC, capped by the memory limit) instead of
    // one sized to the current message. A size that grows with the chat means the model is killed
    // and reloaded from disk whenever the chat gets longer — the "runs like the first time on every
    // message" bug. With a fixed context we instead trim the oldest turns (fitToContext, below) so
    // the same loaded server keeps answering.
    const ctxLimit = contextSize || 16384;
    const s = await untilStopped(ensure(model, { contextSize: Math.min(ctxLimit, 8192), limit: ctxLimit, gpu: useGpu, onStatus }), signal);
    srv = s;
    // Tool definitions ride along with the request but aren't in `messages`; reserve room for them
    // (with a little margin) so a long chat with tools loaded doesn't overflow the context.
    const toolReserve = tools && tools.length ? Math.round(JSON.stringify(tools).length * 1.1) : 0;
    messages = fitToContext(messages, s.ctx, maxTokens, toolReserve);
    s.busy = (s.busy || 0) + 1;
    s.lastUsed = Date.now();
    s.lastChat = Date.now();
    onStatus?.('');
    for await (const ev of oai.streamChat({
      baseUrl: `http://127.0.0.1:${s.port}/v1`,
      // Quick effort turns off "thinking" on models that support the switch (e.g. Qwen3).
      // Repetition guards: small models can loop ("wait, let me recheck…") until the length limit;
      // a light repeat penalty and the DRY sampler stop that without changing normal answers.
      body: { messages, temperature, max_tokens: maxTokens, cache_prompt: true, ...(noLogprobs.has(model.file) || tools?.length ? {} : { logprobs: true }), repeat_penalty: 1.07, dry_multiplier: 0.8, dry_base: 1.75, dry_allowed_length: 3, ...(tools?.length ? { tools } : {}), ...(level === 'quick' || noThink ? { chat_template_kwargs: { enable_thinking: false }, reasoning_budget: 0 } : {}) },
      signal,
    })) {
      produced = true;
      if (ev.type === 'stats' && model.id) {
        // A real measurement of this model on this PC (see speeds.js).
        try { const hw = await hardware.detect(); const reg = require('./models').get(model.id); if (reg) speeds.record(model.id, ev.tps, ev.tokens, speeds.estimateFor(reg, hw)); } catch {}
      }
      s.lastUsed = Date.now();
      yield ev;
    }
    s.lastUsed = Date.now();
  } catch (err) {
    if (!produced && !signal?.aborted && !noLogprobs.has(model.file) && /logprob|n_probs/i.test(String(err?.message || err))) { noLogprobs.add(model.file); if (srv) { srv.busy = Math.max(0, (srv.busy || 1) - 1); srv = null; } yield* chat(model, opts); return; }
    // A model that was stopped on purpose (Stop model, removed, engine changed) didn't fail on the
    // graphics card: say what happened, and don't move it to the processor.
    if (srv?.stopped && !signal?.aborted && !produced) throw new Error(`${model.name || 'The model'} was stopped before it answered. Send the message again.`);
    const said = String(err?.message || err);
    let gpuFault = GPU_FAILURE.test(said);
    if (!gpuFault && srv && CONN_LOST.test(said) && !signal?.aborted && !produced) {
      // The engine's end is noticed a moment after its connection drops: give it that moment.
      for (let i = 0; i < 12 && !srv.exited; i++) await new Promise((r) => setTimeout(r, 150));
      gpuFault = Boolean(srv.exited);
    }
    if (signal?.aborted || produced || useGpu === 0 || !gpuFault) throw err;
    if (srv) { srv.busy = Math.max(0, (srv.busy || 1) - 1); srv = null; }
    cpuOnly.add(model.file);
    for (const [k, srv] of [...servers.entries()]) if (srv.file === model.file) stop(k);
    onStatus?.(`The graphics card failed with ${model.name}; switching to the processor (slower but reliable)…`);
    yield* chat(model, { ...opts, gpu: 0 });
  } finally {
    if (srv) { srv.busy = Math.max(0, (srv.busy || 1) - 1); srv.lastUsed = Date.now(); }
  }
}

// Reads the conversation into the model's memory without answering (one token), so the real
// question only has to read the new message. Only for a model that's already loaded or loading.
async function prefill(model, rawMessages, { contextSize = 16384, gpu = 'auto' } = {}) {
  let messages = tidyRoles(rawMessages); // the same text the answer will read, so it can reuse it
  const useGpu = cpuOnly.has(model.file) ? 0 : gpu;
  // Load at the same STABLE context the answer will use (not one sized to this message), so reading
  // ahead never forces a reload, and trim to it so the prefilled text matches what the answer sends.
  const s = await ensure(model, { contextSize: Math.min(contextSize || 16384, 8192), limit: contextSize || 16384, gpu: useGpu });
  messages = fitToContext(messages, s.ctx, 4096);
  s.lastUsed = Date.now();
  s.busy = (s.busy || 0) + 1;
  try {
  await fetch(`http://127.0.0.1:${s.port}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages, max_tokens: 1, temperature: 0, cache_prompt: true }), signal: AbortSignal.timeout(180000) }).then((r) => r.text()).catch(() => {});
  } finally { s.busy = Math.max(0, (s.busy || 1) - 1); s.lastUsed = Date.now(); }
  return true;
}

function status() {
  return [...servers.values()].map((s) => ({ file: s.file, draft: s.draft || null, port: s.port, sizeGB: s.sizeGB, vramGB: s.vramGB, layers: s.layers, ctx: s.ctx, ready: !s.exited, idleSec: Math.round((Date.now() - s.lastUsed) / 1000) }));
}
const isLoaded = (file) => [...servers.values()].some((s) => s.file === file && !s.exited);

// The last lines each running engine printed (for "Save diagnostics").
const logTails = () => [...servers.values()].map((s) => ({ file: require('node:path').basename(s.file), lines: s.log.join('').split('\n').slice(-40).join('\n') }));
module.exports = { park, savedReading, tidyRoles, releaseIdle, ramHeld, gpuLayers, countedVram, gpuHeld, releaseGpu, roomyContext, idleMs, readGguf, ensure, prefill, chat, stop, stopAll, stopFile, status, isLoaded, contextFor, fitToContext, prefetch, logTails };
