#!/usr/bin/env python3
"""make_samples.py: a free sample of Books 1 to 4: the opening pages and Chapter 1 (listing26, the owner's choice).

    NODE_PATH=$(npm root -g) python3 tools/book/make_samples.py

The four books are not free to download; Chapter 1 of each is. For each built book (book/print/book-N-*.pdf) this takes
the pages from the title page to the end of Chapter 1 (the contents page says where Chapter 2 starts), adds one closing
page that says the sample ends here and what comes next, and writes book/print/sample-book-N-*.pdf. The download page
offers these (tools/book/series_site.py) and book/print/samples.json lists their pages and sizes.
"""
import json
import os
import re
import subprocess
import sys

from pypdf import PdfReader, PdfWriter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PRINT = os.path.join(ROOT, 'book', 'print')
sys.path.insert(0, HERE)
import series_site  # noqa: E402

CLOSE = '''<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: 6in 9in; margin: 0; }
html, body { margin: 0; }
body { width: 6in; height: 9in; display: flex; align-items: center; justify-content: center; font: 11.5pt/1.55 Lora, Georgia, serif; color: #2B2620; }
.box { width: 4.2in; border-top: 3pt solid %(color)s; padding-top: .3in; }
.k { font: 600 8pt "IBM Plex Mono", monospace; letter-spacing: .12em; text-transform: uppercase; color: %(color)s; margin: 0 0 .12in; }
h1 { font: 600 20pt/1.2 Fraunces, Georgia, serif; margin: 0 0 .2in; }
p { margin: 0 0 .14in; }
</style></head><body><div class="box"><p class="k">End of the sample</p><h1>%(title)s</h1>
<p>This sample holds the opening pages and Chapter 1. The full book has %(count)s.</p>
<p>It goes on with Chapter 2: %(next)s.</p></div></body></html>'''


def contents_next(pdf):
    """(the printed page where Chapter 2 starts, Chapter 2's title) from the contents page"""
    txt = subprocess.run(['pdftotext', '-layout', '-f', '1', '-l', '6', pdf, '-'], capture_output=True, text=True).stdout
    lines = txt.splitlines()
    for i, ln in enumerate(lines):
        m = re.match(r'^\s+2\s{2,}(.+?)\s+(\d+)\s*$', ln)
        if m:
            title = m.group(1).strip()
            nxt = lines[i + 1] if i + 1 < len(lines) else ''
            if re.match(r'^\s{4,}[a-z]', nxt) and not re.search(r'\d+\s*$', nxt):   # the rest of a long title, on the next line
                title += ' ' + nxt.strip()
            return int(m.group(2)), title
        m = re.match(r'^\s+2\s{2,}(.+?)\s*$', ln)   # the title runs onto a second line, which ends with the page number
        if m and i + 1 < len(lines):
            m2 = re.match(r'^\s+(.+?)\s+(\d+)\s*$', lines[i + 1])
            if m2:
                return int(m2.group(2)), (m.group(1) + ' ' + m2.group(1)).strip()
    raise SystemExit('no Chapter 2 on the contents page of ' + pdf)


def render(html_text, out_pdf):
    tmp = out_pdf + '.html'
    open(tmp, 'w', encoding='utf-8').write(html_text)
    js = ("const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage();"
          "await p.goto('file://'+process.argv[1]);await p.waitForTimeout(300);await p.pdf({path:process.argv[2],width:'6in',height:'9in',printBackground:true});await b.close();})();")
    subprocess.run(['node', '-e', js, tmp, out_pdf], check=True)
    os.remove(tmp)


def main():
    cfg = series_site.config()
    out = {}
    for b in cfg['books']:
        src = os.path.join(PRINT, b['id'] + '.pdf')
        if not os.path.exists(src):
            continue
        ch2, ch2_title = contents_next(src)
        r = PdfReader(src)
        w = PdfWriter()
        for i in range(ch2 - 1):   # printed page numbers are the physical pages in these books
            w.add_page(r.pages[i])
        ch2_title = re.sub(r'\s+', ' ', ch2_title)
        n = len(b.get('chapters', []))
        close_pdf = os.path.join(PRINT, 'sample-close.tmp.pdf')
        render(CLOSE % dict(color=b['color'], title=b['title'], next=ch2_title,
                            count=('%d chapters and an afterword' % (n - 1)) if b['n'] == 4 else '%d chapters' % n), close_pdf)
        w.add_page(PdfReader(close_pdf).pages[0])
        os.remove(close_pdf)
        w.add_metadata({'/Title': '%s: a free sample (Chapter 1)' % b['title'], '/Author': 'Patrick Christian Andrews'})
        dest = os.path.join(PRINT, 'sample-' + b['id'] + '.pdf')
        with open(dest, 'wb') as fh:
            w.write(fh)
        out[b['id']] = {'file': os.path.basename(dest), 'pages': ch2, 'bytes': os.path.getsize(dest)}
        print(os.path.basename(dest), ch2, 'pages', '%.1f MB' % (os.path.getsize(dest) / 1048576))
    json.dump({'about': 'make_samples.py: Chapter 1 of each book, free to download', 'samples': out},
              open(os.path.join(PRINT, 'samples.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
