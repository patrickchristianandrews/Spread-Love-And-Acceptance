#!/usr/bin/env python3
"""build_book_pages.py: each book's own page on the website (owner, Dec 2026).

    python3 tools/go/build_book_pages.py      writes go/book1.html to go/book4.html and go/books.html (safe to run again)

Each printed book has one code, on its "Workpapers, tools and three friends" page, to spreadloveandacceptance.com/go/bookN.
That page lists every workpaper, tool and page the book points to, chapter by chapter, so a reader always has one address
that works, however the tools change. The combined book uses the same four pages, one for each of its parts, and
go/books lists all four.

Where the lists come from:
  tools/go/book-pages.json    the cards each chapter's margin codes open (written by tools/book/build_series.py)
  go/<page>.html              the cards themselves (name, one line, kind, Open link), so a tool that moves or is renamed
                              on its /go/ page is moved or renamed here too
  tools/go/enhancements.json  the owner's list of tools added since a book was printed ("Enhancements"); edit it and run
                              this script again, no book rebuild needed
"""
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GO = os.path.join(ROOT, 'go')
DOM = 'https://spreadloveandacceptance.com'
SERIES = 'Spread Love & Acceptance'
e = html.escape
SKIP = {'codes.html', 'books.html'}


def load(p, d=None):
    """a missing file gives d; a broken one stops the build with its line number (it never fails quietly)"""
    if not os.path.exists(p):
        return d
    try:
        return json.load(open(p, encoding='utf-8'))
    except ValueError as x:
        raise SystemExit('%s is not valid JSON: %s (look for a missing comma or quote, or a comma after the last entry)' % (os.path.relpath(p, ROOT), x))


def cards():
    """{'/go/self#brainmap': '<li class="go-card" ...>...</li>'} from every /go/ category page, and each page's name and line"""
    out, heads = {}, {}
    for fn in sorted(os.listdir(GO)):
        if not fn.endswith('.html') or fn in SKIP or re.match(r'book\d+\.html$', fn):
            continue
        s = open(os.path.join(GO, fn), encoding='utf-8').read()
        cat = fn[:-5]
        m = re.search(r'<h1 class="go-h1">(.*?)</h1>', s, re.S)
        ld = re.search(r'<p class="go-lede[^"]*">(.*?)</p>', s, re.S)
        ld = html.unescape(re.sub(r'<[^>]+>', '', ld.group(1))).strip() if ld else ''
        ld = re.split(r'(?<=[.!?])\s', ld)[0].rstrip('.') if ld else 'The full list from the books'
        heads['/go/' + cat] = (html.unescape(re.sub(r'<[^>]+>', '', m.group(1))).strip() if m else cat, ld)
        for m in re.finditer(r'<li class="go-card" id="([^"]+)">.*?</li>', s, re.S):
            out['/go/%s#%s' % (cat, m.group(1))] = m.group(0)
    return out, heads


def norm(code):
    """"/go/self#brainmap" from "/go/self.html#brainmap" or "https://spreadloveandacceptance.com/go/self#brainmap" """
    code = (code or '').strip()
    if code.startswith(DOM):
        code = code[len(DOM):] or '/'
    base, _, frag = code.partition('#')
    if base.endswith('.html') and base.startswith('/go/'):
        base = base[:-5]
    return base + ('#' + frag if frag else '')


def simple_card(cid, name, line, kind, href, pic=''):
    pic = pic or '<span class="go-mono">%s</span>' % e(name[:1].upper())
    return ('<li class="go-card" id="%s"><span class="go-pic" aria-hidden="true">%s</span><span class="go-tx">'
            '<span class="go-name">%s</span>%s<span class="go-kind">%s</span></span><a class="go-open" href="%s">Open<span class="sr-only"> %s</span></a></li>') % (
        e(cid), pic, e(name), ('<span class="go-line">%s</span>' % e(line)) if line else '', e(kind), e(href), e(name))


