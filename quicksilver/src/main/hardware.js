// Works out what this PC has: memory, processor, graphics card(s) and video memory.
// Sources, best first: nvidia-smi (NVIDIA), llama-server --list-devices (any GPU the engine can use),
// then the operating system's own list of graphics adapters (names only).
const os = require('node:os');
const { execFile } = require('node:child_process');
const engines = require('./engines');

function run(cmd, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve(err && !stdout ? null : `${stdout || ''}\n${stderr || ''}`);
    });
  });
}

// nvidia-smi is usually on PATH, but on a fresh Windows install it often isn't even though the
// driver is fine, so we also try its known install locations before giving up.
function smiPaths() {
  if (process.platform !== 'win32') return ['nvidia-smi'];
  const sysroot = process.env.SystemRoot || 'C:\\Windows';
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pfw = process.env['ProgramW6432'] || pf;
  return ['nvidia-smi', `${sysroot}\\System32\\nvidia-smi.exe`, `${pfw}\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe`, `${pf}\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe`];
}
async function nvidia() {
  let out = null;
  for (const bin of smiPaths()) { out = await run(bin, ['--query-gpu=name,memory.total,memory.free', '--format=csv,noheader,nounits']); if (out && /\d/.test(out)) break; }
  if (!out) return [];
  return out.split('\n').map((l) => l.split(',').map((s) => s.trim())).filter((p) => p.length === 3 && Number(p[1]))
    .map(([name, total, free]) => ({ name, vramGB: Number(total) / 1024, freeGB: Number(free) / 1024, vendor: 'nvidia' }));
}

// Known graphics-memory sizes by card name — a safety net so a recognised discrete card is still
// used for AI when neither nvidia-smi nor the engine could report its memory (e.g. a brand-new card
// on a fresh driver). The engine still falls back to the processor if it genuinely can't use it.
function vramByName(name) {
  const n = String(name).toLowerCase();
  const map = [
    [/\b(rtx\s*)?5090\b/, 32], [/\b(rtx\s*)?5080\b/, 16], [/\b(rtx\s*)?5070\s*ti\b/, 16], [/\b(rtx\s*)?5070\b/, 12], [/\b(rtx\s*)?5060\s*ti\b/, 16], [/\b(rtx\s*)?5060\b/, 8], [/\b(rtx\s*)?5050\b/, 8],
    [/\b(rtx\s*)?4090\b/, 24], [/\b(rtx\s*)?4080\b/, 16], [/\b(rtx\s*)?4070\s*ti\s*super\b/, 16], [/\b(rtx\s*)?4070\s*ti\b/, 12], [/\b(rtx\s*)?4070\b/, 12], [/\b(rtx\s*)?4060\s*ti\b/, 8], [/\b(rtx\s*)?4060\b/, 8],
    [/\b(rtx\s*)?3090\b/, 24], [/\b(rtx\s*)?3080\s*ti\b/, 12], [/\b(rtx\s*)?3080\b/, 10], [/\b(rtx\s*)?3070\b/, 8], [/\b(rtx\s*)?3060\s*ti\b/, 8], [/\b(rtx\s*)?3060\b/, 12], [/\b(rtx\s*)?3050\b/, 8],
    [/\b(rtx\s*)?2080\s*ti\b/, 11], [/\b(rtx\s*)?2080\b/, 8], [/\b(rtx\s*)?2070\b/, 8], [/\b(rtx\s*)?2060\b/, 6],
    [/\bgtx\s*1080\s*ti\b/, 11], [/\bgtx\s*1080\b/, 8], [/\bgtx\s*1070\b/, 8], [/\bgtx\s*1660\b/, 6], [/\bgtx\s*1650\b/, 4],
    [/\brx\s*7900\s*xtx\b/, 24], [/\brx\s*7900\s*xt\b/, 20], [/\brx\s*7800\s*xt\b/, 16], [/\brx\s*7700\s*xt\b/, 12], [/\brx\s*6900\b/, 16], [/\brx\s*6800\b/, 16], [/\brx\s*6700\b/, 12], [/\barc\s*(a|b)7[0-9]0\b/, 16], [/\barc\s*(a|b)5[0-9]0\b/, 8],
  ];
  for (const [re, gb] of map) if (re.test(n)) return gb;
  return 0;
}

// Lines like "  Vulkan0: NVIDIA GeForce RTX 4070 (12282 MiB, 11000 MiB free)"
async function llamaDevices(bin) {
  if (!bin) return [];
  const out = await run(bin, ['--list-devices'], 20000);
  if (!out) return [];
  const list = [];
  for (const line of out.split('\n')) {
    const m = line.match(/^\s*([A-Za-z]+\d+):\s*(.+?)\s*\((\d+)\s*MiB,\s*(\d+)\s*MiB free\)/);
    if (m) list.push({ name: m[2], backend: m[1].replace(/\d+$/, ''), vramGB: Number(m[3]) / 1024, freeGB: Number(m[4]) / 1024, vendor: /nvidia|geforce|rtx|quadro/i.test(m[2]) ? 'nvidia' : /amd|radeon/i.test(m[2]) ? 'amd' : /intel|arc/i.test(m[2]) ? 'intel' : 'other' });
  }
  return list;
}

