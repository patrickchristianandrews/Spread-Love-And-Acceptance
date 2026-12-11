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
COL_MM = 177.8 - 12.7 - 19.05        # the text column: 7 in, less the outside margin (0.5 in) and the inside margin (0.75 in)
SUB = 'Four books on understanding yourself, growing together and building healthy, resilient bonds with partners, family, friends, roommates and coworkers'   # owner, Dec 2026: written for readers new to the series
TITLE = 'The Complete Series'
COLOR, TINT = '#2B2620', '#F3EEE2'
PRICE = 29.99                         # owner, Dec 2026: black ink at $29.99 (standard color at this length would keep only $2.57 at $39.99)
HARDCOVER_PRICE = 39.99               # owner, Dec 2026: and a black-ink hardcover at $39.99, the same interior
# KDP hardcover (case laminate) cover: the art runs 0.787 in past the trim at each side and 0.7085 in at the top and bottom
# (0.591 in wrap plus the board overhang), and the spine is the page spine plus 0.189 in for the boards. These are the figures
# cover calculators quote for KDP (KDP's own pages could not be opened from the build machine): check KDP's cover calculator.
CASE = {'edge_x': 0.787, 'edge_y': 0.7085, 'spine_add': 0.189}
LINE = 'Four books in one volume: know yourself, steady yourself, understand each other and share the load.'
BLURB = ('All four Spread Love & Acceptance books in one volume. Book 1, Know Yourself Kindly, starts with you: where your way of seeing '
         'things came from, your wiring, your feelings and your worth. Book 2, Heal and Steady, is for the heavy days of stress, anger, worry, '
         'grief and repair. Book 3, Understanding Each Other, looks at how we hear, see and belong to each other. Book 4, Share the Load, makes '
         'the unseen work at home visible and offers a fair, kind way to share it.')
HOOK = 'Four books, one shelf.'

# the cover, written for someone who has never heard of the series, the books or the website
BACK_SCENE = ('It starts with the trash. Or a text that sounded colder than it was meant to. Or a simple question at the end of a long day. '
              'Four sentences later nobody is talking about the trash, and neither of you could say when it turned.')
BACK_HOOK = 'Nobody has to be the villain.'
BACK_INTRO = ('Most of what goes wrong, inside us and between us, comes from people reading the same moment in different ways. '
              'We each bring a different history, a different kind of mind and a different load to carry. These four books show you how that '
              'happens, in plain words and everyday scenes, and give you kind, practical ways to get back in step and build bonds that hold up '
              'through hard seasons.')
BACK_LEARN = ['Why you react the way you do, and how to explain it kindly, to yourself and to others',
              'How to steady yourself through stress, anger, worry, grief and change',
              'How to say hard things so they land, and how to repair when they don’t',
              'How trust, closeness and belonging are built, and rebuilt, in small moments',
              'How to share the work at home and at work fairly, without keeping score']
BACK_WHO = ('For anyone who wants to understand themselves better, and for partners, families, roommates, friends and coworkers who care '
            'about each other but keep getting out of step.')
BACK_LINES = {1: 'Where your way of seeing came from, and your feelings, wiring and worth.',
              2: 'For the heavy days: stress, anger, worry, grief, repair and change.',
              3: 'How we hear, see and belong to each other, at home and in every group.',
              4: 'The work nobody sees at home, and a fair, kind way to share it.'}
BACK_START = 'Each book stands on its own, so start with whichever one fits what you’re facing right now.'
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


