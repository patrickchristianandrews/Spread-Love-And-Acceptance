#!/usr/bin/env python3
"""preview_pages.py: the short chapters online become previews, so the whole book is never free on the site
(listing26, the owner's choice).

    python3 tools/book/preview_pages.py        (safe to run again; build_book.py runs it after writing the pages)

The short chapter pages (book/<chapter>.html) hold the chapters as the paperbacks print them. Chapter 1 of each book
stays in full, the same as the free sample PDF. Every other chapter keeps how it opens (the line on what it's about,
"At a glance" and the opening scene) and how it ends ("What to remember" and "This connects to"); the body in between
is replaced by a short note that says where the full chapter is, with links to the expanded version online (different,
longer writing on the same subject) and to the free Chapter 1. The four "whole book on one page" pages send readers to
their expanded versions. The expanded chapters, the topic pages, the tools and the workpapers are untouched.
"""
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
BOOK = os.path.join(ROOT, 'book')
MARK = '<!-- preview:listing26 -->'
WHOLE = {'whole': 'whole-in-depth', 'for-yourself': 'for-yourself-in-depth', 'together': 'together-in-depth', 'understanding': 'understanding-in-depth'}


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def note(book, slug):
    return ('%s<section class="book-preview no-bubble no-cheer no-dive" aria-labelledby="book-preview-h">'
            '<p class="book-preview-k">Preview</p><h2 id="book-preview-h">The rest of this chapter is in the book</h2>'
            '<p>This page shows how the chapter begins and what to remember from it. The whole chapter, with its everyday scenes, '
            'the words you could use and the one small thing to try this week, is in <em>Book %d: %s</em>.</p>'
            '<p class="book-preview-a"><a class="tol-btn" href="/book/%s-in-depth.html">Read the expanded version online</a> '
            '<a class="tol-btn is-quiet" href="/book/download.html#book-%d">Read Chapter 1 of Book %d free</a></p></section>') % (
        MARK, book['n'], esc(book['title']), slug, book['n'], book['n'])


CSS = ('<style id="book-preview-css">.book-preview{margin:1.6rem 0;padding:1.1rem 1.2rem;border:1.5px solid var(--line,#d9d0c0);border-radius:16px;'
       'background:var(--card,rgba(0,0,0,.03))}.book-preview-k{margin:0 0 .2rem;font:600 .75rem/1.2 "IBM Plex Mono",ui-monospace,monospace;'
       'letter-spacing:.12em;text-transform:uppercase;color:var(--ink-soft,#6b6257)}.book-preview h2{margin:0 0 .5rem}'
       '.book-preview-a{display:flex;flex-wrap:wrap;gap:.5rem;margin:.8rem 0 0}</style>')


def preview(path, book, slug):
    s = open(path, encoding='utf-8').read()
    if MARK in s:
        return False
    i = s.index('<main')
    lede = s.index('<p class="simple-lede"', i)
    start = s.index('<h2', lede)
    end = s.index('<aside class="book-end', start)
    s = s[:start] + note(book, slug) + '\n' + s[end:]
    s = s.replace('</head>', CSS + '\n</head>', 1)
    open(path, 'w', encoding='utf-8').write(s)
    return True


def whole_page(name, target):
    """the whole-book-on-one-page pages: a short page that sends readers to the expanded version"""
    url = '/book/%s.html' % target
    return ('<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Moved to the expanded version</title>\n'
            '<meta name="robots" content="noindex">\n<link rel="canonical" href="https://spreadloveandacceptance.com%s">\n'
            '<meta http-equiv="refresh" content="0; url=%s">\n</head>\n<body>\n<p>This page has moved to the expanded version: '
            '<a href="%s">%s</a>.</p>\n%s\n</body>\n</html>\n') % (url, url, url, url, MARK)


def main():
    cfg = json.load(open(os.path.join(HERE, 'series.json'), encoding='utf-8'))
    n = 0
    for b in cfg['books']:
        for slug in b['chapters'][1:]:   # Chapter 1 of each book stays in full
            p = os.path.join(BOOK, slug + '.html')
            if os.path.exists(p) and preview(p, b, slug):
                n += 1
    for name, target in WHOLE.items():
        p = os.path.join(BOOK, name + '.html')
        if os.path.exists(p) and MARK not in open(p, encoding='utf-8').read():
            open(p, 'w', encoding='utf-8').write(whole_page(name, target))
            n += 1
    print('preview pages:', n, 'changed')


if __name__ == '__main__':
    main()
