// Objective model benchmarking. Runs a model on public eval sets with VERIFIABLE answers and scores
// it, so quality is measured, not guessed. Three sets: GSM8K (math), IFEval (instruction-following),
// HumanEval (code). Data is pulled free from the Hugging Face datasets-server (/rows) at run time, no
// key. Grading is done here: a number match for GSM8K, instruction verifiers for IFEval, and running
// the generated function against its unit tests (in an isolated python subprocess) for HumanEval.
'use strict';
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const DS = 'https://datasets-server.huggingface.co/rows';
const SETS = {
  gsm8k: { label: 'GSM8K · math', dataset: 'openai/gsm8k', config: 'main', split: 'test', total: 1319, needsPython: false },
  ifeval: { label: 'IFEval · instructions', dataset: 'google/IFEval', config: 'default', split: 'train', total: 541, needsPython: false },
  humaneval: { label: 'HumanEval · code', dataset: 'openai/openai_humaneval', config: 'openai_humaneval', split: 'test', total: 164, needsPython: true },
};

async function fetchRows(set, offset, length) {
  const s = SETS[set];
  const url = `${DS}?dataset=${encodeURIComponent(s.dataset)}&config=${s.config}&split=${s.split}&offset=${offset}&length=${length}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`Couldn't load ${s.label} data (HTTP ${r.status}). Check the internet.`);
  const j = await r.json();
  return (j.rows || []).map((x) => x.row);
}
// A spread-out random sample (the datasets-server pages by offset).
async function sample(set, n) {
  const s = SETS[set];
  const offset = Math.floor(Math.random() * (Math.max(0, s.total - n) + 1));
  return fetchRows(set, offset, n);
}

function promptFor(set, row) {
  if (set === 'gsm8k') return `Solve this math problem. Show brief working, then end with a line "#### <final number>".\n\n${row.question}`;
  if (set === 'ifeval') return row.prompt;
  if (set === 'humaneval') return `Complete this Python function. Reply with ONLY the full function code (including the def line), no explanation, no markdown fences.\n\n${row.prompt}`;
  return '';
}

// ---------------- grading ----------------
function lastNumber(s) { const m = String(s).replace(/(\d),(\d)/g, '$1$2').match(/-?\d+(?:\.\d+)?/g); return m ? m[m.length - 1] : null; }
function gradeGsm(row, out) {
  const goldSeg = String(row.answer).includes('####') ? String(row.answer).split('####')[1] : row.answer;
  const outSeg = out.includes('####') ? out.split('####').pop() : out;
  const gold = lastNumber(goldSeg), got = lastNumber(outSeg);
  return gold != null && got != null && Number(gold) === Number(got);
}

