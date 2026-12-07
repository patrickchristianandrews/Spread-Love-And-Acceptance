// One Word document with every Amazon KDP listing, laid out in the order KDP's screens ask for it.
// Usage: node tools/book/kdp_doc.js <kdp-doc.json from kdp_doc.py> <out.docx>
// The listings are private business notes, so nothing here is written into the site.
const fs = require('fs');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  BorderStyle, AlignmentType, LevelFormat, HeadingLevel, PageBreak, Footer, Header, PageNumber,
} = require('docx');

const [, , src, out] = process.argv;
if (!src || !out) { console.error('usage: node kdp_doc.js <kdp-doc.json> <out.docx>'); process.exit(1); }
const D = JSON.parse(fs.readFileSync(src, 'utf8'));

const FONT = 'Arial';
const INK = '2B2620', SOFT = '5E564C', ACCENT = '96412B', LINE = 'C9BFB2', FILL = 'F4EFE8', HEADFILL = 'E7DED2', BOXFILL = 'FBF8F3';
const W = 9936;                    // text width: 8.5 in minus 0.8 in margins, in DXA
const KEY = 2700, VAL = W - KEY;   // box name / what to enter

// ---------- inline text: **bold**, *italic*, [OWNER ...] notes ----------
const tidy = s => String(s)
  .replace(/the short bio in listing-kdp\.md/g, 'the short bio at the end of this document')
  .replace(/listing-kdp\.md/g, 'this document')
  .replace(/The sources for the printing costs are at the end of this file\.\s*/g, '')
  .replace(/\[OWNER:\s*decide before you publish\]/g, '[OWNER: before you publish]')
  .replace(/\[OWNER:\s*decide;\s*/g, '[OWNER: ');

function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[OWNER[^\]]*\])/g;
  let last = 0, m;
  const t = tidy(text);
  while ((m = re.exec(t))) {
    if (m.index > last) out.push(new TextRun({ text: t.slice(last, m.index), ...base }));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(...runs(tok.slice(2, -2), { ...base, bold: true }));
    else if (tok.startsWith('[OWNER')) out.push(new TextRun({ text: tok.replace(/^\[OWNER:?\s*/, '[Decide: ').replace(/^\[Decide: \]$/, '[Decide]'), ...base, bold: true, color: ACCENT }));
    else out.push(new TextRun({ text: tok.slice(1, -1), ...base, italics: true }));
    last = m.index + tok.length;
  }
  if (last < t.length) out.push(new TextRun({ text: t.slice(last), ...base }));
  return out;
}

const P = (text, opt = {}) => new Paragraph({ children: runs(text, opt.run || {}), spacing: { after: 120, ...(opt.spacing || {}) }, ...(opt.p || {}) });
const bullet = (text, lvl = 0) => new Paragraph({ children: runs(text), numbering: { reference: 'dots', level: lvl }, spacing: { after: 80 } });
const numbered = (text, ref) => new Paragraph({ children: runs(text), numbering: { reference: ref, level: 0 }, spacing: { after: 80 } });
const H1 = text => new Paragraph({ heading: HeadingLevel.HEADING_1, children: runs(text) });
const H2 = text => new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(text) });
const H3 = text => new Paragraph({ heading: HeadingLevel.HEADING_3, children: runs(text) });
const breakPage = () => new Paragraph({ children: [new PageBreak()] });
let listCount = 0;
const newList = () => `num${++listCount}`;

// ---------- tables ----------
const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border };
const cellMargins = { top: 70, bottom: 70, left: 110, right: 110 };

function cell(children, width, fill) {
  return new TableCell({
    children, width: { size: width, type: WidthType.DXA }, borders, margins: cellMargins,
    shading: fill ? { fill, type: ShadingType.CLEAR, color: 'auto' } : undefined,
  });
}
const cellText = (text, opt = {}) => new Paragraph({ children: runs(text, { size: 19, ...(opt.run || {}) }), spacing: { after: opt.after ?? 40 } });

