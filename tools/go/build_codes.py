#!/usr/bin/env python3
"""build_codes.py: "Every tool, with a code": one page with a QR code for every tool and page the books point to
(listing26, the owner's ask).

    python3 tools/go/build_codes.py        writes go/codes.html (safe to run again)

Every code here is a permanent one: it opens the item's card on its /go/ page, and the card opens the tool, so the
code keeps working when a tool moves (tools/go/check_links.py watches that). The list is read from the /go/ pages
themselves, so it always matches them: run this after tools/go/merge_cards.py. The codes are drawn in the browser
by the site's own generator (assets/js/share-kit.js), so the page stays small, and it prints three to a row.
"""
import glob
import html
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DOM = 'https://spreadloveandacceptance.com'
ORDER = ['self', 'talk', 'share', 'calm', 'ask', 'worksheets', 'read']
OUT = os.path.join(ROOT, 'go', 'codes.html')
TITLE = 'Every Tool, with a QR Code'
DESC = 'Every free tool, worksheet and guide from the Spread Love & Acceptance books, each with its own QR code and a line on what it does. Scan to open, or print the page.'
e = html.escape


def text(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


def section(cat):
    f = os.path.join(ROOT, 'go', cat + '.html')
    s = open(f, encoding='utf-8').read()
    h1 = text(re.search(r'<h1 class="go-h1">(.*?)</h1>', s, re.S).group(1))
    lede = text(re.search(r'<p class="go-lede[^"]*">(.*?)</p>', s, re.S).group(1))
    items = []
    for m in re.finditer(r'<li class="go-card" id="([^"]+)">(.*?)</li>', s, re.S):
        cid, body = m.group(1), m.group(2)
        name = text(re.search(r'<span class="go-name">(.*?)</span>', body, re.S).group(1))
        line = re.search(r'<span class="go-line">(.*?)</span>', body, re.S)
        kind = re.search(r'<span class="go-kind">(.*?)</span>', body, re.S)
        items.append((cid, name, text(line.group(1)) if line else '', text(kind.group(1)) if kind else ''))
    return h1, lede, items


def head_from(ask):
    """the site's head, as on the /go/ pages (analytics, SEO and the app launch screen), made about this page"""
    h = ask[:ask.index('<body')]
    h = h.replace('/go/ask.html', '/go/codes.html')
    h = re.sub(r'<title>.*?</title>', '<title>%s · From the Books · Spread Love &amp; Acceptance</title>' % e(TITLE), h, count=1, flags=re.S)
    h = re.sub(r'(<meta name="description" content=")[^"]*', r'\g<1>' + e(DESC).replace('\\', ''), h, count=1)
    h = re.sub(r'(<meta (?:property|name)="(?:og|twitter):title" content=")[^"]*', r'\g<1>' + e(TITLE), h)
    h = re.sub(r'(<meta (?:property|name)="(?:og|twitter):description" content=")[^"]*', r'\g<1>' + e(DESC).replace('\\', ''), h)
    h = re.sub(r'<script type="application/ld\+json">.*?</script>\n?', '', h, flags=re.S)
    h = h.replace('</head>', '<link rel="stylesheet" href="/assets/css/go-codes.css">\n<script src="/assets/js/share-kit.js" defer></script>\n<script src="/assets/js/go-codes.js" defer></script>\n</head>')
    return h


def main():
    ask = open(os.path.join(ROOT, 'go', 'ask.html'), encoding='utf-8').read()
    secs, total = [], 0
    for cat in ORDER:
        h1, lede, items = section(cat)
        total += len(items)
        cards = ''.join(
            '<li class="gc-item" id="%s--%s"><span class="gc-qr" data-qr="%s" role="img" aria-label="QR code for %s"></span>'
            '<span class="gc-tx"><a class="gc-name" href="/go/%s.html#%s">%s</a>%s<span class="gc-addr">go/%s#%s</span></span></li>' % (
                cat, cid, e(DOM + '/go/%s#%s' % (cat, cid)), e(name), cat, cid, e(name),
                ('<span class="gc-line">%s</span>' % e(line)) if line else '', cat, cid)
            for cid, name, line, kind in items)
        secs.append('<section class="gc-sec" id="%s" aria-labelledby="gc-%s-h"><h2 id="gc-%s-h">%s</h2><p class="gc-lede">%s</p><ul class="gc-list">%s</ul></section>' % (
            cat, cat, cat, e(h1), e(lede), cards))
    jump = ''.join('<a href="#%s">%s</a>' % (cat, e(section(cat)[0])) for cat in ORDER)
    body = ('<body>\n<main class="read is-wide gop gc" id="main">\n<p class="go-k no-bubble">From the books</p>\n<h1 class="go-h1">%s</h1>\n'
            '<p class="go-lede no-bubble">Every tool, worksheet and guide the books point to, %d in all, each with its own code and a line on what it does. '
            'Scan a code with your phone&rsquo;s camera to open it. Everything is free, needs no sign-up, and what you type stays on your device.</p>\n'
            '<p class="gc-note no-bubble"><strong>These codes keep working.</strong> Each one opens a permanent page that points to the tool, so if a tool moves or gets a new name, '
            'the code still takes you to the right place.</p>\n'
            '<p class="gc-actions no-print no-bubble"><button type="button" class="tol-btn" onclick="window.print()">Print this page</button></p>\n'
            '<nav class="gc-jump no-print no-bubble" aria-label="On this page">%s</nav>\n%s\n'
            '<nav class="go-nav no-bubble" aria-label="Other lists from the books"><p>The lists, one at a time</p>%s</nav>\n</main>\n</body>\n</html>\n') % (
        e(TITLE), total, jump, '\n'.join(secs), ''.join('<a href="/go/%s.html">%s</a>' % (cat, e(section(cat)[0])) for cat in ORDER))
    open(OUT, 'w', encoding='utf-8').write(head_from(ask) + body)
    print('go/codes.html:', total, 'codes')


if __name__ == '__main__':
    main()