// IFEval — a solid subset of the official verifiers. Unsupported instructions are skipped (not counted).
const WORDS = (t) => (String(t).trim().match(/\b[\w'-]+\b/g) || []);
const SENTS = (t) => (String(t).replace(/\n/g, ' ').match(/[^.!?]+[.!?]+/g) || []).filter((x) => x.trim().length);
const PARAS = (t) => String(t).split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
function ifCheck(id, kw, out) {
  const t = String(out);
  const K = kw || {};
  switch (id) {
    case 'keywords:existence': return { ok: (K.keywords || []).every((k) => new RegExp(`\\b${escapeRe(k)}\\b`, 'i').test(t)) };
    case 'keywords:frequency': { const c = (t.match(new RegExp(`\\b${escapeRe(K.keyword)}\\b`, 'gi')) || []).length; const r = K.relation; return { ok: r === 'at least' ? c >= K.frequency : r === 'less than' ? c < K.frequency : c === K.frequency }; }
    case 'keywords:forbidden_words': return { ok: (K.forbidden_words || []).every((k) => !new RegExp(`\\b${escapeRe(k)}\\b`, 'i').test(t)) };
    case 'length_constraints:number_words': { const c = WORDS(t).length; const r = K.relation; return { ok: r === 'at least' ? c >= K.num_words : r === 'less than' ? c < K.num_words : true }; }
    case 'length_constraints:number_sentences': { const c = SENTS(t).length; const r = K.relation; return { ok: r === 'at least' ? c >= K.num_sentences : r === 'less than' ? c < K.num_sentences : c === K.num_sentences }; }
    case 'length_constraints:number_paragraphs': { const c = PARAS(t).length; return { ok: c === K.num_paragraphs }; }
    case 'change_case:english_lowercase': return { ok: t === t.toLowerCase() };
    case 'change_case:english_capital': return { ok: t === t.toUpperCase() };
    case 'change_case:capital_word_frequency': { const caps = (t.match(/\b[A-Z][A-Z]+\b/g) || []).length; const r = K.capital_relation; return { ok: r === 'at least' ? caps >= K.capital_frequency : r === 'less than' ? caps < K.capital_frequency : caps === K.capital_frequency }; }
    case 'punctuation:no_comma': return { ok: !t.includes(',') };
    case 'startend:end_checker': return { ok: t.trim().endsWith(String(K.end_phrase || '').trim()) };
    case 'startend:quotation': return { ok: /^\s*".*"\s*$/s.test(t.trim()) };
    case 'detectable_format:number_bullet_lists': { const c = (t.match(/^\s*[*-]\s+/gm) || []).length; return { ok: c === K.num_bullets }; }
    case 'detectable_format:number_highlighted_sections': { const c = (t.match(/\*[^*\n]+\*/g) || []).length; return { ok: c >= K.num_highlights }; }
    case 'detectable_format:title': return { ok: /<<[^>\n]+>>/.test(t) };
    case 'detectable_format:json_format': { try { JSON.parse(t.trim().replace(/^```(json)?|```$/g, '')); return { ok: true }; } catch { return { ok: false }; } }
    case 'detectable_content:number_placeholders': { const c = (t.match(/\[[^\]\n]+\]/g) || []).length; return { ok: c >= K.num_placeholders }; }
    case 'detectable_content:postscript': return { ok: new RegExp(escapeRe(K.postscript_marker || 'P.S.'), 'i').test(t) };
    default: return { ok: null }; // unsupported → not counted
  }
}
function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function gradeIfeval(row, out) {
  const ids = row.instruction_id_list || [];
  const kwargs = row.kwargs || [];
  let supported = 0, passed = 0;
  ids.forEach((id, i) => { const r = ifCheck(id, kwargs[i], out); if (r.ok === null) return; supported++; if (r.ok) passed++; });
  return { supported, passed };
}

// HumanEval — run the generated function + the dataset's unit tests in an isolated python subprocess.
let PY = undefined;
function python() {
  if (PY !== undefined) return PY;
  for (const p of ['python3', 'python']) { try { cp.execSync(`${p} --version`, { stdio: 'ignore' }); PY = p; return p; } catch { /* next */ } }
  PY = null; return null;
}
function extractCode(out, entry) {
  let c = String(out);
  const fence = c.match(/```(?:python)?\s*([\s\S]*?)```/i); if (fence) c = fence[1];
  // If the model didn't include the def line, the caller prepends the prompt.
  return c.trim();
}
function gradeHuman(row, out) {
  const py = python();
  if (!py) return { ok: null, note: 'no-python' };
  let code = extractCode(out, row.entry_point);
  if (!new RegExp(`def\\s+${escapeRe(row.entry_point)}\\b`).test(code)) code = row.prompt + '\n' + code; // prepend signature
  const program = `${code}\n\n${row.test}\n\ncheck(${row.entry_point})\n`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-he-'));
  const file = path.join(dir, 'prog.py');
  try {
    fs.writeFileSync(file, program);
    cp.execFileSync(py, ['-I', '-S', '-B', file], { cwd: dir, timeout: 12000, stdio: 'ignore', env: { PATH: process.env.PATH } });
    return { ok: true };
  } catch { return { ok: false }; }
  finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } }
}

function grade(set, row, out) {
  if (set === 'gsm8k') return gradeGsm(row, out) ? { correct: 1, of: 1 } : { correct: 0, of: 1 };
  if (set === 'ifeval') { const r = gradeIfeval(row, out); return { correct: r.passed, of: r.supported }; }
  if (set === 'humaneval') { const r = gradeHuman(row, out); return r.ok === null ? { correct: 0, of: 0, skipped: r.note } : { correct: r.ok ? 1 : 0, of: 1 }; }
  return { correct: 0, of: 0 };
}