function grid(rows, widths, { header = false, firstColFill = true } = {}) {
  return new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: widths,
    rows: rows.map((r, i) => new TableRow({
      tableHeader: header && i === 0,
      cantSplit: true,
      children: r.map((c, j) => {
        const isHead = header && i === 0;
        const fill = isHead ? HEADFILL : (j === 0 && firstColFill ? FILL : undefined);
        const kids = Array.isArray(c) ? c : [cellText(c, { run: (isHead || j === 0) ? { bold: true } : {} })];
        return cell(kids, widths[j], fill);
      }),
    })),
  });
}

// ---------- what goes in a box ----------
function splitNumbered(s) {
  // "1. a / 2. b" or "1. a | 2. b" or "1. a; 2. b" -> ['a', 'b']
  return s.split(/\s*[\/|;]\s*(?=\d+\.\s)/).map(x => x.replace(/^\d+\.\s*/, '').trim()).filter(Boolean);
}

function valueCell(key, val) {
  const small = { size: 19 };
  if (/^Keywords/.test(key)) {
    const kws = splitNumbered(val);
    return [cellText('One per box, in this order:', { after: 60 }),
      ...kws.map((k, i) => new Paragraph({ children: [new TextRun({ text: `Box ${i + 1}:  `, ...small, color: SOFT }), new TextRun({ text: k, ...small, bold: true })], spacing: { after: 40 } }))];
  }
  if (/^Categories/.test(key)) {
    const m = val.match(/^(.*?:)\s*(1\..*?)\.\s*(If one is missing.*?:)\s*(.*?)\.?\s*(\[OWNER[^\]]*\])?$/);
    if (m) {
      const main = splitNumbered(m[2]);
      const alts = m[4].split(/;\s*/).map(s => s.trim()).filter(Boolean);
      const line = (n, t) => new Paragraph({ children: [new TextRun({ text: `${n}.  `, ...small, color: SOFT }), new TextRun({ text: t, ...small, bold: true })], spacing: { after: 40 } });
      const outp = [cellText(m[1], { after: 60 }), ...main.map((t, i) => line(i + 1, t)),
        cellText(m[3], { after: 60 }), ...alts.map((t, i) => line(i + 1, t))];
      if (m[5]) outp.push(cellText(m[5]));
      return outp;
    }
  }
  return [cellText(val)];
}

function screenTable(rows) {
  return new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [KEY, VAL],
    rows: [new TableRow({ tableHeader: true, children: [cell([cellText('Box on the KDP screen', { run: { bold: true } })], KEY, HEADFILL), cell([cellText('What to enter or choose', { run: { bold: true } })], VAL, HEADFILL)] }),
      ...rows.map(([k, v]) => new TableRow({ cantSplit: true, children: [cell([cellText(k, { run: { bold: true } })], KEY, FILL), cell(valueCell(k, v), VAL)] }))],
  });
}

// ---------- the description, from KDP's HTML to formatted text ----------
function htmlRuns(html) {
  const outRuns = [];
  let bold = false, ital = false;
  const parts = html.split(/(<\/?(?:b|strong|i|em)>)/);
  for (const p of parts) {
    if (/^<(b|strong)>$/.test(p)) bold = true;
    else if (/^<\/(b|strong)>$/.test(p)) bold = false;
    else if (/^<(i|em)>$/.test(p)) ital = true;
    else if (/^<\/(i|em)>$/.test(p)) ital = false;
    else if (p) {
      const text = p.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      if (text) outRuns.push(new TextRun({ text, bold, italics: ital, size: 21 }));
    }
  }
  return outRuns;
}