def cover_html(books, case=False):
    """the full-wrap cover (back, spine, front). build_pdfs.js sets --spine from the page count and turns the spine text on."""
    esc = S.esc
    rows = ''.join('<li style="--bc:%s"><strong>Book %d: %s</strong><span>%s</span></li>' % (b['color'], b['n'], esc(b['title']), esc(BACK_LINES[b['n']])) for b in books)
    gives = ''.join('<li>%s</li>' % esc(x) for x in CHAPTER_GIVES)
    learn = ''.join('<li>%s</li>' % esc(x) for x in BACK_LEARN)
    rules = S.book_art.ledger_rules(round(TRIM[0] * 25.4), round(TRIM[1] * 25.4), '#E8DDBE', COLOR, top=22, step=7.5, left=12).replace('class="pe-rules"', 'class="cv-rules"')
    spine_t = esc('%s · %s' % (S.SERIES_TITLE, TITLE)) + '<em>%s</em>' % esc(B.AUTHOR)
    return '''<!doctype html>
<html lang="en-US"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Cover: %(title)s</title>
%(gfonts)s
<style>
%(fonts)s
:root { --spine: 1in; --acc: %(acc)s; --w: %(w)sin; --h: %(h)sin; --bx: %(bx)sin; --by: %(by)sin; --ink: #2B2620; --soft: #5A5346; --paper: #FBF6EA; --cream: #FFFDF8; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; background: #fff; }
.cv { position: relative; width: calc(2 * var(--bx) + 2 * var(--w) + var(--spine)); height: calc(2 * var(--by) + var(--h)); overflow: hidden; font-family: "Lora", Georgia, serif; color: var(--ink); }
.cv-back { position: absolute; left: 0; top: 0; bottom: 0; width: calc(var(--bx) + var(--w)); background: var(--acc); color: var(--cream); }
.cv-spine { position: absolute; top: 0; bottom: 0; left: calc(var(--bx) + var(--w)); width: var(--spine); background: var(--acc); color: var(--cream); }
.cv-front { position: absolute; right: 0; top: 0; bottom: 0; width: calc(var(--bx) + var(--w)); background: var(--paper); }
.cv-front-trim { position: absolute; left: 0; top: var(--by); width: var(--w); height: var(--h); }
.cv-back-trim { position: absolute; left: var(--bx); top: var(--by); width: var(--w); height: var(--h); }
.cv-rules { position: absolute; inset: 0; width: 100%%; height: 100%%; }
.cv-band { position: absolute; top: calc(-1 * var(--by)); left: 0; right: calc(-1 * var(--bx)); height: calc(0.62in + var(--by)); background: var(--acc); color: var(--cream);
  display: flex; justify-content: space-between; align-items: flex-end; padding: 0 calc(0.45in + var(--bx)) 0.15in 0.62in; font-family: "IBM Plex Mono", monospace; font-size: 7.6pt; letter-spacing: .18em; text-transform: uppercase; }
.cv-band span:last-child { font-family: "Lora", serif; font-style: italic; text-transform: none; letter-spacing: 0; font-size: 9pt; }
.om-top { position: absolute; left: 0.62in; right: 0.45in; top: 0.92in; }
.om-k { font-family: "IBM Plex Mono", monospace; font-weight: 500; font-size: 8.6pt; letter-spacing: .22em; text-transform: uppercase; color: #96412B; margin: 0 0 0.1in; }
.om-title { font-family: "Fraunces", Georgia, serif; font-weight: 600; font-size: 58pt; line-height: 0.98; letter-spacing: -.015em; margin: 0; }
.om-sub { font-style: italic; font-size: 13.6pt; line-height: 1.34; margin: 0.18in 0 0; color: var(--soft); max-width: 5.9in; text-wrap: balance; }
.om-hero { position: absolute; left: 0.42in; right: 0.3in; top: 3.92in; height: 4.72in; }
.om-hero-svg { width: 100%%; height: 100%%; display: block; }
.om-badge { position: absolute; right: 0.12in; top: 0.02in; width: 1.22in; height: 1.22in; border-radius: 50%%; background: #96412B; color: var(--cream); border: 2.4pt solid var(--ink);
  display: flex; flex-direction: column; align-items: center; justify-content: center; transform: rotate(8deg); text-align: center; }
.om-badge b { font-family: "Lora", Georgia, serif; font-weight: 700; font-size: 36pt; line-height: .9; font-variant-numeric: lining-nums; font-style: normal; }
.om-badge span { font-family: "IBM Plex Mono", monospace; font-size: 6.6pt; letter-spacing: .12em; text-transform: uppercase; line-height: 1.3; margin-top: .03in; }
.om-foot { position: absolute; left: 0.62in; right: 0.45in; bottom: 0.48in; border-top: .6pt solid var(--acc); padding-top: 0.14in; display: flex; justify-content: space-between; align-items: baseline; }
.om-by { font-style: italic; font-weight: 500; font-size: 17pt; letter-spacing: .02em; margin: 0; }
.om-vol { font-family: "IBM Plex Mono", monospace; font-size: 7.6pt; letter-spacing: .16em; text-transform: uppercase; color: var(--soft); margin: 0; }
.cv-back-in { position: absolute; left: 0.55in; right: 0.55in; top: 0.6in; bottom: 0.45in; }
.ob-k { font-family: "IBM Plex Mono", monospace; font-size: 7.6pt; letter-spacing: .2em; text-transform: uppercase; margin: 0 0 0.16in; opacity: .9; }
.ob-scene { font-style: italic; font-size: 10.8pt; line-height: 1.5; margin: 0 0 0.14in; color: #F2E6D4; }
.ob-learn { list-style: none; padding: 0; margin: 0 0 0.2in; font-size: 10pt; line-height: 1.38; }
.ob-learn li { position: relative; padding-left: 0.2in; margin: 0 0 0.05in; }
.ob-learn li::before { content: ""; position: absolute; left: 0.02in; top: 0.07in; width: 0.08in; height: 0.08in; border-radius: 50%%; background: #F2C9B8; }
.ob-hook { font-family: "Fraunces", serif; font-weight: 600; font-size: 25pt; line-height: 1.1; margin: 0 0 0.12in; }
.ob-p { font-family: "Fraunces", serif; font-size: 11.3pt; line-height: 1.46; margin: 0 0 0.18in; }
.ob-who { font-style: italic; font-size: 10pt; line-height: 1.45; margin: 0.18in 0 0; opacity: .95; }
.ob-h { font-family: "IBM Plex Mono", monospace; font-size: 7.6pt; letter-spacing: .2em; text-transform: uppercase; margin: 0 0 0.1in; color: #F2C9B8; }
.ob-books { list-style: none; padding: 0; margin: 0 0 0.16in; display: grid; grid-template-columns: 1fr 1fr; gap: 0.08in 0.22in; }
.ob-books li { position: relative; padding: 0 0 0 0.24in; margin: 0; font-size: 9pt; line-height: 1.32; }
.ob-books li::before { content: ""; position: absolute; left: 0; top: 0.04in; width: 0.14in; height: 0.14in; border-radius: 0.03in; background: var(--bc); box-shadow: 0 0 0 1pt rgba(255,253,248,.55); }
.ob-books strong { display: block; font-family: "Fraunces", serif; font-weight: 600; font-size: 10.6pt; }
.ob-books span { opacity: .92; }
.ob-start { font-size: 9.8pt; line-height: 1.4; margin: 0.12in 0 0; }
.ob-gives { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 0.06in 0.2in; font-size: 9.6pt; line-height: 1.35; }
.ob-gives li { position: relative; padding-left: 0.2in; }
.ob-gives li::before { content: "✓"; position: absolute; left: 0; color: #F2C9B8; font-weight: 700; }
.cv-free { position: absolute; left: 0; bottom: 0; display: flex; gap: 0.14in; align-items: center; max-width: 3.95in; font-size: 8.8pt; line-height: 1.4; }
.cv-free .pe-qr { flex: 0 0 0.9in; width: 0.9in; height: 0.9in; background: #fff; padding: 0.04in; border-radius: 0.04in; }
.cv-free .pe-qr svg { width: 100%%; height: 100%%; display: block; }
.cv-free strong { display: block; font-weight: 600; }
.ob-note { display: block; margin-top: 0.06in; font-size: 7.4pt; opacity: .8; }
/* KDP prints the barcode here: 2 x 1.2 in at the bottom right of the back cover. Nothing is drawn in it. */
.cv-barcode { position: absolute; right: 0.25in; bottom: 0.25in; width: 2in; height: 1.2in; }
.cv-spine-t { position: absolute; left: 50%%; top: 50%%; transform: translate(-50%%, -50%%) rotate(90deg); white-space: nowrap; font-family: "Fraunces", serif; font-weight: 600; font-size: min(12pt, calc((var(--spine) - 0.125in) * 0.9)); line-height: 1; margin: 0; letter-spacing: .02em; display: none; }
.cv-spine-t em { font-family: "Lora", serif; font-weight: 400; font-style: italic; margin-left: 0.3in; }
.has-spine-text .cv-spine-t { display: block; }
</style></head>
<body><div class="cv" id="cover">
<div class="cv-back"><div class="cv-back-trim"><div class="cv-back-in">
<p class="ob-k">%(series)s · %(title)s</p>
<p class="ob-scene">%(scene)s</p>
<p class="ob-hook">%(hook)s</p>
<p class="ob-p">%(intro)s</p>
<p class="ob-h">What you’ll learn</p>
<ul class="ob-learn">%(learn)s</ul>
<p class="ob-h">Four books in one volume</p>
<ul class="ob-books">%(rows)s</ul>
<p class="ob-h">In every chapter</p>
<ul class="ob-gives">%(gives)s</ul>
<p class="ob-start">%(start)s</p>
<p class="ob-who">%(who)s</p>
<div class="cv-free"><span class="pe-qr" data-qr="%(site)s/"></span><span><strong>Free tools and workpapers that go with this book</strong>spreadloveandacceptance.com<em class="ob-note">General education about people and relationships, not therapy or a diagnosis.</em></span></div>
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
''' % {'title': esc(TITLE), 'series': esc(S.SERIES_TITLE), 'gfonts': S.google_fonts(), 'fonts': S.font_faces(), 'acc': COLOR, 'w': TRIM[0], 'h': TRIM[1], 'bx': CASE['edge_x'] if case else 0.125, 'by': CASE['edge_y'] if case else 0.125,
       'hook': esc(BACK_HOOK), 'scene': esc(BACK_SCENE), 'learn': learn, 'start': esc(BACK_START), 'intro': esc(BACK_INTRO), 'who': esc(BACK_WHO), 'rows': rows, 'gives': gives, 'site': S.SITE, 'spine_t': spine_t,
       'rules': rules, 'sub': esc(SUB), 'hero': hero_svg(books), 'author': B.AUTHOR, 'qrscript': S.QR_SCRIPT}


