#!/usr/bin/env python3
"""build_omnibus.py: Books 1 to 4 in one paperback, 7 x 10 in (owner, Dec 2026: "all four books in one book", "Yes for the 7x10",
the pocket guide left out).

    python3 tools/book/build_omnibus.py
    BOOK_SERIES=1 NODE_PATH=$(npm root -g) node tools/book/build_pdfs.js 8142 omnibus-complete-series

Each book is laid out by build_series.py exactly as in its own paperback, with one difference: a reference to a chapter
or a section in another book is a page slot, not a number from the last print, because every book is in the same print
(series_text.OMNIBUS). The four books are then put into one document (book/print/src/omnibus-complete-series.html):
  - one title page, one copyright page and one contents page for the volume;
  - each book after that: its own title page (always on a right-hand page) and its own contents, chapters and back matter;
    its own copyright page is left out (the volume's covers all four);
  - every place marker that two books share (a book's "contents", "notes", "glossary" and so on) gets the book's number in
    front ("b2notes"), and figures and filled-in examples are numbered 101, 102, ... 201, ... for the print run only, so
    build_pdfs.js finds each in its own book. The printed numbers do not change.
  - the page is 7 x 10 in (KDP large trim). The margins are the books' own, with a 0.75 in inside margin, which KDP asks
    for at 501 to 700 pages.
It also writes the volume's full-wrap cover (book/print/src/cover-omnibus-complete-series.html) and adds the print job to
book/print/src/series-src.json (only when named, so a normal run of the series does not print it).
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_series as S  # noqa: E402
import series_text as ST  # noqa: E402

B = S.B
ID = 'omnibus-complete-series'
TRIM = [7, 10]
COL_MM = 177.8 - 29 - 19.05          # the text column: 7 in, less the outside margin (29 mm) and the inside margin (0.75 in)
SUB = 'Books 1 to 4 in one volume'
TITLE = 'The Complete Series'
COLOR, TINT = '#2B2620', '#F3EEE2'
PRICE = 39.99                         # [OWNER] see the listing: standard color at large trim costs about $1.00 + $0.0402 a page
LINE = 'Four books in one volume: know yourself, steady yourself, understand each other and share the load.'
BLURB = ('All four Spread Love & Acceptance books in one paperback. Book 1, Know Yourself Kindly, starts with you: where your way of seeing '
         'things came from, your wiring, your feelings and your worth. Book 2, Heal and Steady, is for the heavy days of stress, anger, worry, '
         'grief and repair. Book 3, Understanding Each Other, looks at how we hear, see and belong to each other. Book 4, Share the Load, makes '
         'the unseen work at home visible and offers a fair, kind way to share it.')
HOOK = 'Four books, one shelf.'


def mangle(key):
    return re.sub(r'[^a-z0-9]', 'x', key.lower())


def book_html(b):
    return B.read(os.path.join(S.SRC, b['id'] + '.html'))


def body_of(t):
    m = re.search(r'<main class="read whole" id="main">(.*)</main>', t, re.S)
    return m.group(1)


def renumber(t, n, slugs):
    """the book's place markers, made unique in the volume (see the top of this file)"""
    # figures and filled-in examples: 101, 102, ... in Book 1, 201, ... in Book 2
    def fig(m):
        f = m.group(0)
        num = re.search(r'class="book-fig-n"[^>]*>[^<]*?(\d+)', f)
        if not num:
            return f
        return f.replace('<figure ', '<figure data-fig-n="%d" ' % (n * 100 + int(num.group(1))), 1)
    t = re.sub(r'<figure class="book-fig\b.*?</figure>', fig, t, flags=re.S)
    t = re.sub(r'data-ex-n="(\d+)"', lambda m: 'data-ex-n="%d"' % (n * 100 + int(m.group(1))), t)
    keep = set(mangle(s) for s in slugs)
    # the glossary's own anchors repeat in every book
    t = t.replace(' id="gl-', ' id="b%dgl-' % n).replace('href="#gl-', 'href="#b%dgl-' % n)

    def own(key):
        return key in slugs or key.startswith('a-') or re.match(r'^(fig|ex)-\d+$', key)
    # the keys the book uses for its own places: page slots, recto pads, the outline, links inside the book
    keys = set(re.findall(r'data-pg="([^"]+)"', t)) | set(re.findall(r'data-for="([^"]+)"', t))
    m = re.search(r'<script type="application/json" id="pe-outline">(.*?)</script>', t, re.S)
    outline = json.loads(m.group(1)) if m else {}
    keys |= set(k for _t, k, _l in outline.get('outline', []))
    keys = set(k for k in keys if not own(k))
    for k in sorted(keys, key=len, reverse=True):
        nk = 'b%d%s' % (n, k)
        t = t.replace('data-pg="%s"' % k, 'data-pg="%s"' % nk).replace('data-for="%s"' % k, 'data-for="%s"' % nk)
        t = t.replace('href="#%s"' % k, 'href="#%s"' % nk).replace(' id="%s"' % k, ' id="%s"' % nk)
    # the markers themselves (their text is the key, lowercased, with x for anything not a letter or a digit)
    def mk(m_):
        k = m_.group(1)
        if k in keep or k.startswith('ax') or re.match(r'^(figx|exx|mqx)\d+$', k):   # margin codes are numbered across the run already
            return m_.group(0)
        return '>zqb%d%sqz<' % (n, k)
    t = re.sub(r'>zq([a-z0-9]+)qz<', mk, t)
    for row in outline.get('outline', []):
        if row[1] in keys:
            row[1] = 'b%d%s' % (n, row[1])
    return t, outline, keys