async function osAdapters() {
  if (process.platform === 'win32') {
    const out = await run('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name']);
    return out ? out.split('\n').map((s) => s.trim()).filter(Boolean) : [];
  }
  if (process.platform === 'darwin') {
    const out = await run('system_profiler', ['SPDisplaysDataType']);
    const m = out?.match(/Chipset Model:\s*(.+)/g) || [];
    return m.map((s) => s.replace(/Chipset Model:\s*/, '').trim());
  }
  const out = await run('sh', ['-c', 'lspci 2>/dev/null | grep -iE "vga|3d|display"']);
  return out ? out.split('\n').map((s) => s.replace(/^.*?:\s*/, '').trim()).filter(Boolean) : [];
}

let cache = null;
let cacheAt = 0;

async function detect({ fresh = false } = {}) {
  if (cache && !fresh && Date.now() - cacheAt < 60000) return cache;
  const cpus = os.cpus();
  const hw = {
    platform: process.platform,
    arch: process.arch,
    ramGB: os.totalmem() / 1024 ** 3,
    freeRamGB: os.freemem() / 1024 ** 3,
    cpu: cpus[0]?.model?.trim() || 'Unknown processor',
    cores: cpus.length,
    gpus: [],
    vramGB: 0,
    vramFreeGB: 0,
    nvidia: false,
    unifiedMemory: process.platform === 'darwin' && process.arch === 'arm64',
    adapters: [],
  };
  const llama = engines.resolve('llama', null);
  let gpus = await nvidia();          // nvidia-smi: safe, does not initialise Vulkan
  hw.adapters = await osAdapters();   // WMI / lspci: safe, does not initialise Vulkan
  // The general-purpose Vulkan engine can crash the graphics driver — and reboot the whole PC — the
  // moment it initialises on the newest NVIDIA cards (RTX 50-series / Blackwell). So on one of those
  // we NEVER run the engine's device probe: nvidia-smi and the card name already tell us what we need.
  // The probe only runs when it is safe — not a 50-series, or a CUDA engine (which supports these cards).
  const safeNames = [...gpus.map((g) => g.name), ...hw.adapters].join(' | ');
  const isBlackwell = /(nvidia|geforce|rtx)/i.test(safeNames) && /\b(rtx\s*)?50[1-9]0\b/i.test(safeNames);
  const engineIsCuda = /cuda/i.test(llama?.variant || '');
  const viaEngine = (isBlackwell && !engineIsCuda) ? [] : await llamaDevices(llama?.bin);
  if (!gpus.length) gpus = viaEngine;
  if (hw.unifiedMemory && !gpus.length) gpus = [{ name: 'Apple GPU (shared memory)', vramGB: hw.ramGB * 0.7, freeGB: hw.freeRamGB * 0.7, vendor: 'apple' }];
  // Last resort: neither nvidia-smi nor the engine reported a usable card, but the operating system
  // names a discrete graphics card we recognise. Use its known memory so it is still offloaded to,
  // instead of silently running everything on the processor. Marked as an estimate.
  if (!gpus.length) {
    for (const a of hw.adapters) {
      const gb = vramByName(a);
      if (!gb) continue;
      gpus.push({ name: a, vramGB: gb, vendor: /nvidia|geforce|rtx|gtx/i.test(a) ? 'nvidia' : /amd|radeon/i.test(a) ? 'amd' : /intel|arc/i.test(a) ? 'intel' : 'other', estimated: true });
    }
    if (gpus.length) hw.vramEstimated = true;
  }
  // Built-in graphics (Intel UHD/Iris/Arc iGPU, AMD "Radeon Graphics" APUs) share system memory,
  // are rarely faster than the processor and cause most driver crashes, so they are skipped.
  const integrated = (g) => /intel\(r\) (uhd|hd|iris)|intel.*(uhd|iris xe|hd graphics)|^amd radeon\(tm\) graphics|radeon graphics$|radeon\(tm\) (vega|graphics)|llvmpipe|swiftshader|microsoft basic/i.test(g.name);
  hw.integrated = gpus.filter(integrated).map((g) => g.name);
  if (!hw.unifiedMemory) gpus = gpus.filter((g) => !integrated(g));
  hw.gpus = gpus;
  const main = [...gpus].sort((a, b) => b.vramGB - a.vramGB)[0];
  if (main) {
    hw.vramGB = main.vramGB;
    hw.vramFreeGB = main.freeGB ?? main.vramGB;
    hw.vramFreeLive = main.freeGB != null; // a real "free right now" figure, not just the card's size
    hw.gpuName = main.name;
  } else {
    hw.gpuName = hw.integrated[0] ? `${hw.integrated[0]} (built-in, using the processor instead)` : hw.adapters[0] ? `${hw.adapters[0]} (not used for AI)` : 'None found';
  }
  hw.nvidia = gpus.some((g) => g.vendor === 'nvidia') || hw.adapters.some((a) => /nvidia/i.test(a));
  // RTX 50-series (Blackwell) is not reliably driven by the general-purpose Vulkan engine: it can
  // run the processor instead (slow), fail picture/video encoding, or crash the graphics driver hard
  // enough to reboot the PC. When one is present we avoid the Vulkan GPU path until the NVIDIA (CUDA)
  // engine is installed. Match the card name wherever it was found.
  const names = [hw.gpuName || '', ...gpus.map((g) => g.name), ...hw.adapters].join(' | ');
  hw.blackwell = hw.nvidia && /\b(rtx\s*)?50[1-9]0\b/i.test(names);
  hw.engineReady = Boolean(llama);
  hw.readAt = Date.now();
  cache = hw;
  cacheAt = hw.readAt;
  return hw;
}

module.exports = { detect };