# the volume's guide to every chapter (owner, December 2026): a short look at what each chapter covers and what you take from it
GUIDE_TITLE = 'A short guide to every chapter'
GUIDE_LEDE = ('Before you start, here is a short look at every chapter in the four books: what it covers, the idea at its center and what '
              'you can take from it. Each book stands on its own, so begin with whichever one fits what you’re facing right now.')
GUIDE_BOOKS = {
    1: 'Starts with you: where your way of seeing things came from, how you work today and who you want to become.',
    2: 'For the heavy days: stress, anger, worry, grief, hurt and change, and how to find your footing again.',
    3: 'How we hear, see and belong to each other, at home, at work and in every group.',
    4: 'The work nobody sees in a shared home, and a fair, kind way to share it.',
}
GUIDE = {
    'self-1-then': 'Everyone sees the world through a lens shaped by their history: their family, their culture and what happened at each stage of growing up. '
                   'This chapter helps you write down the unwritten rules you learned at home, notice when an old rule is reading other people for you, and decide which rules to keep. '
                   'The central idea is that a reaction that seems too big for today is often older than today, and what you carry forward is yours to choose.',
    'self-2-now': 'Today’s you is made of two layers: your wiring, which stays fairly steady, and your weather, which changes with sleep, food, stress and the week you’ve had. '
                  'The chapter shows how to check your weather before you speak, ask where a feeling is coming from and tell people how you like to be spoken to. '
                  'It treats needs and limits as information, not demands, and being wired differently as different, not wrong.',
    'self-3-next': 'You aren’t finished, and some of who you become is up to you. Starting from what matters to you, the chapter walks through choosing one small goal, '
                   'naming what gets in the way, making the step tiny enough to repeat on a tired day and deciding ahead with a simple if-then. '
                   'The point is a plan built for your worst day, not your best, with kindness to yourself as part of it.',
    'understanding-1-feelings': 'A feeling is a signal that something matters, not a verdict or an order. This chapter explains how feelings show up in the body first, '
                                'why naming one makes it easier to hold, how feelings come in layers, rise and pass like waves, and spread between people. '
                                'It is especially useful if you grew up in a home that didn’t talk about feelings: you can feel something fully and still choose what you do next.',
    'understanding-7-worth': 'Your worth isn’t a score you keep earning. The chapter separates guilt (“I did a bad thing”) from shame (“I am bad”), explains why the inner critic '
                             'is trying to protect you, and shows why self-compassion makes it easier, not harder, to own a mistake and grow. '
                             'It also helps you tell feedback, criticism and put-downs apart.',
    'understanding-14-personality': 'Traits work like sliders, not boxes, and most of us sit near the middle. This chapter looks at temperament as a starting point, '
                                    'how situations shape what we do, what introversion really means and how people keep changing across life, including on purpose. '
                                    'Many clashes turn out to be about fit rather than fault, and labels such as “toxic” rarely help anyone understand what is going on.',
    'understanding-9-minds': 'Brains vary the way bodies do. This chapter explains autism, ADHD, sensory differences and learning differences in plain words, along with masking, '
                             'burnout, meltdowns, shutdowns, stimming and deep focus, none of which is a character flaw. It is written for neurodivergent people, diagnosed '
                             'or not, and for the people who live and work with them, and it ends with practical ways to meet in the middle, out loud.',
    'understanding-2-stress': 'Stress is your body getting ready to meet a demand, and how it feels depends on what you have to meet it with. The chapter introduces the ladder '
                              'of three everyday states (calm and connected, revved up, running on empty), explains why kind people say things they don’t mean when they’re '
                              'flooded, and shows how stress adds up like a tank filling. You learn to settle the body first, and which kinds of rest actually put something back.',
    'understanding-13-anger': 'Anger is a signal that something seems unfair, blocked or threatening, and it often guards a softer feeling underneath. This chapter covers what '
                              'to do in the hot minutes, why shouting feeds anger rather than emptying it, how to say it instead of throwing it and how to repair afterward. '
                              'It also helps you recognize when anger has turned into harm.',
    'understanding-16-worry': 'Worry, low mood and the after-effects of frightening events are common and human, and they are not weakness. The chapter explains anxiety as the '
                              'body’s alarm and why avoiding keeps fear going, the difference between a low patch and depression, and what trauma is and isn’t. '
                              'It favors small, steady steps (sleep, movement, people and a set time for worry) and shows how to support someone else.',
    'understanding-8-loss': 'Grief is love with nowhere to go. This chapter explains why grief comes in waves rather than neat stages, how it lives in the body and why some '
                            'losses nobody else sees. It treats big changes, even good ones, as losses too, and makes the case that you don’t have to “let go” or “get over it.” '
                            'Most people find a way through, and support helps.',
    'understanding-11-healing': 'Every close relationship has breaks, and repair is what counts. The chapter covers how to tell someone they hurt you, what a real apology '
                                'sounds like (it names it, owns it and mends it), what forgiveness is and isn’t, and how trust comes back through small kept promises. '
                                'It also shows how to heal when the other person never says sorry, and how old hurts shape new reactions.',
    'understanding-6-change': 'Change is hard for good reasons: habits save effort, so the old way is always the easy way. This chapter shows why a tiny first step and a '
                              'kinder setup outlast willpower, why being of two minds is normal, and why a slip says something about the plan, not your character. '
                              'It ends with how to support someone else’s change without trying to force it.',
    'understanding-10-values': 'Values are directions you keep walking in, not goals you finish. Borrowing from psychology and a little plain-spoken philosophy, this chapter '
                               'helps you find what matters to you (your strong feelings are a clue), handle two good things pulling against each other and put your effort '
                               'where it can land. Meaning, it argues, mostly comes from ordinary places: people, care and everyday work.',
    'chapter-1': 'Most clashes between people who care about each other aren’t about the words. They’re about pace, tone, timing and how tired everyone is. '
                        'Using the picture of two radios slightly out of tune, this chapter shows how to notice the drift, pause with a time to come back and go back in '
                        'with one clear sentence. A 90-second daily check-in keeps small drifts small.',
    'understanding-4-communication': 'Meaning is made between two people, and every message carries two things: the words and what they seem to say about the relationship. '
                                     'This chapter looks at listening as something you do, checking instead of guessing, starting hard conversations softly and why texts '
                                     'lose their tone on the way. Mix-ups are normal, and repair is the skill.',
    'understanding-3-seeing': 'Seeing is a best guess, and we fill the gaps with stories that feel like facts. This chapter explains why two people can watch the same moment '
                                  'and remember two different things, why we judge ourselves by our reasons and others by their actions, and how “us and them” changes what we see. '
                                  'It helps you tell an honest difference in memory from gaslighting, and makes the case for asking instead of guessing.',
    'understanding-5-belonging': 'Belonging is a basic need, and feeling left out is a signal, like hunger. The chapter explains how early bonds teach us what to expect from '
                                  'others, why these are patterns rather than boxes, and how trust is built, lost and rebuilt in small moments. '
                                  'Fitting in isn’t the same as belonging, and you can start building connection from wherever you are.',
    'understanding-15-love': 'Closeness grows from being known, one step at a time, and feeling understood matters more than grand gestures. This chapter looks at how old '
                             'maps show up in love, how love changes over the years and what it looks like at every age and in every kind of relationship, including for '
                             'people on their own. Love, in the end, is something you do.',
    'understanding-17-groups': 'The pull to fit in is old and strong, and we go along more than we think. This chapter explains how groups, authority and “us and them” shape '
                               'what we say and do, how every family is a small culture with unwritten rules and why online groups pull harder and faster. '
                               'It shows how to belong and still be yourself, and how to disagree kindly, and early.',
    'understanding-12-helping': 'Good intentions don’t always land, and helping well is a skill. The chapter starts with one question, “Ideas, or just someone to listen?”, '
                                'and shows why fixing can take away someone’s power, how to care without drowning in their feelings and why your limits make your help last. '
                                'It also covers noticing when you’re running on empty and letting others help you too.',
    'preface': 'Running a home takes a lot of work nobody sees: the noticing, remembering and planning often called the mental load. This chapter shows how to make it '
               'visible without blame. Each person writes only their own side of one ordinary week, and you read the two lists together. Usually the other person '
               'simply hasn’t seen it, and the list is for seeing, not keeping score.',
    'chapter-2': 'Instead of judging the split by last night’s dishes, this chapter looks at a whole month using three things: how the hours split, whether each '
                         'job has a named owner and how full each person’s stress tank is. Together they give one simple number from 0 to 1 that judges the setup, never '
                         'a person, and points to the best place to start.',
    'chapter-3': 'When one person’s stress tank is already full, a small question can get a big reaction. This chapter shows how to check your tank in a minute and '
                       'say it out loud, and how the same moment can look very different from seven angles, with both views true. '
                       'A full tank means “later,” not “never”: pause, name a time and come back.',
    'chapter-4': 'People who share a home often argue about fairness while using two different kinds without realizing it: fair by results (did it all get done?) and '
                      'fair by promises (did each of us do what we agreed?). This chapter shows how to agree on which one you’re using, why a job with an owner belongs '
                      'to that owner, why covering for someone should be said out loud and how to let a comment land before you react.',
    'chapter-5': 'Weekly check-ins miss patterns. Once a month, with four weeks of notes and one list, you look for the problems that keep coming back, and '
                          'a job that keeps slipping usually turns out to have no real owner. The look-back fixes the setup instead of repeating the same argument, '
                          'and it stays short, kind and never a review of either person.',
    'afterword': 'A short look back at what the four books add up to, and six threads that run through all of them: notice before you judge, settle before you '
                 'speak, say it plainly and kindly, small steps beat big pushes, repair is normal, and do your part, and only your part.',
}