def front(books):
    esc = B.esc
    title = ('<section class="ps-title pe-only" style="--acc:%s">%s<div class="ps-title-top"><p class="ps-title-k">%s</p><p class="ps-title-t">%s</p>'
             '<p class="ps-title-s">%s</p></div><div class="ps-title-art">%s</div><div class="ps-title-by"><p class="ps-title-a">by %s</p>'
             '<p class="ps-title-p">Independently published<br>spreadloveandacceptance.com</p></div></section>') % (
        COLOR, B.mark('titlep'), esc(S.SERIES_TITLE), esc(TITLE), esc(SUB), S.series_site.art('boxset'), B.AUTHOR)
    copy = ('<section class="ps-copy pe-only"><div class="ps-copy-in">'
            '<p><em>%s</em>: <em>%s</em>. %s.<br>By %s. Independently published.</p>'
            '<p>Copyright © 2026 %s. Text and pictures by the author. First print edition, %s. Printed on demand.</p>'
            '<p>This volume holds four books, each also sold on its own: Book 1, <em>Know Yourself Kindly</em>; Book 2, <em>Heal and Steady</em>; '
            'Book 3, <em>Understanding Each Other</em>; and Book 4, <em>Share the Load</em>. Each book keeps its own title page, contents and back matter, '
            'and the page numbers run through the whole volume. A reference to another book gives its page in this volume.</p>'
            '<p>The series and other great books can be found on Amazon. To learn more about the program, visit spreadloveandacceptance.com.</p>'
            '<p>You may copy pages of this book for personal use and for non-commercial teaching, with credit to “Spread Love &amp; Acceptance, spreadloveandacceptance.com.” All other rights reserved.</p>'
            '<p><strong>Not therapy.</strong> These books are general education about people and relationships. They are not a diagnosis or a treatment, and they can’t know your situation. '
            'The author and publisher are not responsible for any loss or harm from the use of these books.</p>'
            '<p><strong>The examples are made up.</strong> Any likeness to real people is coincidence, and none of them is a testimonial.</p>'
            '<p>The research the chapters mention is listed briefly at the back of each book. The full list, with what each study found and links, is at '
            '<a href="https://spreadloveandacceptance.com/research.html">spreadloveandacceptance.com/go/read</a>.</p>'
            '<p>Set in Lora, Fraunces and IBM Plex Mono.</p></div></section>') % (
        esc(S.SERIES_TITLE), esc(TITLE), esc(SUB), B.AUTHOR, B.AUTHOR, B.UPDATED)
    rows = []
    for b in books:
        n = b['n']
        rows.append('<li class="pe-toc-row is-ch om-book"><a href="#b%dtitlep"><span class="pe-toc-l">Book %d</span><span class="pe-toc-t">%s</span>'
                    '<span class="pe-toc-dots"></span>%s</a></li>' % (n, n, esc(b['title']), B.pg('b%dtitlep' % n)))
        for slug in b['chapters']:
            num, _lab = S.chapter_label(slug, b)
            rows.append(B.toc_row(slug, esc(num or 'Afterword'), esc(S.ch_title(slug)), 'om-ch'))
    toc = ('<nav class="pe-toc ps-toc pe-only om-toc" aria-label="Contents">%s<h1>Contents</h1><ol class="pe-toc-list">%s</ol></nav>') % (
        B.mark('contents'), ''.join(rows))
    return title + '\n' + copy + '\n' + toc


CSS = '''<style media="print">
/* the combined volume (build_omnibus.py): 7 x 10 in, KDP large trim, a 0.75 in inside margin */
@page { size: 7in 10in; margin: 15.24mm 29mm 19.05mm 19.05mm; }
@page :right { margin: 15.24mm 29mm 19.05mm 19.05mm; }
@page :left { margin: 15.24mm 19.05mm 19.05mm 29mm; }
@page pe-full:right { margin: 15.24mm 12.7mm 19.05mm 19.05mm; }
@page pe-full:left { margin: 15.24mm 19.05mm 19.05mm 12.7mm; }
.ps-title, .ps-copy { height: 211.4mm; }
.ps-title.om-title { break-before: page; }
.om-toc .pe-toc-row.om-book { margin-top: 3.2mm; }
.om-toc .pe-toc-row.om-book .pe-toc-l { color: var(--brass); }
.om-toc .pe-toc-row.om-book .pe-toc-t { font-family: "Fraunces", serif; font-weight: 600; font-size: 11pt; }
.om-toc .pe-toc-row.om-ch .pe-toc-t { font-size: 9.4pt; }
.om-toc .pe-toc-row.om-ch .pe-toc-l { font-size: 9pt; }
</style>
'''


