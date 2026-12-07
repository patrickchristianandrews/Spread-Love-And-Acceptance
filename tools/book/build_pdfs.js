#!/usr/bin/env node
/* build_pdfs.js: print the book's one-page packages to designed PDF books in book/pdf/, and write
   book/pdf/manifest.json (pages, size and where every chapter and index term landed), which
   tools/book/build_book.py shows on book/download.html and writes back into the packages' contents.

   Run from the repo root with a local server on the site:
     python3 tools/book/build_book.py
     python3 -m http.server 8142 --bind 127.0.0.1 &
     NODE_PATH=$(npm root -g) node tools/book/build_pdfs.js 8142            (all eight PDFs and sample.pdf)
     NODE_PATH=$(npm root -g) node tools/book/build_pdfs.js 8142 together   (just some of them; "sample" too)
     python3 tools/book/build_book.py        (puts the page counts, sizes and page numbers on the pages)

   How a book is made (the design is /assets/css/book-print.css):
   1. Open the package with the site's scripts held back (only the book, its stylesheets and Google Fonts load).
   2. Draw the "Put it to use" QR codes with the site's own encoder (/assets/js/share-kit.js, TOLShareKit.qr).
   3. Print once, read the text of each page (pdftotext, from poppler-utils) and find the invisible markers
      at each chapter, part, figure and back-matter section, and every page where an index term appears.
   4. Write the page numbers into the contents, the part openers, "This connects to" and the index, and print
      again until the numbers stop moving. Then take the markers out and print the final copy.

   Print structure (bookfixA): the interior is printed without the covers, so page 1 is the half-title (a
   right-hand page) and odd pages are rectos; the title page and each part opener are moved to a recto with a
   blank page where needed. The covers are printed separately (two pages: front, back). tools/book/pdf_finish.py
   (pypdf) then pads the interior to an even page count and writes:
     book/pdf/<book>.pdf                    the screen edition: front cover + interior + back cover, with
                                            bookmarks, the document title, and page labels that match the folios
     book/pdf/print/<book>-interior.pdf     the interior on its own, for a print shop (BOOK_PRINT_KIT=0 skips)
     book/pdf/print/<book>-cover.pdf        the front and back cover on their own
   The figures are inlined as SVG before printing, so their text is set in the book's own fonts.

   The print series (print12): BOOK_SERIES=1 prints the books that tools/book/build_series.py lays out in
   book/print/src/ (6 x 9 in books and an 8.5 x 11 in workbook) into book/print/, with their full-wrap covers, front-cover
   JPGs and book/print/series.json (pages, spine widths, costs). It never touches book/pdf/. Name ids to print just those.
     python3 tools/book/build_series.py
     BOOK_SERIES=1 NODE_PATH=$(npm root -g) node tools/book/build_pdfs.js 8142
     python3 tools/book/build_series.py && python3 tools/book/listing_kdp.py     (page counts onto /book/, the KDP listing)
   The book's name everywhere is series_title in tools/book/series.json.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const PORT = process.argv[2] || '8142';
const ONLY = process.argv.slice(3);
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'book', 'pdf');
const NAMES = ['whole', 'for-yourself', 'together', 'understanding'];
const SITE = 'https://spreadloveandacceptance.com';
const FONTS = new Map();
// book26: the print-shop kit (book/pdf/print/) is retired; set BOOK_PRINT_KIT=1 only to try it out
const PRINT_KIT = process.env.BOOK_PRINT_KIT === '1';
// book26: the one PDF kept for download is the expanded version of the whole book; the other collections are still laid out
// (their page numbers feed the contents and index of the one-page versions) but their PDF files are removed after each run
const KEEP_PDF = new Set(['whole-in-depth']);
const PRINT_OUT = path.join(OUT, 'print');
// the book's one name (print12): series_title in tools/book/series.json
const SERIES_TITLE = JSON.parse(fs.readFileSync(path.join(__dirname, 'series.json'), 'utf8')).series_title;
const AUTHOR_NAME = 'Patrick Christian Andrews';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tol-book-'));

function pageTexts(buf) {
  const f = path.join(TMP, 'p.pdf');
  fs.writeFileSync(f, buf);
  const txt = execFileSync('pdftotext', ['-enc', 'UTF-8', f, '-'], { maxBuffer: 256 * 1024 * 1024 }).toString('utf8');
  const pages = txt.split('\f');
  if (pages.length && pages[pages.length - 1].trim() === '') pages.pop();
  return pages;
}
function pageCount(buf) {
  const f = path.join(TMP, 'c.pdf');
  fs.writeFileSync(f, buf);
  const m = /Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [f]).toString());
  return m ? +m[1] : 0;
}
const markText = k => 'zq' + k.toLowerCase().replace(/[^a-z0-9]/g, 'x') + 'qz';

// book31: the margin codes. Where each marker (.pe-mq, "zqmqx<id>qz") landed in a print: { id: { page, y (mm from the top) } }
function mqMarks(buf) {
  const f = path.join(TMP, 'mq.pdf');
  fs.writeFileSync(f, buf);
  const x = execFileSync('pdftotext', ['-bbox', f, '-'], { maxBuffer: 256 * 1024 * 1024 }).toString('utf8');
  const out = {};
  let page = 0, k = 25.4 / 72, size = null;
  for (const line of x.split('\n')) {
    const pm = /<page width="([\d.]+)" height="([\d.]+)">/.exec(line);
    if (pm) { page++; size = size || [+pm[1] * k, +pm[2] * k]; continue; }
    const wm = /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="[\d.]+" yMax="[\d.]+">([^<]*)<\/word>/.exec(line);
    if (!wm) continue;
    const re = /zqmqx(\d+)qz/g; let m;
    while ((m = re.exec(wm[3]))) if (!(m[1] in out)) out[m[1]] = { page, y: +wm[2] * k };
  }
  return { at: out, size };
}

// book31: lay the margin codes out page by page: the outside margin (right on odd pages, left on even ones), level with
// their line, pushed down so none overlap, and pulled up from the foot of the page when they run past it
const MQ = { outside: 29, code: 18, gap: 3.5, cap: 3.2, space: 2.4, top: 15.24, bottom: 19.05 };
function mqLayout(mqs, at, size, pages) {
  const byPage = {}, missing = [], squeezed = [];
  for (const q of mqs) {
    const a = at[q.id];
    if (!a) { missing.push(q); continue; }
    (byPage[a.page] = byPage[a.page] || []).push(Object.assign({ y: a.y - 1.2 }, q));
  }
  const H = MQ.code + MQ.cap, W = size[0], maxB = size[1] - MQ.bottom;
  const placed = [];
  for (const [pg, list] of Object.entries(byPage)) {
    list.sort((a, b) => a.y - b.y);
    let last = -1e9;
    for (const q of list) { q.t = Math.max(q.y, MQ.top, last + MQ.space); last = q.t + H; }
    let limit = maxB;
    for (let i = list.length - 1; i >= 0; i--) { if (list[i].t + H > limit) list[i].t = limit - H; limit = list[i].t - MQ.space; }
    if (list[0].t < MQ.top - 0.01) squeezed.push(+pg);
    const odd = (+pg) % 2 === 1;
    const x = odd ? W - MQ.outside + MQ.gap : MQ.outside - MQ.gap - MQ.code;
    for (const q of list) placed.push(Object.assign(q, { page: +pg, x }));
  }
  return { placed, missing, squeezed };
}

function mqOverlayHtml(placed, size, pages) {
  const by = {};
  for (const q of placed) (by[q.page] = by[q.page] || []).push(q);
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  let h = '<style>@page mqov{size:' + size[0].toFixed(3) + 'mm ' + size[1].toFixed(3) + 'mm;margin:0;' +
    ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right', 'left-top', 'left-middle', 'left-bottom', 'right-top', 'right-middle', 'right-bottom']
      .map(b => '@' + b + '{content:none;border:0}').join('') + '}' +
    'html,body{background:transparent!important;margin:0!important;padding:0!important}main{margin:0!important;padding:0!important;max-width:none!important;width:auto!important}' +
    '.mqov{page:mqov;position:relative;width:' + size[0].toFixed(3) + 'mm;height:' + size[1].toFixed(3) + 'mm;overflow:hidden;break-after:page;margin:0;padding:0}' +
    '.mqov:last-child{break-after:auto}.mqc{position:absolute;width:' + MQ.code + 'mm;text-align:center;line-height:1}' +
    '.mqc .pe-qr{display:block;width:' + MQ.code + 'mm;height:' + MQ.code + 'mm;background:#fff}.mqc .pe-qr svg{display:block;width:' + MQ.code + 'mm;height:' + MQ.code + 'mm}' +
    '.mqt{display:block;margin-top:.7mm;font-family:"IBM Plex Mono",monospace;font-weight:400;font-size:6.4pt;letter-spacing:0;color:#2B2620;white-space:nowrap}</style>';
  for (let p = 1; p <= pages; p++) {
    h += '<div class="mqov">';
    for (const q of (by[p] || [])) {
      h += '<div class="mqc" style="left:' + q.x.toFixed(2) + 'mm;top:' + q.t.toFixed(2) + 'mm"><span class="pe-qr" data-qr="' + esc(q.u) + '"></span><span class="mqt">' + esc(q.c) + '</span></div>';
    }
    h += '</div>';
  }
  return h;
}

// where each marker lands: { key: pageNumber }
function findMarks(pages, keys) {
  const map = {};
  pages.forEach((t, i) => {
    const flat = t.replace(/\s+/g, '');
    for (const k of keys) if (!(k in map) && flat.includes(markText(k))) map[k] = i + 1;
  });
  return map;
}

// pages where each index term appears, between the first chapter and the back matter
function indexPages(pages, terms, from, to, skip) {
  const out = {};
  for (const [key, rx, cs] of terms) {
    let re;
    try { re = new RegExp('(?<![A-Za-z])(?:' + rx + ')(?![A-Za-z])', cs ? 'g' : 'gi'); } catch (e) { continue; }
    const hits = [];
    for (let p = from; p <= to && p <= pages.length; p++) {
      if (skip.has(p)) continue;
      const t = pages[p - 1].replace(/-\n/g, '-').replace(/\s+/g, ' ');
      const n = (t.match(re) || []).length;
      if (n) hits.push([p, n]);
    }
    if (!hits.length) continue;
    // every page is listed (consecutive pages as a range); a word on very many pages keeps the pages that
    // say it at least twice, so the entry points to where the book dwells on it
    let keep = hits;
    if (hits.length > 30) { const k = hits.filter(h => h[1] >= 2); if (k.length >= 5) keep = k; }
    const nums = keep.map(h => h[0]);
    const parts = [];
    for (let i = 0; i < nums.length; i++) {
      let j = i;
      while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
      parts.push(j > i ? nums[i] + '–' + nums[j] : String(nums[i]));
      i = j;
    }
    out[key] = parts.join(', ');
  }
  return out;
}

async function render(page) {
  // Chromium sometimes fails a very long print when the machine is busy: wait and ask once more
  try { return await printPdf(page); } catch (e) { console.log('  print failed (%s), trying again', e.message.split('\n')[0]); await page.waitForTimeout(3000); return printPdf(page); }
}
function printPdf(page) {
  return page.pdf({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false, outline: true, tagged: false });
}

// only the local site and Google Fonts load; the site's own scripts are held back (share-kit.js draws the QR codes)
async function routeSite(page) {
  await page.route('**/*', async route => {
    const u = route.request().url();
    if (u.startsWith('http://127.0.0.1:' + PORT + '/')) {
      // hold back the site's own scripts: the print edition needs none of the widgets
      if (/\/assets\/js\//.test(u) && !/\/assets\/js\/share-kit\.js/.test(u)) return route.abort();
      return route.continue();
    }
    if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)) {
      // fonts come once, are kept for the next books, and a slow answer is asked again (a missing font file
      // would print in a fallback face)
      if (FONTS.has(u)) return route.fulfill(FONTS.get(u));
      for (let i = 0; i < 4; i++) {
        try {
          const r = await route.fetch({ timeout: 30000 });
          if (r.ok()) { const v = { status: 200, headers: r.headers(), body: await r.body() }; FONTS.set(u, v); return route.fulfill(v); }
        } catch (e) {}
      }
      return route.abort();
    }
    return route.abort();
  });
}