def guide_html(books):
    esc = B.esc
    missing = [s_ for b in books for s_ in b['chapters'] if s_ not in GUIDE]
    if missing:
        raise SystemExit('omnibus: no guide entry for %s' % ', '.join(missing))
    out = ['<section class="om-guide pe-only" id="guide">%s<h1>%s</h1><p class="om-guide-lede">%s</p>' % (B.mark('guide'), esc(GUIDE_TITLE), esc(GUIDE_LEDE))]
    for b in books:
        out.append('<div class="om-guide-book" style="--bc:%s"><div class="om-guide-top"><p class="om-guide-bk"><span>Book %d</span>%s<span class="om-guide-pg">page %s</span></p>'
                   '<p class="om-guide-about">%s</p>' % (b['color'], b['n'], esc(b['title']), B.pg('b%dtitlep' % b['n']), esc(GUIDE_BOOKS[b['n']])))
        for i, slug in enumerate(b['chapters']):
            num, _lab = S.chapter_label(slug, b)
            out.append('<div class="om-guide-ch"><p class="om-guide-h"><span class="om-guide-n">%s</span><strong>%s</strong><span class="om-guide-pg">page %s</span></p>'
                       '<p class="om-guide-t">%s</p></div>' % (esc(num or 'Afterword'), esc(B.SHORT[slug]), B.pg(slug), esc(GUIDE[slug])))
            if i == 0:   # the book's heading stays on the page with its first chapter
                out.append('</div>')
        out.append('</div>')
    out.append('</section>')
    return ''.join(out)

