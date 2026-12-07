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
SUB = 'Four books on understanding yourself and the people in your life: partners, family, friends, roommates and coworkers'   # owner, Dec 2026: written for readers new to the series
TITLE = 'The Complete Series'
COLOR, TINT = '#2B2620', '#F3EEE2'
PRICE = 39.99                         # [OWNER] see the listing: standard color at large trim costs about $1.00 + $0.0402 a page
LINE = 'Four books in one volume: know yourself, steady yourself, understand each other and share the load.'
BLURB = ('All four Spread Love & Acceptance books in one paperback. Book 1, Know Yourself Kindly, starts with you: where your way of seeing '
         'things came from, your wiring, your feelings and your worth. Book 2, Heal and Steady, is for the heavy days of stress, anger, worry, '
         'grief and repair. Book 3, Understanding Each Other, looks at how we hear, see and belong to each other. Book 4, Share the Load, makes '
         'the unseen work at home visible and offers a fair, kind way to share it.')
HOOK = 'Four books, one shelf.'

# the cover, written for someone who has never heard of the series, the books or the website
BACK_HOOK = 'Nobody has to be the villain.'
BACK_INTRO = ('Most of what goes wrong, inside us and between us, comes from people reading the same moment in different ways. '
              'We each bring a different history, a different kind of mind and a different load to carry. This book helps you see how that '
              'happens, and gives you kind, practical ways to get back in step.')
BACK_WHO = ('For anyone who wants to understand themselves better, and for couples, families, roommates, friends and teams who care about '
            'each other but keep getting out of step.')
BACK_LINES = {1: 'Starts with you: where your way of seeing things came from, your wiring, your feelings and your worth.',
              2: 'For the heavy days: stress, anger, worry, grief, repair and change.',
              3: 'How we hear, see and belong to each other, at home and in every group.',
              4: 'Makes the unseen work at home visible, with a fair, kind way to share it.'}
BACK_START = ('Each book stands on its own, so you can begin with whichever one fits what you’re facing right now. '
              'The chapters are short enough to read in one sitting.')
CHAPTER_GIVES = ['Everyday scenes you’ll recognize', 'Words you could use', 'One small thing to try this week', 'Workpapers to fill out, alone or together']


def hero_svg(books):
    """the front picture: the four books on a shelf, titles on their spines, with the people in your life around them"""
    A = S.book_art
    ink, cream = A.INK, '#FFF8EC'
    W, H, floor = 620, 470, 402
    g = ['<circle cx="310" cy="250" r="222" fill="#F1E6D0"/>']
    # the shelf
    g.append('<rect x="34" y="%d" width="552" height="15" rx="5" fill="#C29355" stroke="%s" stroke-width="2.6"/>' % (floor, ink))
    g.append('<path d="M92 %d v26 M528 %d v26" stroke="%s" stroke-width="7" stroke-linecap="round"/>' % (floor + 15, floor + 15, '#A8792F'))
    heights = {1: 326, 2: 282, 3: 308, 4: 292}
    lines = {1: ['Know Yourself Kindly'], 2: ['Heal and Steady'], 3: ['Understanding', 'Each Other'], 4: ['Share the Load']}
    bw, gap, x0 = 88, 6, 133
    tops = {}
    for i, b in enumerate(books):
        n = b['n']
        x, hgt = x0 + i * (bw + gap), heights[n]
        top = floor - hgt
        cx = x + bw / 2
        tops[n] = (cx, top)
        g.append('<rect x="%d" y="%d" width="%d" height="%d" rx="7" fill="%s" stroke="%s" stroke-width="3"/>' % (x, top, bw, hgt, b['color'], ink))
        g.append('<path d="M%d %dh%d M%d %dh%d" stroke="%s" stroke-width="3" stroke-linecap="round" opacity=".75"/>' % (
            x + 12, top + 20, bw - 24, x + 12, floor - 22, bw - 24, cream))
        g.append('<circle cx="%.1f" cy="%d" r="15" fill="%s"/><text x="%.1f" y="%d" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="700" '
                 'font-size="19" style="font-variant-numeric: lining-nums" fill="%s">%d</text>' % (cx, top + 48, cream, cx, top + 55, b['color'], n))
        mid = (top + 70 + floor - 30) / 2
        ls = lines[n]
        dys = [8] if len(ls) == 1 else [-5, 21]
        t = ''.join('<tspan x="0" y="%d">%s</tspan>' % (dy, S.esc(l)) for l, dy in zip(ls, dys))
        g.append('<text transform="translate(%.1f %.1f) rotate(90)" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="600" '
                 'font-size="%d" letter-spacing=".2" fill="%s">%s</text>' % (cx, mid, {1: 20}.get(n, 22) if len(ls) == 1 else 21, cream, t))
    # the people in your life: two on the shelf, four sitting on the books
    g.append(A.buddy(80, 360, 106, 'peach', -6, 1) + A.hands([(118, 372, 7)], 'peach'))
    g.append(A.buddy(540, 360, 106, 'mint', 6, -1) + A.hands([(502, 372, 7)], 'mint'))
    for n, tone, look, rot in ((1, 'sky', 1, -6), (2, 'butter', 1, -3), (3, 'lavender', -1, 3), (4, 'rose', -1, 6)):
        cx, top = tops[n]
        g.append(A.buddy(cx, top - 27, 70, tone, rot, look) + A.hands([(cx - 17, top + 1, 5.6), (cx + 17, top + 1, 5.6)], tone))
    g.append(A.heart(310, 34, 40) + A.heart(96, 248, 20) + A.heart(536, 236, 16))
    g.append(A.spark(60, 150, 16) + A.spark(572, 120, 14) + A.spark(452, 28, 10, '#EE8FA6') + A.spark(160, 26, 11) + A.spark(30, 290, 9, '#EE8FA6') + A.spark(596, 330, 10))
    return '<svg class="om-hero-svg" viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">%s</svg>' % (W, H, ''.join(g))