async function makeBook(ctx, file, opts = {}) {
  const t0 = Date.now(), log = m => { if (process.env.BOOK_VERBOSE) console.log('  %s %ds %s', file, Math.round((Date.now() - t0) / 1000), m); };
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('  page error:', e.message));
  await routeSite(page);
  await page.goto(`http://127.0.0.1:${PORT}/book/${file}.html`, { waitUntil: 'load', timeout: 180000 });
  try { await page.evaluate(() => document.fonts && document.fonts.ready); } catch (e) {}
  log('loaded');
  await page.addScriptTag({ url: '/assets/js/share-kit.js' }).catch(() => page.addScriptTag({ path: path.join(ROOT, 'assets/js/share-kit.js') }));
  await page.emulateMedia({ media: 'print' });
  // the print stylesheet brings its own (static) font files: load every face before the first print,
  // or Chromium prints with a fallback font and the page numbers move later
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].map(f => f.load().catch(() => null)));
    await document.fonts.ready;
  });
  const badFonts = await page.evaluate(() => [...document.fonts].filter(f => f.status !== 'loaded' && /U\+0-10FFFF/i.test(f.unicodeRange)).map(f => f.family + ' ' + f.weight + ' ' + f.style));
  if (badFonts.length) console.log('  warning: print fonts not loaded:', badFonts.join(', '));
  log('fonts');
  // the covers are printed on their own (a separate file for a print shop, and the outside of the screen
  // edition); the interior starts at the half-title on page 1
  const covers = await page.evaluate(() => {
    const out = [...document.querySelectorAll('.pe-cover, .pe-backcover')].map(el => el.outerHTML);
    document.querySelectorAll('.pe-cover, .pe-backcover').forEach(el => el.remove());
    const o = document.getElementById('pe-outline');
    return { html: out, meta: o ? JSON.parse(o.textContent) : {} };
  });
  // the figures go into the page as inline SVG, so their text is set in the book's fonts (an <img> can't use them)
  const inlined = await page.evaluate(async () => {
    let n = 0, k = 0;
    for (const img of [...document.querySelectorAll('figure.book-fig img[src$=".svg"]')]) {
      try {
        const txt = await (await fetch(img.getAttribute('src'))).text();
        const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
        const svg = doc.documentElement;
        if (!svg || svg.nodeName.toLowerCase() !== 'svg') continue;
        const pre = 'pesvg' + (++k) + '-';
        const ids = [...svg.querySelectorAll('[id]')].map(e => e.id);
        svg.querySelectorAll('[id]').forEach(e => { e.id = pre + e.id; });
        [svg, ...svg.querySelectorAll('*')].forEach(e => {
          for (const a of [...e.attributes]) {
            let v = a.value;
            if (v.includes('url(#')) v = v.replace(/url\(#([^)]+)\)/g, (m, id) => ids.includes(id) ? 'url(#' + pre + id + ')' : m);
            if (/(^|:)href$/.test(a.name) && v.startsWith('#') && ids.includes(v.slice(1))) v = '#' + pre + v.slice(1);
            if (/^aria-(labelledby|describedby)$/.test(a.name)) v = v.split(/\s+/).map(x => ids.includes(x) ? pre + x : x).join(' ');
            if (v !== a.value) e.setAttribute(a.name, v);
          }
        });
        svg.removeAttribute('width'); svg.removeAttribute('height');
        svg.setAttribute('class', 'pe-svg');
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        if (img.alt) svg.setAttribute('aria-label', img.alt);
        const node = document.importNode(svg, true);
        img.replaceWith(node);
        n++;
      } catch (e) {}
    }
    return n;
  });
  log('inlined ' + inlined + ' figures');
  const prep = await page.evaluate(({ SITE, SERIES_TITLE, sample }) => {
    if (sample) {
      // a short look at the design: the front matter, Part Two's opener, one chapter and the back matter
      const keep = new Set(['chapter-2']);
      document.querySelectorAll('.pe-part').forEach(p => { if (p.id !== 'part-2') p.remove(); });
      document.querySelectorAll('.pe-recto-pad').forEach(p => { if (!/^(titlep|part-2)$/.test(p.getAttribute('data-for'))) p.remove(); });
      document.querySelectorAll('article.pe-ch').forEach(a => { if (!keep.has(a.id)) a.remove(); });
      document.querySelectorAll('.pe-toc-row').forEach(r => {
        const id = (r.querySelector('a') || {}).getAttribute && r.querySelector('a').getAttribute('href').slice(1);
        if (!document.getElementById(id)) r.remove();
      });
      document.querySelectorAll('.pe-lof-list li').forEach(li => { const a = li.querySelector('a'); if (a && !document.getElementById(a.getAttribute('href').slice(1))) li.remove(); });
      document.querySelectorAll('.pe-part-list li').forEach(li => { const a = li.querySelector('a'); if (a && !document.getElementById(a.getAttribute('href').slice(1))) li.remove(); });
      const notes = document.querySelector('.pe-notes');
      if (notes) {
        let on = false;
        [...notes.children].forEach(el => {
          if (el.classList.contains('pe-notes-h')) on = /Chapter II\b/.test(el.textContent) && !/III|IV/.test(el.textContent);
          if ((el.classList.contains('pe-notes-h') || el.classList.contains('pe-refs')) && !on) el.remove();
        });
      }
      document.title = SERIES_TITLE + ': a sample';
    }
    // links work from a PDF on any device
    document.querySelectorAll('a[href^="/"]').forEach(a => a.setAttribute('href', SITE + a.getAttribute('href')));
    // markers for figures and filled-in examples
    document.querySelectorAll('figure.book-fig').forEach(f => {
      // build_omnibus.py numbers each book's figures apart (101, 201, ...) for the print run; the printed number stays
      const n = f.getAttribute('data-fig-n') || (f.querySelector('.book-fig-n') || {}).textContent || '';
      const m = /(\d+)/.exec(n); if (!m) return;
      const s = document.createElement('span'); s.className = 'pe-mark'; s.textContent = 'zqfigx' + m[1] + 'qz'; f.prepend(s);
    });
    document.querySelectorAll('.book-ex-wrap[data-ex-n]').forEach(x => {
      const s = document.createElement('span'); s.className = 'pe-mark'; s.textContent = 'zqexx' + x.getAttribute('data-ex-n') + 'qz'; x.prepend(s);
    });
    const qr = typeof window.peQR === 'function' ? window.peQR() : false;
    const missingQR = [...document.querySelectorAll('.pe-qr')].filter(q => !q.querySelector('svg')).length;
    const keys = [...new Set([...document.querySelectorAll('.pe-pg[data-pg]')].map(e => e.getAttribute('data-pg')))];
    const terms = [...document.querySelectorAll('.pe-ix li[data-ix]')].map(li => [li.getAttribute('data-ix'), li.getAttribute('data-ix-re'), li.hasAttribute('data-ix-cs')]);
    const pads = [...document.querySelectorAll('.pe-recto-pad[data-for], .pe-verso-pad[data-for]')].map(p => p.getAttribute('data-for'));
    const parts = [...document.querySelectorAll('section.pe-part[id]')].map(p => p.id);
    const chapters = [...document.querySelectorAll('article.pe-ch[id]')].map(a => a.id);
    return { qr, missingQR, keys, terms, pads, parts, chapters };
  }, { SITE, SERIES_TITLE, sample: !!opts.sample });
  log('prepared');
  // finalfix15: a black-and-white interior: every colour on the page becomes its grey (window.peGray, in the page)
  if (opts.gray) { const n = await page.evaluate(() => window.peGray ? window.peGray() : -1); log('greyed ' + n); if (n < 0) console.log('  WARNING: no peGray() in this page'); }
  // anything wider than the text column makes Chromium shrink every page of the book (by up to a quarter): lay
  // the book out at the column's width (132 mm) for a moment and name whatever sticks out
  const vp = page.viewportSize();
  await page.setViewportSize({ width: opts.colPx || 499, height: 900 });
  const wide = await page.evaluate(() => {
    const hide = [...document.querySelectorAll('.pe-part, .pe-cover, .pe-backcover')];
    hide.forEach(e => { e.dataset.peDisp = e.style.display; e.style.display = 'none'; });
    const W = document.documentElement.clientWidth + 1, out = [];
    if (document.documentElement.scrollWidth > W) {
      // follow the widest branch down to the element that sticks out (its text can overflow its own box)
      let el = document.querySelector('main');
      while (el) {
        const k = [...el.children].find(c => c.scrollWidth > W || c.getBoundingClientRect().right > W);
        if (!k) break;
        el = k;
      }
      if (el) out.push(el.tagName + '.' + el.className + ' (' + Math.round(el.getBoundingClientRect().right) + ' of ' + W + ' px): ' + (el.textContent || '').trim().slice(0, 80));
    }
    // book31: also name anything else that sticks out (pdftotext showed a book printed smaller with no warning)
    document.querySelectorAll('main *').forEach(e => { const r = e.getBoundingClientRect(); if (r.width > 0 && r.right > W + 0.5 && out.length < 6) out.push(e.tagName + '.' + e.className + ' (' + Math.round(r.right) + ' of ' + W + ' px): ' + (e.textContent || '').trim().slice(0, 60)); });
    hide.forEach(e => { e.style.display = e.dataset.peDisp || ''; });
    return out;
  });
  // a filled-in example that fits on a page stays whole; only the long ones may run on to the next page
  const shortEx = await page.evaluate(() => {
    let n = 0;
    document.querySelectorAll('.book-ex-wrap').forEach(w => { if (w.getBoundingClientRect().height < 380) { w.classList.add('pe-ex-short'); n++; } });
    return n;
  });
  log('examples kept whole: ' + shortEx);
  await page.setViewportSize(vp || { width: 1280, height: 720 });
  if (wide.length) console.log('  WARNING: wider than the text column, so Chromium will print the whole book smaller:\n   ' + wide.join('\n   '));
  if (prep.missingQR) console.log('  warning: %d QR codes not drawn', prep.missingQR);
  // every picture loads before printing (lazy ones too), but a broken one never holds the book up
  await page.evaluate(async () => {
    document.querySelectorAll('img[loading="lazy"]').forEach(i => { i.loading = 'eager'; });
    const all = Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    await Promise.race([all, new Promise(r => setTimeout(r, 30000))]);
  });
  log('images');

  const fill = async (map, ix) => page.evaluate(({ map, ix }) => {
    document.querySelectorAll('.pe-pg[data-pg]').forEach(e => {
      const v = map[e.getAttribute('data-pg')];
      e.textContent = v ? String(v) : '';
      // a chapter that is not in this book: point to it online instead of an empty page number
      const conn = e.closest('.pe-conn-p');
      if (conn && !v) { const a = conn.querySelector('a'); if (a) { a.textContent = 'online'; } }
      // a cross-reference whose place wasn't found: leave the reference out rather than print "page "
      const xr = e.closest('.pe-xref');
      if (xr) xr.style.display = v ? '' : 'none';
    });
    document.querySelectorAll('.pe-ix li[data-ix]').forEach(li => {
      const v = ix[li.getAttribute('data-ix')];
      li.querySelector('.pe-ixp').textContent = v || '';
      li.classList.toggle('is-empty', !v);
    });
  }, { map, ix });
  // the title page and the part openers start on a right-hand (odd) page: switch a blank page on or off
  // before each one, in page order, counting the shift the earlier ones make
  const setPads = async found => page.evaluate(({ found, pads }) => {
    let shift = 0, changed = false;
    for (const k of pads) {
      const el = document.querySelector('.pe-recto-pad[data-for="' + k + '"], .pe-verso-pad[data-for="' + k + '"]');
      if (!el || !found[k]) continue;
      const at = found[k] + shift;
      // a recto pad puts what follows on a right-hand (odd) page; a verso pad (printfix13: a two-page spread) on a left-hand one
      const verso = el.classList.contains('pe-verso-pad');
      if (verso ? (at % 2 === 1) : (at % 2 === 0)) { const on = el.classList.toggle('is-on'); shift += on ? 1 : -1; changed = true; }
    }
    return changed;
  }, { found, pads: prep.pads });

  let buf = await render(page);
  log('first print');
  let map = {}, ix = {};
  for (let pass = 1; pass <= 7; pass++) {
    const pages = pageTexts(buf);
    const allKeys = [...new Set(prep.keys.concat(['glossary', 'notes', 'index', 'contents', 'how', 'glance', 'half', 'titlep'], prep.pads, prep.parts, prep.chapters))];
    const found = findMarks(pages, allKeys);
    let padsChanged = await setPads(found);
    // a filled-in example whose tab and title are stranded at the foot of a page starts on the next page
    const strand = [];
    for (const [k, pg] of Object.entries(found)) {
      const m = /^ex-(\d+)$/.exec(k);
      if (!m || !pages[pg - 1]) continue;
      const t = pages[pg - 1], i = t.search(new RegExp('FILLED-IN EXAMPLE ' + m[1] + '\\b', 'i'));
      if (i < 0) continue;
      const after = t.slice(i).split('\n').slice(1).filter(l => l.trim()).length - 2;
      if (after < 5) strand.push(m[1]);
    }
    if (strand.length) {
      const pushed = await page.evaluate(ns => ns.filter(n => { const w = document.querySelector('.book-ex-wrap[data-ex-n="' + n + '"]'); if (!w || w.classList.contains('pe-ex-push')) return false; w.classList.add('pe-ex-push'); return true; }).length, strand);
      if (pushed) { padsChanged = true; log('moved ' + pushed + ' examples to the next page'); }
    }
    // printfix13 (print series): a figure or filled-in example that didn't fit at the foot of a page left most of that
    // page empty. Move it after the next two blocks of text, so the text fills the gap and the picture follows.
    if (opts.fillGaps && pass <= 5) {
      const defer = [];
      const starts = new Set(prep.chapters.map(k => found[k]).filter(Boolean));
      pages.forEach((t, i) => {
        if (i === 0 || starts.has(i + 1) || starts.has(i)) return;
        // the markers sit outside the flow, so pdftotext can't say where on the page they are: take the first
        // picture on a page that follows a mostly empty one
        const m = /zq(fig|ex)x(\d+)qz/.exec(t);
        const prev = pages[i - 1].split('\n').filter(l => l.trim() && !/zq\w*qz/.test(l)).length;
        if (m && prev < 20) defer.push([m[1], m[2]]);
      });
      if (defer.length) {
        const moved = await page.evaluate(list => {
          let n = 0;
          for (const [kind, num] of list) {
            let el = kind === 'ex' ? document.querySelector('.book-ex-wrap[data-ex-n="' + num + '"]')
              : [...document.querySelectorAll('figure.book-fig')].find(f => [...f.querySelectorAll('.pe-mark')].some(x => x.textContent === 'zqfigx' + num + 'qz'));
            if (!el) continue;
            // a figure in its own wrapper moves with the wrapper
            while (el.parentElement && el.parentElement.children.length === 1 && !el.parentElement.matches('li, article, main, section, .pe-body')) el = el.parentElement;
            const k = +(el.dataset.peDefer || 0);
            if (k >= 2) continue;
            // the next blocks of text in the same flow (never past a heading, so the picture stays in its section)
            let after = el, taken = 0;
            while (taken < 2 && after.nextElementSibling && !/^H[1-6]$/.test(after.nextElementSibling.tagName)
                   && !after.nextElementSibling.matches('figure, .book-ex-wrap, .ps-scan, aside')) { after = after.nextElementSibling; taken++; }
            if (!taken) {
              // the picture ends its idea: let it follow the first lines of the next idea instead
              const nx = el.parentElement && el.parentElement.tagName === 'LI' ? el.parentElement.nextElementSibling : null;
              if (!nx) continue;
              const kids = [...nx.children];
              let j = 0;
              while (j < kids.length && (/^H[1-6]$/.test(kids[j].tagName) || kids[j].matches('.pe-mark, .idea-n, .ideas-n'))) j++;
              let last = null;
              while (j < kids.length && taken < 2 && kids[j].matches('p, ul, ol') ) { last = kids[j]; j++; taken++; }
              if (!last) continue;
              after = last;
            }
            after.after(el);
            el.dataset.peDefer = k + 1;
            n++;
          }
          return n;
        }, defer);
        if (moved) { padsChanged = true; log('moved ' + moved + ' pictures after the text that follows them'); }
      }
    }
    // the index covers the chapters only: from the first chapter to the glossary, without the part openers
    const chapterPages = prep.chapters.map(k => found[k]).filter(Boolean);
    const from = chapterPages.length ? Math.min(...chapterPages) : 1;
    const to = (found.glossary || pages.length + 1) - 1;
    const skip = new Set(prep.parts.map(k => found[k]).filter(Boolean));
    const newIx = indexPages(pages, prep.terms, from, to, skip);
    const same = !padsChanged && JSON.stringify(found) === JSON.stringify(map) && JSON.stringify(newIx) === JSON.stringify(ix);
    map = found; ix = newIx;
    if (same) break;
    await fill(map, ix);
    buf = await render(page);
    log('pass ' + pass);
  }
  // book31: the margin codes: what each marker opens, and where it landed in the last marked print
  const mqs = await page.evaluate(() => [...document.querySelectorAll('.pe-mq')].map(e => ({ id: e.getAttribute('data-mq'), u: e.getAttribute('data-mq-u'), c: e.getAttribute('data-mq-c') })));
  const mqAt = mqs.length ? mqMarks(buf) : null;
  // review (Dec 2026): an odd page count would end the book on a blank page; drop the last "Your notes" page instead
  if (pageCount(buf) % 2 === 1) {
    const dropped = await page.evaluate(() => {
      const m = [...document.querySelectorAll('.ps-jot-more, .pk-jot-more')].filter(e => getComputedStyle(e).display !== 'none');
      if (!m.length) return false;
      m[m.length - 1].style.display = 'none';
      return true;
    });
    if (dropped) { buf = await render(page); log('one notes page fewer, so the page count is even'); }
  }
  // the final copy, without the markers (they sit outside the flow, so nothing moves)
  const before = pageCount(buf);
  await page.evaluate(() => document.querySelectorAll('.pe-mark').forEach(m => m.remove()));
  if (opts.gray) await page.evaluate(() => window.peGray && window.peGray());
  buf = await render(page);
  const pages = pageCount(buf);
  if (pages !== before) console.log('  warning: page count moved from %d to %d after removing markers', before, pages);
  const blanks = await page.evaluate(() => document.querySelectorAll('.pe-recto-pad.is-on, .pe-verso-pad.is-on').length);
  // book31: draw the margin codes on a transparent overlay of the same pages (pdf_finish.py lays it over the interior)
  let overlay = null;
  if (mqs.length) {
    const L = mqLayout(mqs, mqAt.at, mqAt.size, pages);
    if (L.missing.length) console.log('  WARNING: %d margin codes not found in the print: %s', L.missing.length, L.missing.slice(0, 5).map(q => q.c + ' ' + q.u).join(', '));
    if (L.squeezed.length) console.log('  WARNING: more margin codes than fit on page(s) %s', L.squeezed.join(', '));
    const keepBody = await page.evaluate(() => document.body.innerHTML);
    await page.evaluate(h => { document.body.innerHTML = '<main class="read whole" id="main">' + h + '</main>'; }, mqOverlayHtml(L.placed, mqAt.size, pages));
    const drawn = await page.evaluate(() => {
      if (typeof window.peQR === 'function') window.peQR();
      let n = 0;
      document.querySelectorAll('.mqc .pe-qr svg').forEach(s => {
        // a two-module quiet zone inside the code (the margin around it is white paper), so the modules themselves fill more of it
        const v = (s.getAttribute('viewBox') || '').split(/\s+/).map(Number);
        if (v.length === 4 && v[2] > 8) { s.setAttribute('viewBox', [v[0] + 2, v[1] + 2, v[2] - 4, v[3] - 4].join(' ')); n++; }
      });
      return n;
    });
    if (drawn !== L.placed.length) console.log('  WARNING: %d of %d margin codes drawn', drawn, L.placed.length);
    const ovBuf = await render(page);
    const ovPages = pageCount(ovBuf);
    if (ovPages !== pages) console.log('  WARNING: the margin-code overlay has %d pages, the book %d', ovPages, pages);
    overlay = { buf: ovBuf, pages: [...new Set(L.placed.map(q => q.page))].sort((a, b) => a - b), codes: L.placed.map(q => ({ page: q.page, x: q.x, t: q.t, u: q.u, c: q.c })) };
    await page.evaluate(h => { document.body.innerHTML = h; }, keepBody);
  }
  // the covers, on their own: front, then back
  await page.evaluate(html => { const m = document.querySelector('main'); m.innerHTML = html.join('\n'); }, covers.html);
  const coverBuf = covers.html.length ? await render(page) : null;
  await page.close();
  return { buf, coverBuf, pages, blanks, meta: covers.meta, pagemap: Object.assign({}, map, ix), overlay };
}

// pad, join the covers, add the bookmarks and the document title (tools/book/pdf_finish.py, with pypdf)
function finish(file, r, kit) {
  const interior = path.join(TMP, file + '-interior.pdf');
  const cover = path.join(TMP, file + '-cover.pdf');
  fs.writeFileSync(interior, r.buf);
  if (r.coverBuf) fs.writeFileSync(cover, r.coverBuf);
  const meta = r.meta || {};
  const outline = (meta.outline || []).map(([t, k, l]) => [t, r.pagemap[k] || 0, l]);
  const job = {
    interior, cover: r.coverBuf ? cover : null, screen: path.join(OUT, file + '.pdf'),
    title: meta.title || SERIES_TITLE, author: meta.author || '', subject: meta.subject || '', outline,
  };
  if (kit) {
    fs.mkdirSync(PRINT_OUT, { recursive: true });
    job.print_interior = path.join(PRINT_OUT, file + '-interior.pdf');
    job.print_cover = path.join(PRINT_OUT, file + '-cover.pdf');
  }
  const jf = path.join(TMP, file + '-job.json');
  fs.writeFileSync(jf, JSON.stringify(job));
  const res = JSON.parse(execFileSync('python3', [path.join(__dirname, 'pdf_finish.py'), jf]).toString().trim().split('\n').pop());
  const size = f => { try { return fs.statSync(f).size; } catch (e) { return 0; } };
  return Object.assign(res, { bytes: size(job.screen), interior_bytes: kit ? size(job.print_interior) : 0, cover_bytes: kit ? size(job.print_cover) : 0 });
}

// ---------- the print series (print12): BOOK_SERIES=1 ----------
// tools/book/build_series.py writes the pages in book/print/src/ and the jobs in book/print/src/series-src.json. Each
// book is printed like the packages above (page numbers, QR codes, a blank page so the first chapter starts on a
// right-hand page), padded to an even page count, then its full-wrap cover is printed with the spine width worked out
// from the final page count (KDP: page count x paper thickness), and the front cover is saved as a JPG. Writes
// book/print/<id>.pdf, cover-<id>.pdf, cover-<id>-front.jpg (1600 px wide), cover-<id>-front-small.jpg (480 px wide)
// and book/print/series.json. Nothing in book/pdf/ is touched.
const SERIES_OUT = path.join(ROOT, 'book', 'print');
const r2 = x => Math.round(x * 100) / 100;

function seriesCosts(job, pages, C) {
  // logicbook14: Amazon only. KDP pays 60% of the list price at $9.99 and up, 50% below it, minus printing
  const large = job.kind === 'workbook';
  // finalfix15: a job can name its own cost model (the workbook's black-and-white edition: black ink, large trim)
  const kdp = (job.cost && C[job.cost]) || (large ? C.kdp_large : C.kdp);
  if (kdp.max_pages && pages > kdp.max_pages) console.log('  WARNING: %s has %d pages; the %s printing cost is for up to %d pages', job.id, pages, job.cost, kdp.max_pages);
  // voice18: the owner's pricing rule: under 100 pages is the short line ($9.99), anything longer $14.99 (series.json price_rule)
  const R = job.price_rule;
  const P = R ? (pages < R.short_under_pages ? R.short_usd : R.regular_usd) : job.price;
  const kdpPrint = kdp.fixed + kdp.per_page * pages;
  const royalty = P >= (kdp.threshold || 0) ? kdp.royalty : (kdp.royalty_low || kdp.royalty);
  const row = net => ({ net: r2(net), pct: Math.round(net / P * 1000) / 10 });
  // finalfix15: the royalty and the printing cost are each rounded to the cent first, as KDP shows them, so the printed sum
  // reads right ("$5.99 - $2.89 = $3.10")
  return {
    list_price: P,
    kdp_amazon: Object.assign({ print: r2(kdpPrint), royalty_rate: royalty, how: kdp.per_page ? `${Math.round(royalty * 100)}% x $${P.toFixed(2)} - ($${kdp.fixed.toFixed(2)} + ${pages} x $${kdp.per_page})` : `${Math.round(royalty * 100)}% x $${P.toFixed(2)} - $${kdp.fixed.toFixed(2)} printing` }, row(r2(royalty * P) - r2(kdpPrint))),
    kdp_expanded: Object.assign({ print: r2(kdpPrint), min_price: Math.ceil(r2(kdpPrint) / kdp.expanded * 100) / 100 }, row(r2(kdp.expanded * P) - r2(kdpPrint))),
  };
}

async function shootFront(browser, job, dsf) {
  const W = 2 * 0.125 + 2 * job.trim[0] + 0.36, H = job.trim[1] + 0.25;
  const c = await browser.newContext({ deviceScaleFactor: dsf, viewport: { width: Math.ceil(W * 96) + 2, height: Math.ceil(H * 96) + 2 } });
  const page = await c.newPage();
  page.on('pageerror', e => console.log('  page error:', e.message));
  await routeSite(page);
  await page.goto(`http://127.0.0.1:${PORT}/book/print/src/${job.cover}.html`, { waitUntil: 'load', timeout: 120000 });
  await page.evaluate(async () => { await Promise.all([...document.fonts].map(f => f.load().catch(() => null))); await document.fonts.ready; });
  const out = await page.locator('#front').screenshot({ type: 'jpeg', quality: 90 });
  await c.close();
  return out;
}

async function makeCover(browser, job, pages) {
  // owner, Dec 2026: a hardcover (case laminate) cover runs further past the trim and its spine is wider (job.edge_x,
  // job.edge_y, job.spine_add from build_omnibus.py); a paperback has 0.125 in of bleed all round
  const ex = job.edge_x || 0.125, ey = job.edge_y || 0.125;
  const spine = pages * job.paper_in + (job.spine_add || 0);
  const W = 2 * ex + 2 * job.trim[0] + spine, H = job.trim[1] + 2 * ey;
  const shoot = async (dsf, file) => {
    const c = await browser.newContext({ deviceScaleFactor: dsf, viewport: { width: Math.ceil(W * 96) + 2, height: Math.ceil(H * 96) + 2 } });
    const page = await c.newPage();
    page.on('pageerror', e => console.log('  page error:', e.message));
    await routeSite(page);
    await page.goto(`http://127.0.0.1:${PORT}/book/print/src/${job.cover}.html`, { waitUntil: 'load', timeout: 120000 });
    await page.addScriptTag({ url: '/assets/js/share-kit.js' }).catch(() => page.addScriptTag({ path: path.join(ROOT, 'assets/js/share-kit.js') }));
    const info = await page.evaluate(async ({ spine, W, H, text }) => {
      document.documentElement.style.setProperty('--spine', spine + 'in');
      document.documentElement.classList.toggle('has-spine-text', text);
      const st = document.createElement('style');
      st.textContent = '@page { size: ' + W + 'in ' + H + 'in; margin: 0; }';
      document.head.appendChild(st);
      if (typeof peQR === 'function') peQR();
      await Promise.all([...document.fonts].map(f => f.load().catch(() => null)));
      await document.fonts.ready;
      const t = document.querySelector('.cv-spine-t'), sp = document.querySelector('.cv-spine');
      // the spine words must fit the spine with KDP's 0.0625 in on each side
      const fits = !text || (t.getBoundingClientRect().width <= sp.getBoundingClientRect().width - 12 && t.getBoundingClientRect().height <= sp.getBoundingClientRect().height - 48);
      const qrs = document.querySelectorAll('.pe-qr svg').length;
      return { fits, qrs };
    }, { spine, W, H, text: pages > 79 });
    if (!info.fits) console.log('  warning: the spine text does not fit the spine of', job.id);
    let out = null;
    if (file === 'pdf') out = await page.pdf({ width: W + 'in', height: H + 'in', printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
    else out = await page.locator('#front').screenshot({ type: 'jpeg', quality: 90 });
    await c.close();
    return out;
  };
  const pdf = await shoot(1, 'pdf');
  fs.writeFileSync(path.join(SERIES_OUT, job.cover + '.pdf'), pdf);
  // printfix13: the same document information as the books (Chromium's own names would be left in otherwise)
  execFileSync('python3', [path.join(__dirname, 'pdf_finish.py'), '--tag', path.join(SERIES_OUT, job.cover + '.pdf'),
    SERIES_TITLE + ': ' + job.title + ' (cover)', AUTHOR_NAME, 'Full-wrap cover: back, spine, front', W + ',' + H]);
  const big = path.join(SERIES_OUT, job.cover + '-front.jpg');
  fs.writeFileSync(big, await shoot(1600 / (job.trim[0] * 96), 'jpg'));
  execFileSync('python3', ['-c', 'import sys\nfrom PIL import Image\nim = Image.open(sys.argv[1]); w = 480; h = round(im.height * w / im.width)\nim.convert("RGB").resize((w, h), Image.LANCZOS).save(sys.argv[2], quality=84, optimize=True, progressive=True)', big, path.join(SERIES_OUT, job.cover + '-front-small.jpg')]);
  return { spine_in: Math.round(spine * 10000) / 10000, spine_mm: Math.round(spine * 25.4 * 100) / 100, cover_in: [Math.round(W * 10000) / 10000, Math.round(H * 10000) / 10000], spine_text: pages > 79 };
}

async function runSeries(browser, ctx) {
  const src = JSON.parse(fs.readFileSync(path.join(SERIES_OUT, 'src', 'series-src.json'), 'utf8'));
  let made = {};
  try { made = JSON.parse(fs.readFileSync(path.join(SERIES_OUT, 'series.json'), 'utf8')); } catch (e) {}
  // a full run starts the list afresh (books renamed or dropped don't linger); a named run updates just those
  made.books = ONLY.length ? (made.books || {}) : {};
  const jobs = src.jobs.filter(j => ONLY.length ? ONLY.includes(j.id) : !j.only_when_named);
  for (const job of jobs) {
    const t0 = Date.now();
    if (job.kind === 'front') {
      // logicbook14: a front cover only (the Kindle box set): the JPG, no interior and no full wrap
      const big = path.join(SERIES_OUT, job.cover + '-front.jpg');
      fs.writeFileSync(big, await shootFront(browser, job, 1600 / (job.trim[0] * 96)));
      execFileSync('python3', ['-c', 'import sys\nfrom PIL import Image\nim = Image.open(sys.argv[1]); w = 480; h = round(im.height * w / im.width)\nim.convert("RGB").resize((w, h), Image.LANCZOS).save(sys.argv[2], quality=84, optimize=True, progressive=True)', big, path.join(SERIES_OUT, job.cover + '-front-small.jpg')]);
      made.fronts = made.fronts || {};
      made.fronts[job.id] = { title: job.title, kind: 'front', front_jpg: job.cover + '-front.jpg', front_small_jpg: job.cover + '-front-small.jpg' };
      console.log(job.id, 'front cover only', ((Date.now() - t0) / 1000).toFixed(0) + 's');
      continue;
    }
    if (job.kind === 'case') {
      // owner, Dec 2026: the hardcover uses its paperback's interior PDF, so only its own cover is printed here
      const base = made.books[job.of];
      if (!base) { console.log('  WARNING: print %s first; %s uses its interior', job.of, job.id); continue; }
      const cov = await makeCover(browser, job, base.pages);
      made.books[job.id] = Object.assign({ n: job.n, title: job.title, kind: 'hardcover', of: job.of, edition: job.edition || '', ink: job.gray ? 'black' : 'standard color', trim_in: job.trim,
        pages: base.pages, pdf: base.pdf, cover_pdf: job.cover + '.pdf', front_jpg: job.cover + '-front.jpg', case: { edge_x: job.edge_x, edge_y: job.edge_y, spine_add: job.spine_add } }, cov,
        { costs: seriesCosts(job, base.pages, src.costs) });
      console.log(job.id, 'hardcover cover for', base.pages, 'pages, spine', cov.spine_in, 'in, cover', cov.cover_in.join(' x '), 'in', ((Date.now() - t0) / 1000).toFixed(0) + 's');
      continue;
    }
    const r = await makeBook(ctx, 'print/src/' + job.id, { colPx: job.colPx, fillGaps: job.kind === 'book', gray: !!job.gray });
    if (job.kind === 'measure') {
      fs.writeFileSync(path.join(SERIES_OUT, 'src', 'measure.json'), JSON.stringify({ pages: r.pages, pagemap: r.pagemap }, null, 1) + '\n');
      console.log('measure', r.pages, 'pages');
      continue;
    }
    const interior = path.join(TMP, job.id + '-interior.pdf');
    fs.writeFileSync(interior, r.buf);
    const meta = r.meta || {};
    const outline = (meta.outline || []).map(([t, k, l]) => [t, r.pagemap[k] || 0, l]);
    const jf = path.join(TMP, job.id + '-job.json');
    const out = path.join(SERIES_OUT, job.id + '.pdf');
    const ov = r.overlay ? path.join(TMP, job.id + '-overlay.pdf') : null;
    if (ov) {
      fs.writeFileSync(ov, r.overlay.buf);
      if (process.env.MQ_OUT) fs.writeFileSync(path.join(process.env.MQ_OUT, job.id + '-margin-codes.json'), JSON.stringify({ size_mm: [152.4, 228.6], code_mm: MQ.code, codes: r.overlay.codes }, null, 0) + '\n');
    }
    fs.writeFileSync(jf, JSON.stringify({ interior, cover: null, screen: out, title: meta.title || job.title, author: meta.author || '', subject: meta.subject || '', outline, kdp: true,
      overlay: ov, overlay_pages: r.overlay ? r.overlay.pages : [] }));
    const f = JSON.parse(execFileSync('python3', [path.join(__dirname, 'pdf_finish.py'), jf]).toString().trim().split('\n').pop());
    const pages = f.interior_pages;
    const cov = job.cover ? await makeCover(browser, job, pages) : {};
    made.books[job.id] = Object.assign({ n: job.n, title: job.title, kind: job.kind, edition: job.edition || '', ink: job.gray ? 'black' : 'standard color', trim_in: job.trim, pages, blank_pages: r.blanks + f.padded,
      bytes: fs.statSync(out).size, pdf: job.id + '.pdf', cover_pdf: job.cover + '.pdf', front_jpg: job.cover + '-front.jpg' }, cov,
      { costs: seriesCosts(job, pages, src.costs), pagemap: r.pagemap });
    if (r.overlay) made.books[job.id].margin_codes = r.overlay.codes.length;
    console.log(job.id, pages, 'pages,', 'spine', cov.spine_in, 'in,', (made.books[job.id].bytes / 1048576).toFixed(1) + ' MB', ((Date.now() - t0) / 1000).toFixed(0) + 's' + (r.overlay ? ', ' + r.overlay.codes.length + ' margin codes' : ''));
    if ((job.min_pages && pages < job.min_pages) || (job.max_pages && pages > job.max_pages)) console.log('  WARNING: %s has %d pages; it should have %d to %d', job.id, pages, job.min_pages, job.max_pages);
  }
  made.generated = new Date().toISOString().slice(0, 10);
  made.paper_in = src.paper_in;
  made.paper_note = src.paper_note;
  made.cost_notes = Object.fromEntries(Object.entries(src.costs).map(([k, v]) => [k, v.note]));
  fs.writeFileSync(path.join(SERIES_OUT, 'series.json'), JSON.stringify(made, null, 1) + '\n');
}

(async () => {
  if (process.env.BOOK_SERIES === '1') {
    const browser = await chromium.launch({ executablePath: fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    await runSeries(browser, ctx);
    await browser.close();
    fs.rmSync(TMP, { recursive: true, force: true });
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  let manifest = {};
  try { manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')); } catch (e) {}
  const jobs = [];
  for (const name of NAMES) for (const deep of [false, true]) jobs.push(name + (deep ? '-in-depth' : ''));
  const want = f => !ONLY.length || ONLY.includes(f) || ONLY.includes(f.replace(/-in-depth$/, ''));
  // any other name is a page in /book/ to print as a book (for trying out a change on a copy)
  for (const extra of ONLY) if (extra !== 'sample' && !jobs.includes(extra) && !NAMES.includes(extra) && fs.existsSync(path.join(ROOT, 'book', extra + '.html'))) jobs.push(extra);
  for (const file of jobs.filter(want)) {
    const t0 = Date.now();
    const r = await makeBook(ctx, file);
    const f = finish(file, r, PRINT_KIT);
    manifest[file] = { pages: f.screen_pages, interior_pages: f.interior_pages, blank_pages: r.blanks + f.padded, bytes: f.bytes, title: (r.meta || {}).title || file, pagemap: r.pagemap };
    if (PRINT_KIT) manifest[file].print = { interior: 'print/' + file + '-interior.pdf', interior_bytes: f.interior_bytes, cover: 'print/' + file + '-cover.pdf', cover_bytes: f.cover_bytes };
    console.log(file, f.screen_pages, 'pages (interior', f.interior_pages + ')', (f.bytes / 1048576).toFixed(1) + ' MB', ((Date.now() - t0) / 1000).toFixed(0) + 's');
    if (!KEEP_PDF.has(file) && !ONLY.length) { try { fs.unlinkSync(path.join(OUT, file + '.pdf')); } catch (e) {} }
  }
  if (false) {  // the sample PDF is retired (nothing linked to it)
    const r = await makeBook(ctx, 'whole', { sample: true });
    r.meta = Object.assign({}, r.meta, { title: SERIES_TITLE + ': a sample', outline: [] });
    const f = finish('sample', r, false);
    manifest.sample = { pages: f.screen_pages, bytes: f.bytes, title: SERIES_TITLE + ': a sample' };
    console.log('sample', f.screen_pages, 'pages', (f.bytes / 1048576).toFixed(1) + ' MB');
  }
  delete manifest.sample;
  for (const k of Object.keys(manifest)) delete (manifest[k] || {}).print;
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
})().catch(e => { console.error(e); process.exit(1); });