def mangle(key):
    return re.sub(r'[^a-z0-9]', 'x', key.lower())


def book_html(b):
    return B.read(os.path.join(S.SRC, b['id'] + '.html'))


def page_rules_of(t, n):
    """the book's running-footer rules (build_series.page_rules), pointed at its places as renumber() named them"""
    m = [x for x in re.findall(r'<style media="print">.*?</style>', t, re.S) if '{page:s' in x]
    if not m:
        return ''
    r = m[0]
    for k, name in re.findall(r'#([a-z0-9-]+)\{page:(sb-[a-z0-9-]+)\}', r):
        nk = k if (' id="%s"' % k) in t else 'b%d%s' % (n, k)
        r = r.replace('#%s{page:%s}' % (k, name), '#%s{page:%s-b%d}' % (nk, name, n))
        r = re.sub(r'@page %s(:right|:left)' % re.escape(name), lambda mm: '@page %s-b%d%s' % (name, n, mm.group(1)), r)
    if n > 1:   # the series-wide defaults come once, from Book 1
        r = re.sub(r'^(<style media="print">)@page :right\{@bottom-left\{content:[^}]*\}\}@page :left\{@bottom-right\{content:[^}]*\}\}', r'\1', r)
    return r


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
            'and the page numbers run through the whole volume. A reference to another book gives its page in this volume. '
            # owner, Dec 2026: each book's page on the website; all four are listed at go/books
            'Each book has its own page on the website, with everything it mentions, chapter by chapter. All four are at spreadloveandacceptance.com/go/books.</p>'
            '<p>The series and other great books can be found on Amazon. To learn more about the program, visit spreadloveandacceptance.com.</p>'
            '<p>You may copy pages of this book for personal use and for non-commercial teaching, with credit to “Spread Love &amp; Acceptance, spreadloveandacceptance.com.” All other rights reserved.</p>'
            '<p><strong>Not therapy.</strong> These books are general education about people and relationships. They are not a diagnosis or a treatment, and they can’t know your situation. '
            'The author and publisher are not responsible for any loss or harm from the use of these books.</p>'
            '<p><strong>The examples are made up.</strong> Any likeness to real people is coincidence, and none of them is a testimonial.</p>'
            '<p>The research the chapters mention is listed briefly at the back of each book. The full list, with what each study found and links, is at '
            '<a href="https://spreadloveandacceptance.com/research.html">spreadloveandacceptance.com/go/read</a>.</p>'
            '<p>Set in Lora, Fraunces and IBM Plex Mono.</p></div></section>') % (
        esc(S.SERIES_TITLE), esc(TITLE), esc(SUB), B.AUTHOR, B.AUTHOR, B.UPDATED)
    rows = [B.toc_row('guide', '', esc(GUIDE_TITLE), 'is-front om-front')]
    for b in books:
        n = b['n']
        rows.append('<li class="pe-toc-row is-ch om-book"><a href="#b%dtitlep"><span class="pe-toc-l">Book %d</span><span class="pe-toc-t">%s</span>'
                    '<span class="pe-toc-dots"></span>%s</a></li>' % (n, n, esc(b['title']), B.pg('b%dtitlep' % n)))
        for slug in b['chapters']:
            num, _lab = S.chapter_label(slug, b)
            rows.append(B.toc_row(slug, esc(num or 'Afterword'), esc(S.ch_title(slug)), 'om-ch'))
    toc = ('<nav class="pe-toc ps-toc pe-only om-toc" aria-label="Contents">%s<h1>Contents</h1><ol class="pe-toc-list">%s</ol></nav>') % (
        B.mark('contents'), ''.join(rows))
    return title + '\n' + copy + '\n' + toc + '\n' + guide_html(books)