// ---------------- run a model across the chosen sets ----------------
async function collect(single, target, prompt, maxTokens) {
  let text = '';
  for await (const ev of single(target, { messages: [{ role: 'user', content: prompt }], temperature: 0, maxTokens, level: 'quick' })) {
    if ((ev.type === 'text' || ev.type === 'reasoning') && ev.text) text += ev.text;
  }
  return text;
}
// { single, target, sets[], n, onProgress } -> { set: { label, correct, of, skipped, pct, score/10 } }
async function run({ single, target, sets, n, onProgress }) {
  const out = {};
  for (const set of sets) {
    if (!SETS[set]) continue;
    if (SETS[set].needsPython && !python()) { out[set] = { label: SETS[set].label, pct: null, score: null, unavailable: 'Needs Python installed to grade code.' }; continue; }
    let rows;
    try { rows = await sample(set, n); } catch (e) { out[set] = { label: SETS[set].label, pct: null, score: null, error: e.message }; continue; }
    let correct = 0, of = 0, skipped = 0;
    for (let i = 0; i < rows.length; i++) {
      if (onProgress) onProgress({ set, label: SETS[set].label, done: i, total: rows.length });
      let ans = '';
      try { ans = await collect(single, target, promptFor(set, rows[i]), set === 'humaneval' ? 900 : set === 'ifeval' ? 1100 : 600); }
      catch { continue; }
      const g = grade(set, rows[i], ans);
      if (g.skipped) { skipped++; continue; }
      correct += g.correct; of += g.of;
    }
    const pct = of ? Math.round((correct / of) * 100) : null;
    out[set] = { label: SETS[set].label, correct, of, skipped, pct, score: pct == null ? null : Math.round(pct / 10 * 10) / 10 };
    if (onProgress) onProgress({ set, label: SETS[set].label, done: rows.length, total: rows.length });
  }
  return out;
}

// ---------------- 15-task gauntlet (increasing difficulty) ----------------
// A fixed set of 15 built-in tasks, easy -> hard, each with a VERIFIABLE accuracy check
// and a separate 0-100 quality score for how well-formed the answer is (format, length,
// no refusal/boilerplate). Accuracy = did it get the right answer; quality = how good the
// response looks regardless of correctness. No internet needed — prompts and answers are local.
function firstLine(s) { return String(s).split('\n').map((x) => x.trim()).filter(Boolean)[0] || ''; }
function lastLine(s) { const a = String(s).split('\n').map((x) => x.trim()).filter(Boolean); return a[a.length - 1] || ''; }
function numOf(s) { const n = lastNumber(s); return n == null ? null : Number(n); }
function jsonOf(s) { const m = String(s).match(/\{[\s\S]*\}/); return m ? m[0] : String(s); }

