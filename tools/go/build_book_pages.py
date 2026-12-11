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
    try:
        return json.load(open(p, encoding='utf-8'))
    except (OSError, ValueError):
        return d


def cards():
    """{'/go/self#brainmap': '<li class="go-card" ...>...</li>'} from every /go/ category page"""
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


def simple_card(cid, name, line, kind, href):
    return ('<li class="go-card" id="%s"><span class="go-pic" aria-hidden="true"><span class="go-mono">%s</span></span><span class="go-tx">'
            '<span class="go-name">%s</span>%s<span class="go-kind">%s</span></span><a class="go-open" href="%s">Open<span class="sr-only"> %s</span></a></li>') % (
        e(cid), e(name[:1].upper()), e(name), ('<span class="go-line">%s</span>' % e(line)) if line else '', e(kind), e(href), e(name))


def card_for(code, C, heads, prefix):
    """the card a printed code opens, with its id made unique on this page"""
    if code in ('/', '/index.html'):
        li = simple_card('home', 'The home page', 'Where to start on the website', 'Page', '/')
    elif code in C:
        li = C[code]
    elif code.split('#')[0] in heads:
        g = code.split('#')[0]
        li = simple_card(g.rsplit('/', 1)[-1], heads[g][0], heads[g][1], 'List', g + '.html')
    else:
        return None
    return re.sub(r'<li class="go-card" id="([^"]+)">', lambda m: '<li class="go-card" id="%s--%s">' % (prefix, m.group(1)), li, count=1)


def extra_card(it, C, heads, prefix):
    """an Enhancements entry: {"go": "/go/self#brainmap"} or {"name", "href", "line", "kind"}; "added" is shown when given"""
    li = card_for(it['go'], C, heads, prefix) if it.get('go') else None
    if not li and it.get('name') and it.get('href'):
        li = simple_card(prefix + '--' + re.sub(r'[^a-z0-9]+', '-', it['name'].lower()).strip('-'), it['name'], it.get('line', ''),
                         it.get('kind', 'Tool'), it['href'])
    if li and it.get('added'):
        li = li.replace('<span class="go-kind">', '<span class="go-kind">Added %s · ' % e(it['added']), 1)
    return li


def head_for(ask, path, title, desc):
    """the site's head, as on the /go/ pages (analytics, SEO and the app launch screen), made about this page"""
    h = ask[:ask.index('<body')]
    h = h.replace('/go/ask.html', path)
    h = re.sub(r'<title>.*?</title>', '<title>%s · From the Books · Spread Love &amp; Acceptance</title>' % e(title), h, count=1, flags=re.S)
    h = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m.group(1) + e(desc), h, count=1)
    h = re.sub(r'(<meta (?:property|name)="(?:og|twitter):title" content=")[^"]*', lambda m: m.group(1) + e(title), h)
    h = re.sub(r'(<meta (?:property|name)="(?:og|twitter):description" content=")[^"]*', lambda m: m.group(1) + e(desc), h)
    h = re.sub(r'<script type="application/ld\+json">.*?</script>\n?', '', h, flags=re.S)
    return h.replace('</head>', '<link rel="stylesheet" href="/assets/css/go-codes.css">\n</head>', 1)


def body_tag(ask):
    return re.search(r'<body[^>]*>', ask).group(0)


def book_nav(books, here):
    links = ''.join('<a href="/go/book%s.html"%s>Book %s: %s</a>' % (n, ' aria-current="page"' if n == here else '', n, e(b['title']))
                    for n, b in sorted(books.items()))
    return ('<nav class="go-nav no-bubble" aria-label="Pages for the other books"><p>Every book has a page like this</p>%s'
            '<a href="/go/books.html">All four books, and the combined book</a></nav>') % links