CSS = '''<style media="print">
/* the combined volume (build_omnibus.py): 7 x 10 in, KDP large trim, a 0.75 in inside margin */
@page { size: 7in 10in; margin: 15.24mm 12.7mm 19.05mm 19.05mm; }
@page :right { margin: 15.24mm 12.7mm 19.05mm 19.05mm; }
@page :left { margin: 15.24mm 19.05mm 19.05mm 12.7mm; }
@page pe-full:right { margin: 15.24mm 12.7mm 19.05mm 19.05mm; }
@page pe-full:left { margin: 15.24mm 19.05mm 19.05mm 12.7mm; }
.ps-title, .ps-copy { height: 211.4mm; }
.ps-title.om-title { break-before: page; }
.om-toc .pe-toc-row.om-book { margin-top: 3.2mm; }
.om-toc .pe-toc-row.om-book .pe-toc-l { color: var(--brass); }
.om-toc .pe-toc-row.om-book .pe-toc-t { font-family: "Fraunces", serif; font-weight: 600; font-size: 11pt; }
.om-toc .pe-toc-row.om-ch .pe-toc-t { font-size: 9.4pt; }
.om-toc .pe-toc-row.om-ch .pe-toc-l { font-size: 9pt; }
.om-guide { break-before: page; }
.om-guide h1 { margin-bottom: 2.5mm; }
.om-guide-lede { font-size: 10.4pt; line-height: 1.5; margin: 0 0 5mm; color: var(--soft, #5A5346); }
.om-guide-book { margin: 0 0 5mm; }
.om-guide-top { break-inside: avoid; }
.om-guide-book + .om-guide-book { margin-top: 7mm; }
.om-guide-bk { font-family: "Fraunces", serif; font-weight: 600; font-size: 15pt; line-height: 1.2; color: var(--bc); margin: 0 0 1.2mm; padding-bottom: 1.4mm;
  border-bottom: 1.2pt solid var(--bc); display: flex; align-items: baseline; gap: 2.4mm; break-after: avoid; }
.om-guide-bk > span:first-child { font-family: "IBM Plex Mono", monospace; font-weight: 500; font-size: 8pt; letter-spacing: .16em; text-transform: uppercase; }
.om-guide-bk .om-guide-pg, .om-guide-h .om-guide-pg { margin-left: auto; font-family: "IBM Plex Mono", monospace; font-weight: 400; font-size: 7.6pt; letter-spacing: .06em; color: #7A7163; white-space: nowrap; }
.om-guide-about { font-style: italic; font-size: 9.8pt; line-height: 1.45; margin: 0 0 3.4mm; }
.om-guide-ch { margin: 0 0 3.2mm; break-inside: avoid; }
.om-guide-h { display: flex; align-items: baseline; gap: 2mm; margin: 0 0 .8mm; break-after: avoid; }
.om-guide-n { font-family: "IBM Plex Mono", monospace; font-size: 7.6pt; letter-spacing: .1em; text-transform: uppercase; color: var(--bc); white-space: nowrap; }
.om-guide-h strong { font-family: "Fraunces", serif; font-weight: 600; font-size: 11pt; }
.om-guide-t { font-size: 9.6pt; line-height: 1.5; margin: 0; }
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
    parts, outline, rules = [], [], []
    head = None
    for b in books:
        t = book_html(b)
        if head is None:
            head = t.split('<body', 1)[0]
        t, ol, _keys = renumber(t, b['n'], slugs)
        rules.append(page_rules_of(t, b['n']))
        # a page that names its footer rules inline (the right-hand "Cozy, calm and free" page: style="page:sb-free") follows the renaming too
        t = re.sub(r'(style="[^"]*\bpage:)(sb-[a-z0-9-]+)(?=[;"])', lambda m_: '%s%s-b%d' % (m_.group(1), m_.group(2), b['n']), t)
        body = body_of(t)
        # the book's own copyright page is left out: the volume's covers all four
        body = re.sub(r'<section class="ps-copy pe-only">.*?</section>', '', body, count=1, flags=re.S)
        body = body.replace('<section class="ps-title pe-only"', '<div class="pe-recto-pad pe-only" data-for="b%dtitlep"></div><section class="ps-title pe-only om-title"' % b['n'], 1)
        parts.append('<!-- Book %d -->\n%s' % (b['n'], body))
        outline.append(['Book %d: %s' % (b['n'], b['title']), 'b%dtitlep' % b['n'], 0])
        outline += [[x[0], x[1], 1] for x in ol.get('outline', []) if not x[1].endswith('copyright')]
    # every book's running footers, not only Book 1's (final panel, Dec 2026: the back pages of Books 2 to 4 and the left-hand
    # footers there read "Book 1" or the series name)
    head = re.sub(r'<title>.*?</title>', '<title>%s: %s</title>' % (B.esc(S.SERIES_TITLE), TITLE), head, count=1)
    head = head.replace('</head>', CSS + '</head>') if '</head>' in head else head + CSS
    meta = {'outline': [['Title page', 'titlep', 0], ['Contents', 'contents', 0], [GUIDE_TITLE, 'guide', 0]] + outline, 'title': '%s: %s' % (S.SERIES_TITLE, TITLE),
            'author': B.AUTHOR, 'subject': LINE}
    tail = book_html(books[0]).split('</main>', 1)[1]
    # (the rules sit after </main> in each book's file, so Book 1's block there is the one swapped for all four)
    tail, k_ = re.subn(r'<style media="print">(?:(?!</style>).)*?\{page:s[bc]-.*?</style>', lambda _m: '\n'.join(rules), tail, count=1, flags=re.S)
    if not k_:
        raise SystemExit('build_omnibus: the running-footer rules were not found after </main>')
    tail = re.sub(r'<script type="application/json" id="pe-outline">.*?</script>',
                  lambda _m: '<script type="application/json" id="pe-outline">%s</script>' % json.dumps(meta).replace('</', '<\\/'), tail, count=1, flags=re.S)
    # owner, Dec 2026: printed in black ink, so the page is drawn in grays (build_pdfs.js calls peGray before printing)
    tail = tail.replace('</body>', S.GRAY_SCRIPT + '\n</body>', 1)
    page = (head + '<body class="whole-book pe-book pe-series pe-omnibus wb-bw" data-pe="%s">\n<main class="read whole" id="main">\n' % ID
            + front(books) + '\n' + '\n'.join(parts) + '\n</main>' + tail)
    S.SRC = src
    B.write(os.path.join(src, ID + '.html'), page)
    # the cover, written for readers who don't know the series yet
    cv = cover_html(books)
    B.write(os.path.join(src, 'cover-%s.html' % ID), cv)
    B.write(os.path.join(src, 'cover-%s-hardcover.html' % ID), cover_html(books, case=True))
    # the print job (only when named)
    jf = os.path.join(src, 'series-src.json')
    j = json.load(open(jf, encoding='utf-8'))
    j['jobs'] = [x for x in j['jobs'] if not x['id'].startswith(ID)]
    j['jobs'].append({'id': ID, 'kind': 'book', 'edition': 'bw', 'gray': True, 'trim': TRIM, 'colPx': int(round(COL_MM / 25.4 * 96)), 'paper_in': S.PAPER_IN, 'price': PRICE,
                      'cost': 'kdp_bw_large_long', 'cover': 'cover-' + ID, 'title': '%s: %s' % (S.SERIES_TITLE, TITLE), 'n': 0,
                      'chapters': sum(len(b['chapters']) for b in books), 'only_when_named': True})
    # the hardcover: the same interior PDF, its own case-laminate cover (build_pdfs.js: kind 'case' prints only the cover)
    j['jobs'].append(dict({'id': ID + '-hardcover', 'kind': 'case', 'of': ID, 'edition': 'bw', 'gray': True, 'trim': TRIM, 'paper_in': S.PAPER_IN, 'price': HARDCOVER_PRICE,
                           'cost': 'kdp_hc_bw', 'cover': 'cover-%s-hardcover' % ID, 'title': '%s: %s (hardcover)' % (S.SERIES_TITLE, TITLE), 'n': 0,
                           'only_when_named': True}, **CASE))
    B.write(jf, json.dumps(j, indent=1) + '\n')
    print('omnibus: wrote %s.html (%d books, %d chapters) and its cover; print it with: BOOK_SERIES=1 node tools/book/build_pdfs.js 8142 %s %s-hardcover' % (
        ID, len(books), sum(len(b['chapters']) for b in books), ID, ID))


if __name__ == '__main__':
    build()