def tidy(li):
    """reader review (Dec 2026): on a book's page "Page" reads as a page of the book, so a web page is a "Guide"; the top
    of the page already says everything is free; and no name with two colons or a closing period"""
    li = li.replace('<span class="go-kind">Page</span>', '<span class="go-kind">Guide</span>')
    li = re.sub(r'(<span class="go-line">)Free(?:,| and) (\w)', lambda m: m.group(1) + m.group(2).upper(), li)
    li = re.sub(r'(<span class="go-name">Six-week program): (Week \d+)', r'\1, \2', li)
    li = re.sub(r'\.(</span><span class="go-line">)', r'\1', li)
    return li


def card_for(code, C, prefix):
    """the card a printed code opens, with its id made unique on this page (None when the card is gone)"""
    li = C.get(code)
    if not li:
        return None
    return tidy(re.sub(r'<li class="go-card" id="([^"]+)">', lambda m: '<li class="go-card" id="%s--%s">' % (prefix, m.group(1)), li, count=1))


def open_href(li):
    m = re.search(r'<a class="go-open" href="([^"]+)"', li)
    return m.group(1) if m else ''


def kind_rank(li):
    m = re.search(r'<span class="go-kind">([^<]*)', li)
    k = m.group(1) if m else ''
    return 0 if k.startswith('Workpaper') else 1 if k.startswith('Tool') else 2


def chapter_cards(codes, C, prefix, missing):
    """a chapter's cards: one per destination, the more exact one kept when two open the same page, workpapers first,
    then tools, then guides (each kept in the order the chapter names them)"""
    lis = []
    for code in codes:
        if '#' not in code:
            continue   # a whole list ("Guides and reading") or the home page: in "More from the books", once
        li = card_for(code, C, prefix)
        if li is None:
            missing.append(code + ' (its card is gone from the /go/ page)')
            continue
        lis.append(li)
    out, seen = [], set()
    for li in lis:
        h = open_href(li)
        base = h.split('#')[0]
        if h in seen:
            continue
        if '#' not in h and any(open_href(x).split('#')[0] == base and '#' in open_href(x) for x in lis):
            continue   # the same page, opened at its exact part by another card
        seen.add(h)
        out.append(li)
    return sorted(out, key=kind_rank)


def extra_card(it, C, prefix, problems):
    """an Enhancements entry: {"go": "/go/self#brainmap"} or {"name", "href", "line", "kind"}; "added" is shown when given"""
    li = None
    if it.get('go'):
        li = card_for(norm(it['go']), C, prefix)
        if li is None:
            problems.append('enhancement %r: no card %s on the /go/ pages' % (it.get('name') or it['go'], norm(it['go'])))
    elif it.get('name') and it.get('href'):
        li = simple_card(prefix + '--' + re.sub(r'[^a-z0-9]+', '-', it['name'].lower()).strip('-'), it['name'], it.get('line', ''),
                         it.get('kind', 'Tool'), it['href'])
    else:
        problems.append('enhancement %r: needs "go", or "name" and "href"' % it)
    if li and it.get('added'):
        li = li.replace('<span class="go-kind">', '<span class="go-kind">Added %s · ' % e(it['added']), 1)
    return li


STYLE = ('<style>.gb .go-mono{font-size:.72rem;white-space:nowrap}.gb .go-pic img{display:block;width:48px;height:auto;border-radius:4px}'
         '.gb .gb-empty{margin:.2rem 0 0}</style>')


def head_for(ask, path, title, desc):
    """the site's head, as on the /go/ pages (analytics, SEO and the app launch screen), made about this page"""
    h = ask[:ask.index('<body')]
    h = h.replace('/go/ask.html', path)
    h = re.sub(r'<title>.*?</title>', '<title>%s · From the Books · Spread Love &amp; Acceptance</title>' % e(title), h, count=1, flags=re.S)
    h = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m.group(1) + e(desc), h, count=1)
    h = re.sub(r'(<meta (?:property|name)="(?:og|twitter):title" content=")[^"]*', lambda m: m.group(1) + e(title), h)
    h = re.sub(r'(<meta (?:property|name)="(?:og|twitter):description" content=")[^"]*', lambda m: m.group(1) + e(desc), h)
    h = re.sub(r'<script type="application/ld\+json">.*?</script>\n?', '', h, flags=re.S)
    return h.replace('</head>', '<link rel="stylesheet" href="/assets/css/go-codes.css">\n%s\n</head>' % STYLE, 1)