function descriptionBlocks(html) {
  const blocks = [];
  const re = /<p>([\s\S]*?)<\/p>|<ul>([\s\S]*?)<\/ul>/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[1] !== undefined) blocks.push(new Paragraph({ children: htmlRuns(m[1]), spacing: { after: 110 } }));
    else for (const li of m[2].matchAll(/<li>([\s\S]*?)<\/li>/g))
      blocks.push(new Paragraph({ children: htmlRuns(li[1]), numbering: { reference: 'dots', level: 0 }, spacing: { after: 60 } }));
  }
  return blocks;
}

function descriptionBox(html) {
  return new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: [W],
    rows: [new TableRow({ children: [new TableCell({
      children: descriptionBlocks(html), width: { size: W, type: WidthType.DXA },
      borders: { top: { style: BorderStyle.SINGLE, size: 12, color: ACCENT }, bottom: border, left: border, right: border },
      margins: { top: 160, bottom: 120, left: 200, right: 200 }, shading: { fill: BOXFILL, type: ShadingType.CLEAR, color: 'auto' },
    })] })],
  });
}

// ---------- one title ----------
const seenNotes = new Set();
function titleSection(t, n) {
  const kids = [breakPage(), H1(`${n}. ${t.head}`), P(t.format, { run: { bold: true, color: ACCENT } })];
  kids.push(H3('Files to upload'));
  kids.push(grid([['File', 'Where it goes'], ...t.files], [4300, W - 4300], { header: true, firstColFill: false }));
  if (t.facts.length) {
    kids.push(H3('Good to know'));
    t.facts.forEach(f => kids.push(bullet(f)));
  }
  for (const s of t.screens) {
    kids.push(H2(s.name));
    if (s.lead) kids.push(P(s.lead, { run: { italics: true, color: SOFT } }));
    kids.push(screenTable(s.rows));
    if (s.description) {
      kids.push(H3('Description: copy everything in the box below into KDP’s Description box'));
      kids.push(descriptionBox(s.description));
      kids.push(P('KDP’s description box keeps bold and bullet points when you paste them. Check the preview before saving.', { run: { size: 18, italics: true, color: SOFT }, spacing: { before: 80 } }));
    }
  }
  for (const note of t.notes) {
    if (seenNotes.has(note.title)) { kids.push(H2(note.title)); kids.push(P('See this table under the black-and-white workbook above.')); continue; }
    seenNotes.add(note.title);
    kids.push(H2(note.title));
    note.paras.forEach(p => kids.push(P(p)));
    if (note.table.length) {
      const cols = note.table[0].length;
      const first = cols === 3 ? 2900 : Math.round(W / cols);
      const rest = Math.floor((W - first) / (cols - 1));
      const widths = [first, ...Array(cols - 1).fill(rest)];
      widths[cols - 1] += W - widths.reduce((a, b) => a + b, 0);
      kids.push(grid(note.table, widths, { header: true }));
      kids.push(new Paragraph({ children: [], spacing: { after: 80 } }));
    }
    note.after.forEach(p => kids.push(P(p)));
  }
  return kids;
}

// ---------- the whole document ----------
const A = D.adult;
const adultTitles = D.titles.filter(t => !['picture-book', 'chapter-book'].includes(t.id));
const kidsTitles = D.titles.filter(t => ['picture-book', 'chapter-book'].includes(t.id));
const body = [];

// cover page
body.push(new Paragraph({ children: [], spacing: { before: 2400 } }));
body.push(new Paragraph({ children: [new TextRun({ text: 'Amazon KDP listings', font: FONT, size: 56, bold: true, color: INK })], spacing: { after: 160 } }));
body.push(new Paragraph({ children: [new TextRun({ text: 'Every title, in the order KDP’s screens ask for it', size: 30, color: SOFT })], spacing: { after: 480 } }));
body.push(P('Spread Love & Acceptance: Books 1 to 4, the pocket guide, the workbook, the Kindle box set and the combined paperback.', { run: { size: 22 } }));
body.push(P('The Frequency Buddies Books: the picture book and the chapter book.', { run: { size: 22 } }));
body.push(new Paragraph({ children: [new TextRun({ text: 'Private business notes. Not for the website or the books.', italics: true, color: ACCENT, size: 20 })], spacing: { before: 480 } }));