def build_book(n, b, books, C, heads, extras, ask):
    path = '/go/book%s.html' % n
    title = 'Book %s: %s' % (n, b['title'])
    desc = ('Everything %s, Book %s of the %s series, points to, chapter by chapter: every free workpaper, tool and page, '
            'kept up to date, plus tools added since the book was printed.') % (b['title'], n, SERIES)
    missing = []
    secs, jump = [], ['<a href="#new">New since this book was printed</a>']
    new = [x for x in (extra_card(it, C, heads, 'new') for it in extras.get(str(n), [])) if x]
    if new:
        new_html = '<ul class="go-list no-bubble no-cheer">%s</ul>' % '\n'.join(new)
    else:
        new_html = '<p class="go-empty no-bubble">Nothing new yet. When a new tool is added that fits this book, it shows up here first.</p>'
    secs.append('<section class="gc-sec gb-sec" id="new" aria-labelledby="new-h"><h2 id="new-h">Enhancements: new since this book was printed</h2>'
                '<p class="gc-lede no-bubble">Tools and pages added to the website after the book went to print, that go with what it covers.</p>%s</section>' % new_html)
    total = 0
    for ch in b['chapters']:
        lis = []
        for code in ch['codes']:
            li = card_for(code, C, heads, ch['slug'])
            if li:
                lis.append(li)
            else:
                missing.append(code)
        if not lis:
            continue
        total += len(lis)
        sid = 'ch-' + ch['slug']
        head = '%s: %s' % (ch['label'], ch['title'])
        jump.append('<a href="#%s">%s</a>' % (sid, e(ch['label'])))
        secs.append('<section class="gc-sec gb-sec" id="%s" aria-labelledby="%s-h"><h2 id="%s-h">%s</h2><ul class="go-list no-bubble no-cheer">%s</ul></section>' % (
            sid, sid, sid, e(head), '\n'.join(lis)))
    secs.append('<section class="gc-sec gb-sec" id="research" aria-labelledby="research-h"><h2 id="research-h">The research</h2>'
                '<ul class="go-list no-bubble no-cheer">%s</ul></section>' % simple_card(
                    'research', 'All the research', 'Every study the books mention, what it found, how strong it is, and links', 'Page', '/research.html'))
    jump.append('<a href="#research">The research</a>')
    body = ('%s\n<main class="read is-wide gop gc gb" id="main">\n<p class="go-k no-bubble">From the books</p>\n<h1 class="go-h1">%s</h1>\n'
            '<p class="go-lede no-bubble">Everything <em>%s</em> points to, chapter by chapter: every workpaper, tool and page, %d in all. '
            'Everything is free, needs no sign-up, and what you type stays on your device.</p>\n'
            '<p class="gc-note no-bubble"><strong>This page is kept up to date.</strong> If a tool moves or gets a new name, the link here '
            'still opens it, and new tools that go with this book are added at the top.</p>\n'
            '<nav class="gc-jump no-print no-bubble" aria-label="On this page">%s</nav>\n%s\n%s\n</main>\n</body>\n</html>\n') % (
        body_tag(ask), e(title), e(b['title']), total, ''.join(jump), '\n'.join(secs), book_nav(books, n))
    open(os.path.join(GO, 'book%s.html' % n), 'w', encoding='utf-8').write(head_for(ask, path, title, desc) + body)
    return total, missing


def build_index(books, ask):
    title = 'The Books and Their Tools'
    desc = 'One page for each %s book, with every free workpaper, tool and page it points to, kept up to date.' % SERIES
    lis = ''.join(simple_card('book%s' % n, 'Book %s: %s' % (n, b['title']), 'Every workpaper, tool and page in this book, chapter by chapter',
                              'Book', '/go/book%s.html' % n) for n, b in sorted(books.items()))
    body = ('%s\n<main class="read is-wide gop gc gb" id="main">\n<p class="go-k no-bubble">From the books</p>\n<h1 class="go-h1">%s</h1>\n'
            '<p class="go-lede no-bubble">Each book has its own page, with everything it points to, chapter by chapter, and the tools added since it was printed. '
            'The combined book, with all four books in one volume, uses the same four pages, one for each of its parts.</p>\n'
            '<ul class="go-list no-bubble no-cheer">%s</ul>\n<p class="gc-note no-bubble">Looking for one tool? '
            '<a href="/go/codes.html">Every tool, with a QR code</a> lists them all.</p>\n</main>\n</body>\n</html>\n') % (body_tag(ask), e(title), lis)
    open(os.path.join(GO, 'books.html'), 'w', encoding='utf-8').write(head_for(ask, '/go/books.html', title, desc) + body)


def main():
    data = load(os.path.join(ROOT, 'tools', 'go', 'book-pages.json'), {}) or {}
    books = data.get('books', {})
    extras = (load(os.path.join(ROOT, 'tools', 'go', 'enhancements.json'), {}) or {}).get('books', {})
    ask = open(os.path.join(GO, 'ask.html'), encoding='utf-8').read()
    C, heads = cards()
    bad = []
    for n, b in sorted(books.items()):
        total, missing = build_book(n, b, books, C, heads, extras, ask)
        print('go/book%s.html: %d cards%s' % (n, total, (', NOT FOUND: ' + ', '.join(missing)) if missing else ''))
        bad += missing
    build_index(books, ask)
    print('go/books.html: %d books' % len(books))
    return bad


if __name__ == '__main__':
    raise SystemExit(1 if main() else 0)