def body_tag(ask):
    return re.search(r'<body[^>]*>', ask).group(0)


def book_nav(books, here):
    links = ''.join('<a href="/go/book%s.html"%s>Book %s: %s</a>' % (n, ' aria-current="page"' if n == here else '', n, e(b['title']))
                    for n, b in sorted(books.items()))
    return ('<nav class="go-nav no-bubble" aria-label="Every book’s page"><p>Every book has a page like this</p>%s'
            '<a href="/go/books.html">All four books, and the combined book</a></nav>') % links


def more_cards(codes, heads, prefix):
    """the whole lists the book's codes open, once each, and the free workbook"""
    lis, seen = [], set()
    for code in codes:
        g = code.split('#')[0]
        if g in heads and g not in seen:
            seen.add(g)
            lis.append(simple_card('%s--%s' % (prefix, g.rsplit('/', 1)[-1]), heads[g][0], heads[g][1], 'A set of tools', g + '.html'))
    lis.append(simple_card('%s--workbook' % prefix, 'The Workpapers: The Bound Edition', 'Every workpaper in one place, on big pages, free to download',
                           'Free download', '/book/download.html#workbook'))
    lis.append(simple_card('%s--research' % prefix, 'All the research', 'Every study the books mention, what it found, how strong it is, and links',
                           'Guide', '/research.html'))
    return lis


def build_book(n, b, books, C, heads, extras, ask, problems):
    path = '/go/book%s.html' % n
    title = 'Book %s: %s' % (n, b['title'])
    desc = 'Every free workpaper, tool and guide in %s (Book %s), chapter by chapter, kept up to date, plus tools added since it was printed.' % (b['title'], n)
    missing = []
    secs, jump = [], ['<a href="#new">New since this book was printed</a>']
    new = [x for x in (extra_card(it, C, 'new', problems) for it in reversed(extras.get(str(n), []))) if x]   # newest first
    if new:
        new_html = ('<p class="gc-lede no-bubble">Tools and guides added to the website since this book was printed that go with what it covers.</p>'
                    '<ul class="go-list no-bubble no-cheer">%s</ul>') % '\n'.join(new)
    else:
        new_html = '<p class="gb-empty no-bubble">Nothing new yet. Tools added to the website after this book was printed will appear here first.</p>'
    secs.append('<section class="gc-sec gb-sec" id="new" aria-labelledby="new-h"><h2 id="new-h">New since this book was printed</h2>%s</section>' % new_html)
    dests, all_codes = set(), []
    for ch in b['chapters']:
        all_codes += ch['codes']
        lis = chapter_cards(ch['codes'], C, ch['slug'], missing)
        if not lis:
            continue
        dests.update(open_href(x) for x in lis)
        sid = 'ch-' + ch['slug']
        head = '%s: %s' % (ch['label'], ch['title'])
        jump.append('<a href="#%s">%s</a>' % (sid, e(ch['label'])))
        secs.append('<section class="gc-sec gb-sec" id="%s" aria-labelledby="%s-h"><h2 id="%s-h">%s</h2><ul class="go-list no-bubble no-cheer">%s</ul></section>' % (
            sid, sid, sid, e(head), '\n'.join(lis)))
    secs.append('<section class="gc-sec gb-sec" id="more" aria-labelledby="more-h"><h2 id="more-h">More from the books</h2>'
                '<ul class="go-list no-bubble no-cheer">%s</ul></section>' % '\n'.join(more_cards(all_codes, heads, 'more')))
    jump.append('<a href="#more">More from the books</a>')
    body = ('%s\n<main class="read is-wide gop gc gb" id="main">\n<p class="go-k no-bubble">From the books</p>\n<h1 class="go-h1">%s</h1>\n'
            '<p class="go-lede no-bubble">Everything <em>%s</em> mentions, chapter by chapter: %d workpapers, tools and guides. '
            'It’s all free, there’s nothing to sign up for, and what you type stays on your device.</p>\n'
            '<p class="gc-note no-bubble"><strong>This page is kept up to date.</strong> If something on the website moves or gets a new name, '
            'the link here still opens it, and tools added since this book was printed are listed first.</p>\n'
            '<nav class="gc-jump no-print no-bubble" aria-label="On this page">%s</nav>\n%s\n%s\n</main>\n</body>\n</html>\n') % (
        body_tag(ask), e(title), e(b['title']), len(dests), ''.join(jump), '\n'.join(secs), book_nav(books, n))
    open(os.path.join(GO, 'book%s.html' % n), 'w', encoding='utf-8').write(head_for(ask, path, title, desc) + body)
    return len(dests), missing