// how to use
body.push(breakPage(), H1('How to use this document'));
['Each title has its own section. Each section starts with the files to upload, then follows KDP’s screens in order: Paperback Details, Paperback Content, Paperback Rights & Pricing, and then the Kindle eBook screens where the title has a Kindle edition.',
  'In each screen’s table, the left column is the name of the box on KDP’s screen and the right column is exactly what to type or choose. Keywords are listed one per box. Categories are listed in the order to pick them, with an alternate for each in case one is missing from KDP’s picker.',
  'The description for each title is in a shaded box under its Details table, already formatted with bold and bullet points. Copy the text inside the box and paste it into KDP’s Description box.',
  'Anything marked **[Decide]** in red is a choice only you can make. The decisions still open are listed in the sections on the workbook and the combined paperback.',
].forEach(t => body.push(P(t)));
body.push(H2('Contents'));
const contents = newList();
adultTitles.concat(kidsTitles).forEach(t => body.push(numbered(`${t.head} (${t.format.charAt(0).toLowerCase() + t.format.slice(1)})`, contents)));
body.push(P('Then: after you publish, and the author bio for Author Central.', { spacing: { before: 80 } }));

// read first, order, ai, previewer
body.push(breakPage(), H1('Read this first'));
A.read_first.forEach(t => body.push(bullet(t)));
body.push(H1('The order to do things in'));
const order = newList();
A.order.forEach(t => body.push(numbered(t, order)));
body.push(H1('KDP’s AI questions (every title asks them)'));
A.ai.forEach(t => body.push(P(t)));
body.push(H1('Checking the files in KDP’s previewer'));
A.previewer.forEach(t => body.push(bullet(t)));

// adult titles
adultTitles.forEach((t, i) => body.push(...titleSection(t, i + 1)));

// kids
body.push(breakPage(), H1('The Frequency Buddies Books: read this first'));
D.kids.read_first.forEach(t => body.push(bullet(t)));
kidsTitles.forEach((t, i) => body.push(...titleSection(t, adultTitles.length + i + 1)));

// after
body.push(breakPage(), H1('After you publish'));
A.after.forEach(t => body.push(bullet(t)));
body.push(H1('Author bio (Author Central and the Kindle “About the author” box)'));
A.bio.forEach(t => body.push(P(t)));

const heading = (size, before, after, color = INK) => ({ run: { font: FONT, size, bold: true, color }, paragraph: { spacing: { before, after }, keepNext: true, keepLines: true } });
const doc = new Document({
  creator: 'Spread Love & Acceptance', title: 'Amazon KDP listings',
  styles: {
    default: { document: { run: { font: FONT, size: 21, color: INK } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, ...heading(34, 120, 160), paragraph: { ...heading(34, 120, 160).paragraph, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, ...heading(26, 320, 120, ACCENT), paragraph: { ...heading(26, 320, 120).paragraph, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, ...heading(22, 240, 100, SOFT), paragraph: { ...heading(22, 240, 100).paragraph, outlineLevel: 2 } },
    ],
  },
  numbering: {
    config: [
      { reference: 'dots', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 260 } } } }] },
      ...Array.from({ length: listCount }, (_, i) => ({ reference: `num${i + 1}`, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 440, hanging: 320 } } } }] })),
    ],
  },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1152, bottom: 1152, left: 1152, right: 1152 } }, titlePage: true },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'Amazon KDP listings · private', size: 16, color: SOFT })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: ['Page ', PageNumber.CURRENT], size: 16, color: SOFT })] })] }) },
    children: body,
  }],
});

Packer.toBuffer(doc).then(buf => { fs.writeFileSync(out, buf); console.log(`kdp_doc: wrote ${out} (${D.titles.length} titles)`); });
