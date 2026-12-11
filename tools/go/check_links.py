#!/usr/bin/env python3
"""check_links.py: every QR code in every book still opens the right place (listing26, the owner's ask).

    python3 tools/go/check_links.py        exits 1 and lists what is broken; prints OK otherwise

How the codes stay alive: a printed code never points at a tool's own page. It opens a permanent card on one of the
/go/ pages (go/self.html, go/talk.html, ...; built by tools/go/build_go.py), and the card's Open button points at the
tool. When a tool moves or is renamed, only the card changes, never the printed book. This check makes sure of it:
  1. every card on every /go/ page opens a page that exists (and the #part of it, if it names one);
  2. every entry in tools/go/map.json (what the book builders use) points at a /go/ page and card that exist;
  3. every code printed in a book (book/print/src, book/kids/src) opens a /go/ card that exists,
     or another page of the site that exists.
It runs on every change to the site (.github/workflows/qr-links.yml) and once a week, so a broken code is caught the
day it happens, and GitHub emails the owner when it fails.
"""
import glob
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DOM = 'https://spreadloveandacceptance.com'


def page_file(path):
    path = path.split('?')[0]
    f = os.path.join(ROOT, path.lstrip('/'))
    if path.endswith('/') or path == '':
        return os.path.join(f, 'index.html')
    if os.path.isdir(f):
        return os.path.join(f, 'index.html')
    if not os.path.splitext(f)[1]:
        return f + '.html'
    return f


_IDS = {}


def ids(f):
    if f not in _IDS:
        try:
            _IDS[f] = set(re.findall(r'\bid="([^"]+)"', open(f, encoding='utf-8', errors='replace').read()))
        except OSError:
            _IDS[f] = None
    return _IDS[f]


def exists(url, need_anchor=True):
    """'' if the site path (and its #anchor) exists, else why not"""
    u = html.unescape(url).replace(DOM, '')
    if u.startswith(('http://', 'https://', 'mailto:', 'tel:')):
        return ''   # another site: not ours to check here
    path, _, frag = u.partition('#')
    f = page_file(path or '/')
    have = ids(f)
    if have is None:
        return 'missing page %s' % (path or '/')
    if frag and need_anchor and frag not in have:
        # a page may build that part with its own script; accept it if the anchor is named in its scripts
        src = open(f, encoding='utf-8', errors='replace').read()
        if frag not in src:
            return 'missing #%s on %s' % (frag, path)
    return ''


def main():
    bad = []
    # 1. every card's Open button
    cards = {}
    for f in sorted(glob.glob(os.path.join(ROOT, 'go', '*.html'))):
        page = '/go/' + os.path.basename(f)[:-5]
        s = open(f, encoding='utf-8').read()
        # owner, Dec 2026: the code at the end of each chapter opens that chapter's section of the book's page (go/book1#ch-...)
        cards.setdefault(page, set()).update(re.findall(r'<section class="gc-sec gb-sec" id="([^"]+)"', s))
        for m in re.finditer(r'<li class="go-card" id="([^"]+)">(.*?)</li>', s, re.S):
            cards.setdefault(page, set()).add(m.group(1))
            a = re.search(r'<a class="go-open" href="([^"]+)"', m.group(2))
            if not a:
                bad.append('%s#%s: the card has no Open link' % (page, m.group(1)))
                continue
            why = exists(a.group(1))
            if why:
                bad.append('%s#%s opens %s: %s' % (page, m.group(1), a.group(1), why))
    # 2. the map the books are built from
    mp = json.load(open(os.path.join(ROOT, 'tools', 'go', 'map.json'), encoding='utf-8'))['map']
    for old, go in sorted(mp.items()):
        p, _, card = go.partition('#')
        if p not in cards:
            bad.append('map: %s -> %s: no such /go/ page' % (old, go))
        elif card and card not in cards[p]:
            bad.append('map: %s -> %s: no such card' % (old, go))
    # 3. every code printed in a book
    srcs = glob.glob(os.path.join(ROOT, 'book', 'print', 'src', '*.html')) + glob.glob(os.path.join(ROOT, 'book', 'kids', 'src', '*.html'))
    # the codes in Books 1 to 4: their source pages are built for the Amazon files and not published (listing26), so
    # when they are here the list of their codes is saved (tools/go/printed-codes.json), and checked from that list
    rec = os.path.join(ROOT, 'tools', 'go', 'printed-codes.json')
    codes = {}
    for f in sorted(srcs):
        codes[os.path.basename(f)] = sorted(set(re.findall(r'data-qr="([^"]+)"', open(f, encoding='utf-8').read())))
    held = [k for k in codes if re.match(r'book-[1-4]-', k)]
    if held:
        json.dump({'about': 'Every code printed in Books 1 to 4 (their source pages are not published). Written by check_links.py.',
                   'codes': {k: codes[k] for k in held}}, open(rec, 'w', encoding='utf-8'), indent=1)
    elif os.path.exists(rec):
        codes.update(json.load(open(rec, encoding='utf-8'))['codes'])
    n = 0
    for name, us in sorted(codes.items()):
        for u in us:
            f = name
            n += 1
            u = html.unescape(u).replace(DOM, '')
            p, _, card = u.partition('#')
            if p.startswith('/go/'):
                p = p.replace('.html', '')
                if p not in cards or (card and card not in cards[p]):
                    bad.append('%s: code %s: no such /go/ card' % (f, u))
            else:
                why = exists(u)
                if why:
                    bad.append('%s: code %s: %s' % (f, u, why))
    if bad:
        print('Broken links behind printed codes (%d):' % len(bad))
        print('\n'.join('  ' + b for b in bad))
        sys.exit(1)
    print('OK: %d cards on %d /go/ pages, %d map entries, %d printed codes all open a page that exists' % (
        sum(len(v) for v in cards.values()), len(cards), len(mp), n))


if __name__ == '__main__':
    main()