def cover_html(books):
    """the full-wrap cover (back, spine, front). build_pdfs.js sets --spine from the page count and turns the spine text on."""
    esc = S.esc
    rows = ''.join('<li style="--bc:%s"><strong>Book %d: %s</strong><span>%s</span></li>' % (b['color'], b['n'], esc(b['title']), esc(BACK_LINES[b['n']])) for b in books)
    gives = ''.join('<li>%s</li>' % esc(x) for x in CHAPTER_GIVES)
    rules = S.book_art.ledger_rules(round(TRIM[0] * 25.4), round(TRIM[1] * 25.4), '#E8DDBE', COLOR, top=22, step=7.5, left=12).replace('class="pe-rules"', 'class="cv-rules"')
    spine_t = esc('%s · %s' % (S.SERIES_TITLE, TITLE)) + '<em>%s</em>' % esc(B.AUTHOR)
    return '''<!doctype html>
<html lang="en-US"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Cover: %(title)s</title>
%(gfonts)s
<style>
%(fonts)s
:root { --spine: 1in; --acc: %(acc)s; --w: %(w)sin; --h: %(h)sin; --bleed: 0.125in; --ink: #2B2620; --soft: #5A5346; --paper: #FBF6EA; --cream: #FFFDF8; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; background: #fff; }
.cv { position: relative; width: calc(2 * var(--bleed) + 2 * var(--w) + var(--spine)); height: calc(2 * var(--bleed) + var(--h)); overflow: hidden; font-family: "Lora", Georgia, serif; color: var(--ink); }
.cv-back { position: absolute; left: 0; top: 0; bottom: 0; width: calc(var(--bleed) + var(--w)); background: var(--acc); color: var(--cream); }
.cv-spine { position: absolute; top: 0; bottom: 0; left: calc(var(--bleed) + var(--w)); width: var(--spine); background: var(--acc); color: var(--cream); }
.cv-front { position: absolute; right: 0; top: 0; bottom: 0; width: calc(var(--bleed) + var(--w)); background: var(--paper); }
.cv-front-trim { position: absolute; left: 0; top: var(--bleed); width: var(--w); height: var(--h); }
.cv-back-trim { position: absolute; left: var(--bleed); top: var(--bleed); width: var(--w); height: var(--h); }
.cv-rules { position: absolute; inset: 0; width: 100%%; height: 100%%; }
.cv-band { position: absolute; top: calc(-1 * var(--bleed)); left: 0; right: calc(-1 * var(--bleed)); height: calc(0.62in + var(--bleed)); background: var(--acc); color: var(--cream);
  display: flex; justify-content: space-between; align-items: flex-end; padding: 0 calc(0.45in + var(--bleed)) 0.15in 0.62in; font-family: "IBM Plex Mono", monospace; font-size: 7.6pt; letter-spacing: .18em; text-transform: uppercase; }
.cv-band span:last-child { font-family: "Lora", serif; font-style: italic; text-transform: none; letter-spacing: 0; font-size: 9pt; }
.om-top { position: absolute; left: 0.62in; right: 0.45in; top: 0.92in; }
.om-k { font-family: "IBM Plex Mono", monospace; font-weight: 500; font-size: 8.6pt; letter-spacing: .22em; text-transform: uppercase; color: #96412B; margin: 0 0 0.1in; }
.om-title { font-family: "Fraunces", Georgia, serif; font-weight: 600; font-size: 58pt; line-height: 0.98; letter-spacing: -.015em; margin: 0; }
.om-sub { font-style: italic; font-size: 13.6pt; line-height: 1.34; margin: 0.18in 0 0; color: var(--soft); max-width: 5.9in; text-wrap: balance; }
.om-hero { position: absolute; left: 0.3in; right: 0.22in; top: 3.62in; height: 5.0in; }
.om-hero-svg { width: 100%%; height: 100%%; display: block; }
.om-badge { position: absolute; right: 0.12in; top: 0.02in; width: 1.22in; height: 1.22in; border-radius: 50%%; background: #96412B; color: var(--cream); border: 2.4pt solid var(--ink);
  display: flex; flex-direction: column; align-items: center; justify-content: center; transform: rotate(8deg); text-align: center; }
.om-badge b { font-family: "Lora", Georgia, serif; font-weight: 700; font-size: 36pt; line-height: .9; font-variant-numeric: lining-nums; font-style: normal; }
.om-badge span { font-family: "IBM Plex Mono", monospace; font-size: 6.6pt; letter-spacing: .12em; text-transform: uppercase; line-height: 1.3; margin-top: .03in; }
.om-foot { position: absolute; left: 0.62in; right: 0.45in; bottom: 0.48in; border-top: .6pt solid var(--acc); padding-top: 0.14in; display: flex; justify-content: space-between; align-items: baseline; }
.om-by { font-style: italic; font-weight: 500; font-size: 17pt; letter-spacing: .02em; margin: 0; }
.om-vol { font-family: "IBM Plex Mono", monospace; font-size: 7.6pt; letter-spacing: .16em; text-transform: uppercase; color: var(--soft); margin: 0; }
.cv-back-in { position: absolute; left: 0.55in; right: 0.55in; top: 0.6in; bottom: 0.45in; }
.ob-k { font-family: "IBM Plex Mono", monospace; font-size: 7.6pt; letter-spacing: .2em; text-transform: uppercase; margin: 0 0 0.2in; opacity: .9; }
.ob-hook { font-family: "Fraunces", serif; font-weight: 600; font-size: 26pt; line-height: 1.1; margin: 0 0 0.16in; }
.ob-p { font-family: "Fraunces", serif; font-size: 12.4pt; line-height: 1.5; margin: 0 0 0.14in; }
.ob-who { font-style: italic; font-size: 11pt; line-height: 1.5; margin: 0 0 0.26in; opacity: .95; }
.ob-h { font-family: "IBM Plex Mono", monospace; font-size: 7.6pt; letter-spacing: .2em; text-transform: uppercase; margin: 0 0 0.1in; color: #F2C9B8; }
.ob-books { list-style: none; padding: 0; margin: 0 0 0.24in; }
.ob-books li { position: relative; padding: 0 0 0 0.26in; margin: 0 0 0.11in; font-size: 10pt; line-height: 1.4; }
.ob-books li::before { content: ""; position: absolute; left: 0; top: 0.04in; width: 0.14in; height: 0.14in; border-radius: 0.03in; background: var(--bc); box-shadow: 0 0 0 1pt rgba(255,253,248,.55); }
.ob-books strong { display: block; font-family: "Fraunces", serif; font-weight: 600; font-size: 11.6pt; }
.ob-books span { opacity: .92; }
.ob-start { font-size: 10.4pt; line-height: 1.45; margin: 0.28in 0 0; }
.ob-gives { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 0.06in 0.2in; font-size: 9.6pt; line-height: 1.35; }
.ob-gives li { position: relative; padding-left: 0.2in; }
.ob-gives li::before { content: "✓"; position: absolute; left: 0; color: #F2C9B8; font-weight: 700; }
.cv-free { position: absolute; left: 0; bottom: 0; display: flex; gap: 0.14in; align-items: center; max-width: 3.2in; font-size: 8.8pt; line-height: 1.4; }
.cv-free .pe-qr { flex: 0 0 0.9in; width: 0.9in; height: 0.9in; background: #fff; padding: 0.04in; border-radius: 0.04in; }
.cv-free .pe-qr svg { width: 100%%; height: 100%%; display: block; }
.cv-free strong { display: block; font-weight: 600; }
.ob-note { position: absolute; left: 0; bottom: 1.06in; margin: 0; font-size: 7.6pt; font-style: italic; opacity: .8; max-width: 4.4in; }
/* KDP prints the barcode here: 2 x 1.2 in at the bottom right of the back cover. Nothing is drawn in it. */
.cv-barcode { position: absolute; right: 0.25in; bottom: 0.25in; width: 2in; height: 1.2in; }
.cv-spine-t { position: absolute; left: 50%%; top: 50%%; transform: translate(-50%%, -50%%) rotate(90deg); white-space: nowrap; font-family: "Fraunces", serif; font-weight: 600; font-size: min(12pt, calc((var(--spine) - 0.125in) * 0.9)); line-height: 1; margin: 0; letter-spacing: .02em; display: none; }
.cv-spine-t em { font-family: "Lora", serif; font-weight: 400; font-style: italic; margin-left: 0.3in; }
.has-spine-text .cv-spine-t { display: block; }
</style></head>
<body><div class="cv" id="cover">
<div class="cv-back"><div class="cv-back-trim"><div class="cv-back-in">
<p class="ob-k">%(series)s · %(title)s</p>
<p class="ob-hook">%(hook)s</p>
<p class="ob-p">%(intro)s</p>
<p class="ob-who">%(who)s</p>
<p class="ob-h">Four books in one volume</p>
<ul class="ob-books">%(rows)s</ul>
<p class="ob-h">In every chapter</p>
<ul class="ob-gives">%(gives)s</ul>
<p class="ob-h ob-start-h" style="margin-top:.28in">Start anywhere</p><p class="ob-start" style="margin:0">%(start)s</p>
<p class="ob-note">General education about people and relationships, not therapy or a diagnosis.</p>
<div class="cv-free"><span class="pe-qr" data-qr="%(site)s/"></span><span><strong>Free tools and workpapers that go with this book</strong>spreadloveandacceptance.com</span></div>
</div><div class="cv-barcode" aria-hidden="true"></div></div></div>
<div class="cv-spine"><p class="cv-spine-t">%(spine_t)s</p></div>
<div class="cv-front"><div class="cv-front-trim" id="front">%(rules)s
<div class="cv-band"><span>Four books in one volume</span><span>See it fairly. Say it kindly.</span></div>
<div class="om-top"><p class="om-k">%(title)s</p><p class="om-title">Spread Love<br>&amp; Acceptance</p><p class="om-sub">%(sub)s</p></div>
<div class="om-hero">%(hero)s<div class="om-badge"><b>4</b><span>books in<br>one volume</span></div></div>
<div class="om-foot"><p class="om-by">%(author)s</p><p class="om-vol">Books 1 to 4</p></div>
</div></div>
</div>
%(qrscript)s
</body></html>
''' % {'title': esc(TITLE), 'series': esc(S.SERIES_TITLE), 'gfonts': S.google_fonts(), 'fonts': S.font_faces(), 'acc': COLOR, 'w': TRIM[0], 'h': TRIM[1],
       'hook': esc(BACK_HOOK), 'start': esc(BACK_START), 'intro': esc(BACK_INTRO), 'who': esc(BACK_WHO), 'rows': rows, 'gives': gives, 'site': S.SITE, 'spine_t': spine_t,
       'rules': rules, 'sub': esc(SUB), 'hero': hero_svg(books), 'author': B.AUTHOR, 'qrscript': S.QR_SCRIPT}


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
    # the cover, written for readers who don't know the series yet
    cv = cover_html(books)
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