def build():
    ST.OMNIBUS = True
    ST.XREF_ADD = B.XREFS.add
    src = S.SRC
    S.SRC = os.path.join(src, 'omnibus-parts')
    os.makedirs(S.SRC, exist_ok=True)
    where = S.where_map()
    books = S.books()
    # twice: the first pass learns which sections the other books point to, so the second puts a marker on each
    for _ in range(2):
        for b in books:
            S.build_book(b, where)
    slugs = set(s for b in books for s in b['chapters'])
    parts, outline = [], []
    head = None
    for b in books:
        t = book_html(b)
        if head is None:
            head = t.split('<body', 1)[0]
        t, ol, _keys = renumber(t, b['n'], slugs)
        body = body_of(t)
        # the book's own copyright page is left out: the volume's covers all four
        body = re.sub(r'<section class="ps-copy pe-only">.*?</section>', '', body, count=1, flags=re.S)
        body = body.replace('<section class="ps-title pe-only"', '<div class="pe-recto-pad pe-only" data-for="b%dtitlep"></div><section class="ps-title pe-only om-title"' % b['n'], 1)
        parts.append('<!-- Book %d -->\n%s' % (b['n'], body))
        outline.append(['Book %d: %s' % (b['n'], b['title']), 'b%dtitlep' % b['n'], 0])
        outline += [[x[0], x[1], 1] for x in ol.get('outline', []) if not x[1].endswith('copyright')]
    head = re.sub(r'<title>.*?</title>', '<title>%s: %s</title>' % (B.esc(S.SERIES_TITLE), TITLE), head, count=1)
    head = head.replace('</head>', CSS + '</head>') if '</head>' in head else head + CSS
    meta = {'outline': [['Title page', 'titlep', 0], ['Contents', 'contents', 0]] + outline, 'title': '%s: %s' % (S.SERIES_TITLE, TITLE),
            'author': B.AUTHOR, 'subject': LINE}
    tail = book_html(books[0]).split('</main>', 1)[1]
    tail = re.sub(r'<script type="application/json" id="pe-outline">.*?</script>',
                  lambda _m: '<script type="application/json" id="pe-outline">%s</script>' % json.dumps(meta).replace('</', '<\\/'), tail, count=1, flags=re.S)
    page = (head + '<body class="whole-book pe-book pe-series pe-omnibus" data-pe="%s">\n<main class="read whole" id="main">\n' % ID
            + front(books) + '\n' + '\n'.join(parts) + '\n</main>' + tail)
    S.SRC = src
    B.write(os.path.join(src, ID + '.html'), page)
    # the cover: the series' cover, 7 x 10 in, with the box set's picture
    item = {'id': ID, 'title': TITLE, 'short_title': TITLE, 'sub': SUB, 'color': COLOR, 'tint': TINT, 'art': 'boxset', 'line': LINE,
            'blurb': BLURB, 'hook': HOOK, 'n': 0}
    cv = S.cover_html(item, TRIM, boxset=True)
    # the back lists only the four books this volume holds
    cv = re.sub(r'<li style="--bc:[^"]*"><span>(?:Workbook|Pocket guide)</span>.*?</li>', '', cv)
    cv = cv.replace('</style>', '.cv-text { top: 1.2in; } .cv-title { font-size: 50pt; } .cv-sub { font-size: 14pt; max-width: 5.4in; } '
                    '.cv-art { top: 3.9in; height: 4.4in; } .cv-art::before { width: 4.2in; height: 4.2in; } .cv-art .pe-art { width: 4.9in; } '
                    '.cv-blurb { font-size: 13pt; } .cv-hook { font-size: 22pt; } .cv-series { font-size: 9.4pt; }\n</style>', 1)
    B.write(os.path.join(src, 'cover-%s.html' % ID), cv)
    # the print job (only when named)
    jf = os.path.join(src, 'series-src.json')
    j = json.load(open(jf, encoding='utf-8'))
    j['jobs'] = [x for x in j['jobs'] if x['id'] != ID]
    j['jobs'].append({'id': ID, 'kind': 'book', 'trim': TRIM, 'colPx': int(round(COL_MM / 25.4 * 96)), 'paper_in': S.PAPER_IN, 'price': PRICE,
                      'cost': 'kdp_large', 'cover': 'cover-' + ID, 'title': '%s: %s' % (S.SERIES_TITLE, TITLE), 'n': 0,
                      'chapters': sum(len(b['chapters']) for b in books), 'only_when_named': True})
    B.write(jf, json.dumps(j, indent=1) + '\n')
    print('omnibus: wrote %s.html (%d books, %d chapters) and its cover; print it with: BOOK_SERIES=1 node tools/book/build_pdfs.js 8142 %s' % (
        ID, len(books), sum(len(b['chapters']) for b in books), ID))


if __name__ == '__main__':
    build()