def build_index(books, ask, heads):
    title = 'The Books and Their Tools'
    desc = 'One page for each %s book, with every free workpaper, tool and guide it mentions, kept up to date.' % SERIES
    lis = []
    for n, b in sorted(books.items()):
        img = 'book/print/cover-%s-front-small.jpg' % b.get('id', '')
        pic = '<img src="/%s" alt="" width="48" loading="lazy">' % img if os.path.exists(os.path.join(ROOT, img)) else ''
        lis.append(simple_card('book%s' % n, 'Book %s: %s' % (n, b['title']), 'Every workpaper, tool and guide in this book, chapter by chapter',
                               'Book', '/go/book%s.html' % n, pic))
    body = ('%s\n<main class="read is-wide gop gc gb" id="main">\n<p class="go-k no-bubble">From the books</p>\n<h1 class="go-h1">%s</h1>\n'
            '<p class="go-lede no-bubble">Each book has its own page, with everything it mentions, chapter by chapter, and the tools added since it was printed. '
            'The combined book, with all four books in one volume, uses the same four pages, one for each of its parts.</p>\n'
            '<ul class="go-list no-bubble no-cheer">%s</ul>\n<p class="gc-note no-bubble">Looking for one tool? '
            '<a href="/go/codes.html">Every tool, with a QR code</a> lists them all.</p>\n'
            '<nav class="go-nav no-bubble" aria-label="The lists from the books"><p>The lists from the books</p>%s</nav>\n</main>\n</body>\n</html>\n') % (
        body_tag(ask), e(title), '\n'.join(lis),
        ''.join('<a href="/go/%s.html">%s</a>' % (c, e(t)) for c, t in ((c, heads['/go/' + c][0]) for c in ('self', 'talk', 'share', 'calm', 'ask', 'worksheets', 'read') if '/go/' + c in heads)))
    open(os.path.join(GO, 'books.html'), 'w', encoding='utf-8').write(head_for(ask, '/go/books.html', title, desc) + body)


def main():
    data = load(os.path.join(ROOT, 'tools', 'go', 'book-pages.json'), {}) or {}
    books = data.get('books', {})
    extras = (load(os.path.join(ROOT, 'tools', 'go', 'enhancements.json'), {}) or {}).get('books', {})
    ask = open(os.path.join(GO, 'ask.html'), encoding='utf-8').read()
    C, heads = cards()
    bad = []
    for n, b in sorted(books.items()):
        problems = []
        total, missing = build_book(n, b, books, C, heads, extras, ask, problems)
        print('go/book%s.html: %d workpapers, tools and guides' % (n, total))
        for m in missing + problems:
            print('  PROBLEM:', m)
        bad += missing + problems
    build_index(books, ask, heads)
    print('go/books.html: %d books' % len(books))
    return bad


if __name__ == '__main__':
    raise SystemExit(1 if main() else 0)