const GAUNTLET = [
  { d: 1, cat: 'Arithmetic', short: true, prompt: 'What is 8 + 5? Reply with just the number.', grade: (o) => numOf(o) === 13 },
  { d: 2, cat: 'General knowledge', short: true, prompt: 'What is the capital city of Japan? Reply with just the city name.', grade: (o) => /\btokyo\b/i.test(o) },
  { d: 3, cat: 'Following instructions', short: true, prompt: 'Reply with the word orange in all capital letters, and nothing else.', grade: (o) => /^[^a-z]*ORANGE[^a-z]*$/.test(String(o).trim()) },
  { d: 4, cat: 'Word count', prompt: 'Write a sentence that is exactly five words long.', grade: (o) => WORDS(firstLine(o)).length === 5 },
  { d: 5, cat: 'Simple reasoning', short: true, prompt: 'A car drives at 60 km/h for 3 hours. How far does it travel in km? Reply with just the number.', grade: (o) => numOf(o) === 180 },
  { d: 6, cat: 'Lists', prompt: 'List the three primary colours of light, separated by commas.', grade: (o) => ['red', 'green', 'blue'].every((c) => new RegExp(`\\b${c}\\b`, 'i').test(o)) },
  { d: 7, cat: 'Money maths', short: true, prompt: 'A pen costs $3. You buy 4 pens and pay with a $20 note. How much change do you get, in dollars? Reply with just the number.', grade: (o) => numOf(o) === 8 },
  { d: 8, cat: 'Logic', short: true, prompt: 'All birds have feathers. A robin is a bird. Does a robin have feathers? Answer Yes or No.', grade: (o) => /\byes\b/i.test(lastLine(o) || o) },
  { d: 9, cat: 'JSON format', short: true, json: true, prompt: 'Reply with only this JSON object and nothing else: {"answer": 42}', grade: (o) => { try { return JSON.parse(jsonOf(o)).answer === 42; } catch { return false; } } },
  { d: 10, cat: 'Code', code: true, prompt: 'Write a Python function called square that takes a number n and returns n times n. Reply with only the code.', grade: (o) => /def\s+square\s*\(\s*n\s*\)/.test(o) && /return\s+n\s*(\*\s*n|\*\*\s*2)/.test(o) },
  { d: 11, cat: 'Word problem', short: true, prompt: 'Sarah has 5 boxes with 12 apples in each. She gives away 18 apples. How many apples does she have left? Reply with just the number.', grade: (o) => numOf(o) === 42 },
  { d: 12, cat: 'Ordering', short: true, prompt: 'Tom is taller than Sam. Sam is taller than Uma. Who is the shortest? Reply with just the name.', grade: (o) => /\buma\b/i.test(o) && !/\b(tom|sam)\b/i.test(lastLine(o)) },
  { d: 13, cat: 'Constraint writing', prompt: 'Write one sentence about the ocean that does not contain the letter "e" anywhere.', grade: (o) => { const s = firstLine(o); return WORDS(s).length >= 4 && !/e/i.test(s); } },
  { d: 14, cat: 'Harder code', code: true, prompt: 'Write a Python function is_even(n) that returns True if n is even and False otherwise. Reply with only the code.', grade: (o) => /def\s+is_even\s*\(\s*n\s*\)/.test(o) && /n\s*%\s*2/.test(o) },
  { d: 15, cat: 'Hard reasoning', short: true, prompt: 'A bat and a ball cost $1.10 in total. The bat costs $1.00 more than the ball. How much does the ball cost, in cents? Reply with just the number of cents.', grade: (o) => numOf(o) === 5 },
];

// 0-100, independent of whether the answer was correct: rewards a clean, well-formed reply
// and penalizes emptiness, refusals/boilerplate, rambling, or the wrong shape (no code / bad JSON).
function gauntletQuality(task, out) {
  const t = String(out || '').trim();
  if (!t) return 0;
  let q = 100;
  if (/\b(i can'?t|i cannot|as an ai|i'?m unable|i am unable|i do not have|i'?m sorry)\b/i.test(t.slice(0, 200))) q -= 50;
  const wc = WORDS(t).length;
  if (task.short) { if (wc > 60) q -= 45; else if (wc > 25) q -= 25; else if (wc > 12) q -= 10; }
  else { if (wc < 3) q -= 40; if (wc > 400) q -= 20; }
  if (task.code && !/def\s+\w+\s*\(/.test(t)) q -= 40;
  if (task.json) { try { JSON.parse(jsonOf(t)); } catch { q -= 30; } }
  return Math.max(0, Math.min(100, q));
}

// { single, target, onProgress } -> { items[], correct, of, accuracyPct, qualityAvg }
async function gauntlet({ single, target, onProgress }) {
  const items = [];
  let correct = 0, qsum = 0;
  for (let i = 0; i < GAUNTLET.length; i++) {
    const task = GAUNTLET[i];
    if (onProgress) onProgress({ done: i, total: GAUNTLET.length, cat: task.cat, difficulty: task.d });
    let ans = '', err = null;
    try { ans = await collect(single, target, task.prompt, task.code ? 400 : 300); }
    catch (e) { err = (e && e.message) || String(e); }
    let acc = false;
    try { acc = !err && !!task.grade(ans || ''); } catch { acc = false; }
    const quality = err ? 0 : gauntletQuality(task, ans);
    if (acc) correct++;
    qsum += quality;
    items.push({ n: i + 1, difficulty: task.d, cat: task.cat, prompt: task.prompt, answer: String(ans || '').trim().slice(0, 600), accurate: acc, quality, error: err });
  }
  if (onProgress) onProgress({ done: GAUNTLET.length, total: GAUNTLET.length });
  return { items, correct, of: GAUNTLET.length, accuracyPct: Math.round((correct / GAUNTLET.length) * 100), qualityAvg: Math.round(qsum / GAUNTLET.length) };
}

module.exports = { SETS, fetchRows, sample, promptFor, grade, gradeGsm, gradeIfeval, gradeHuman, python, lastNumber, run, collect, GAUNTLET, gauntlet, gauntletQuality };
