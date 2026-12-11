#!/usr/bin/env python3
"""series_text.py: how the print series talks about itself (printfix13).

Each print book is a slice of the online book, so the chapter pages name other chapters the online way ("Part Two,
Chapter IV", "Chapter 13", "the Preface"). In print, that is wrong: the reader holds Book 2, not the online book.
tools/book/build_series.py runs every chapter through this module, which

  * renames every link to another chapter in series terms: "Chapter 3 (page 41)" for one in the same book,
    "Book 2, Chapter 1 (page 7)" for one in another book of the series. The page numbers in this book are filled by
    build_pdfs.js; the ones in other books come from the last print run (book/print/series.json), so a full rebuild
    runs build_series.py and build_pdfs.js twice when page counts move;
  * drops the online back/next rows ("← Chapter 10 · Chapter 12 →");
  * applies the print-only wording in tools/book/series-text.json ("swaps": exact find/replace pairs per chapter;
    each one must match exactly once, or the build stops);
  * checks the printed text (check_printed) for any reference that can't be right in a book of the series: the online
    Part names, Roman chapter numbers, "the Preface", "earlier in the book", a "Chapter M" this book doesn't have,
    a "Book N, Chapter M" the series doesn't have. build_series.py stops when it finds one, and
    tools/book/check_series_refs.py runs the same checks on the printed PDFs.
"""
import html
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
def _text():
    try:
        return json.load(open(os.path.join(HERE, 'series-text.json'), encoding='utf-8'))
    except (OSError, ValueError):
        return {}


TEXT = _text()


def printed_pagemaps():
    """{book id: {key: page}} from the last print run (book/print/series.json)."""
    try:
        made = json.load(open(os.path.join(ROOT, 'book', 'print', 'series.json'), encoding='utf-8'))
    except (OSError, ValueError):
        return {}
    return dict((k, v.get('pagemap', {})) for k, v in (made.get('books') or {}).items())


PAGEMAPS = printed_pagemaps()
MISSING_PAGES = []


# the combined print volume (tools/book/build_omnibus.py): every book is in the same print, so a page in another book is a slot
OMNIBUS = False
XREF_ADD = lambda key: None


class Namer(object):
    """Names chapters for one book of the series."""

    def __init__(self, book, books, pg):
        self.book, self.books, self.pg = book, books, pg
        self.where = {}
        for b in books:
            for s in b['chapters']:
                self.where[s] = b
        self.here = set(book['chapters'])

    @staticmethod
    def num(slug, book):
        if slug == 'afterword':
            return 0
        return [s for s in book['chapters'] if s != 'afterword'].index(slug) + 1

    def label(self, slug, short=False):
        """'Chapter 3' (this book) or 'Book 2, Chapter 3' (another book); the afterword is 'the Afterword'."""
        b = self.where.get(slug)
        if not b:
            return None
        n = self.num(slug, b)
        lab = ('Chapter %d' % n) if n else 'the Afterword'
        if b is self.book:
            return lab
        return 'Book %d, %s' % (b['n'], lab)

    def other_page(self, slug):
        b = self.where.get(slug)
        if not b or b is self.book:
            return ''
        if OMNIBUS:   # the four books in one volume: the other book is in the same print, so its page is a slot too
            return self.pg(slug)
        p = PAGEMAPS.get(b['id'], {}).get(slug)
        if not p:
            MISSING_PAGES.append('%s in %s' % (slug, b['id']))
            return ''
        return str(p)

    def page_html(self, slug, key=None):
        """the page: a slot in this book (filled by build_pdfs.js), a number in another"""
        if slug in self.here:
            return self.pg(key or slug)
        return self.other_page(slug)

    def ref(self, slug, sec=None):
        """for front_back.Ctx(series_ref=...): (label, page or ''). With sec (a section or example id), the page of
        that place in the other book, when the last print run measured it (review, Dec 2026)."""
        lab = self.label(slug)
        lab = lab[0].upper() + lab[1:] if lab else slug
        b = self.where.get(slug)
        if sec and b and b is not self.book and OMNIBUS:
            XREF_ADD('%s--%s' % (slug, sec))
            return lab, self.pg('a-%s--%s' % (slug, sec))
        if sec and b and b is not self.book:
            p = PAGEMAPS.get(b['id'], {}).get('a-%s--%s' % (slug, sec))
            if p:
                return lab, str(p)
        return lab, self.other_page(slug)


# a reference to a chapter, the online way, inside a link's text
_PART = r'Part (?:One|Two|Three)(?:’s|\'s)?'
_CH = r'(?:Chapter\s+(?:[IVX]+|\d+)\b|(?:the\s+)?[Pp]reface(?:\s+to\s+Part\s+Two)?|(?:the\s+)?[Aa]fterword)'
REF_RE = re.compile(r'(?:\b%s(?:\s*[,·:]\s*|\s+)(?:%s|Then|Now|Next)\b|\b%s|\b%s)' % (_PART, _CH, _CH, _PART))
REF_ONLY_START = re.compile(r'^(?:Then|Now|Next)$')
LINK_RE = re.compile(r'<a\b([^>]*)>(.*?)</a>', re.S)
BOOK_HREF = re.compile(r'^(?:https://spreadloveandacceptance\.com)?/book/([a-z0-9-]+?)(-in-depth)?\.html(?:#([^"]*))?$')


def series_links(body, slug, namer, xref_add):
    """Every link to another chapter, named the series way, with its page."""
    def sub(m):
        attrs, text = m.group(1), m.group(2)
        hm = re.search(r'\bhref="([^"]+)"', attrs)
        if not hm or 'class="dig' in attrs:
            return m.group(0)
        h = html.unescape(hm.group(1))
        tgt, deep, frag = None, False, ''
        if h.startswith('#'):
            t = h[1:]
            ch = t.split('--')[0]
            if ch not in namer.where or ch == slug:
                return m.group(0)
            tgt, frag = ch, (t if '--' in t else '')
        else:
            bm = BOOK_HREF.match(h)
            if not bm or bm.group(1) not in namer.where:
                return m.group(0)
            tgt, deep, frag = bm.group(1), bool(bm.group(2)), bm.group(3) or ''
        if tgt == slug and (deep or not frag):
            return m.group(0)
        plain = re.sub(r'<[^>]+>', '', text).strip()
        rm = REF_RE.search(text)
        if not rm and REF_ONLY_START.match(plain):
            rm = re.search(re.escape(plain), text)
        lab = namer.label(tgt)
        if deep and not rm:
            # a topic in the full online chapter ("masking"): build_book.print_links adds its short address
            return m.group(0)
        # the page: this book's slot (the place itself when the link names a section), or the other book's number
        key = tgt
        if tgt in namer.here and frag and not deep and '--' in frag:
            xref_add(frag)
            key = 'a-' + frag
        page = namer.page_html(tgt, key)
        in_here = tgt in namer.here
        # a section of a chapter in another book: that section's own page, when the last print run measured it
        if not in_here and frag and not deep and OMNIBUS:
            # the combined book: the other book is in the same print, so the section's page is a slot too
            sec_key = frag if frag.startswith(tgt + '--') else '%s--%s' % (tgt, frag)
            xref_add(sec_key)
            page = namer.pg('a-' + sec_key)
        elif not in_here and frag and not deep:
            sec_key = frag if frag.startswith(tgt + '--') else '%s--%s' % (tgt, frag)
            ob = namer.where.get(tgt)
            sp = PAGEMAPS.get(ob['id'], {}).get('a-' + sec_key) if ob else None
            if sp:
                page = str(sp)
        new_attrs = attrs
        if deep or not in_here:
            # in print this goes to the chapter in this book or in another book of the series
            new_attrs = re.sub(r'\bhref="[^"]*"', 'href="#%s"' % tgt if in_here else 'href="https://spreadloveandacceptance.com/book/%s.html"' % tgt, attrs)
        new_attrs += ' data-u="series"'
        # proof16: inside brackets already, the note is ", page 9", not a second pair: "(Chapter 1, page 9)", with a
        # closing comma when the sentence in the brackets goes on: "(Chapter 1, page 9, has more)"
        inner = in_open_paren(m.string, m.end())
        tail = ',' if inner and words_follow(m.string, m.end()) else ''
        if rm:
            start, end = rm.start(), rm.end()
            new_text = text[:start] + (lab if start else lab[0].upper() + lab[1:]) + text[end:]
            note = ('<span class="pe-only pe-xref">%s</span>' % ((', page %s' + tail if inner else ' (page %s)') % page)) if (in_here or page) else ''
            return '<a%s>%s</a>%s' % (new_attrs, new_text, note)
        # a link that names the chapter by its title: add where it is (an ebook keeps the name, without the page)
        if in_here:
            note = '<span class="pe-only pe-xref">%s</span>' % ((', %s, page %s' + tail if inner else ' (%s, page %s)') % ('<span class="pe-keep">%s</span>' % lab, page))
        else:
            note = (', %s%s' + tail if inner else ' (%s%s)') % ('<span class="pe-keep">%s</span>' % lab, ('<span class="pe-only">, page %s</span>' % page) if page else '')  # book20: keep "Book 2, Chapter 7" on one line
        return '<a%s>%s</a>%s' % (new_attrs, text, note)
    return LINK_RE.sub(sub, body)


_BLOCK_START = re.compile(r'<(?:p|li|div|td|th|dd|dt|h[1-6]|figcaption|blockquote|caption)\b[^>]*>')
_PE_ONLY = re.compile(r'<span class="pe-only[^"]*">(?:[^<]|<span[^>]*>[^<]*</span>)*</span>')


def in_open_paren(s, end):
    """proof16: True when position `end` of the HTML `s` sits inside a bracket opened earlier in the same paragraph
    (print-only notes left out), so a page note there is added as ", page N" instead of a nested "(page N)"."""
    pre = s[max(0, end - 1200):end]
    starts = [b.end() for b in _BLOCK_START.finditer(pre)]
    if starts:
        pre = pre[starts[-1]:]
    t = html.unescape(re.sub(r'<[^>]+>', '', _PE_ONLY.sub('', pre)))
    if t.rstrip()[-1:] in ('?', '!'):
        return False  # a link ending in "?" keeps its own brackets: "…?, …" would read badly
    return t.count('(') > t.count(')')


def words_follow(s, end):
    """proof16: True when the text right after position `end` goes on with a word (not a bracket or punctuation),
    so a ", page N" note inside brackets needs a closing comma."""
    rest = html.unescape(re.sub(r'<[^>]+>', '', _PE_ONLY.sub('', s[end:end + 400]))).lstrip()
    return bool(rest) and rest[0] not in ').,;:!?”’"\''


NAV_ROW = re.compile(r'<(p|li)\b[^>]*>((?:(?!</?(?:p|li)\b).)*?)</\1>', re.S)


def drop_nav_rows(body):
    """The online book's back/next rows mean nothing in print."""
    def sub(m):
        inner = m.group(2)
        txt = html.unescape(re.sub(r'<[^>]+>', '', inner)).strip()
        links = re.findall(r'<a\b[^>]*>(.*?)</a>', inner, re.S)
        if not links:
            return m.group(0)
        rest = re.sub(r'<a\b[^>]*>.*?</a>', '', inner, flags=re.S)
        rest = html.unescape(re.sub(r'<[^>]+>', '', rest)).strip(' ·|.\n\t')
        navish = any(re.search(r'(←|→|^\s*(?:Back|Next)(?: in [^:]+)?:)', html.unescape(re.sub(r'<[^>]+>', '', l))) for l in links)
        if navish and not rest:
            return ''
        return m.group(0)
    return NAV_ROW.sub(sub, body)


def apply_swaps(s, slug, pgfn, where_label):
    """The print-only wording for one chapter (series-text.json "swaps"). {page:KEY} is a page slot in this book;
    {ref:SLUG} the series name of a chapter with its page."""
    errors = []
    for sw in TEXT.get('swaps', []):
        if sw['slug'] != slug:
            continue
        n = s.count(sw['find'])
        if n != 1:
            errors.append('swap for %s matched %d times: %r' % (slug, n, sw['find'][:70]))
            continue
        rep = re.sub(r'\{page:([^}]+)\}', lambda m: pgfn(m.group(1)), sw['replace'])
        rep = re.sub(r'\{ref:([^}]+)\}', lambda m: where_label(m.group(1)), rep)
        s = s.replace(sw['find'], rep)
    return s, errors


# ---------- the checks ----------
BAD = [
    (re.compile(r'\bPart (?:One|Two|Three)\b'), 'names a Part of the online book'),
    (re.compile(r'\bChapter [IVX]+\b'), 'uses a Roman chapter number'),
    (re.compile(r'\b[Tt]he Preface\b|\bPreface to Part\b|\bthis preface\b'), 'names the online Preface'),
    (re.compile(r'\b(?:earlier|later) in the book\b'), 'says "earlier/later in the book"'),
    (re.compile(r'\b[Tt]he (?:last|previous|next) chapter\b'), 'points to the last/next chapter'),
    (re.compile(r'\bfirst two chapters of\b'), 'points to the online order'),
    (re.compile(r'\bonline: (?:Part|Preface|Afterword)'), 'online numbering in a chapter opener'),
]
HIDDEN_CLASSES = ('no-print', 'pe-noprint', 'dig', 'depth-bar', 'pillar-line', 'whole-top', 'book-end', 'book-open', 'read-head')


def printed_text(s):
    """the text of a print page as it prints: no hidden elements, scripts or tags"""
    s = re.sub(r'<(script|style)\b.*?</\1>', ' ', s, flags=re.S)
    for c in HIDDEN_CLASSES:
        while True:
            m = re.search(r'<([a-z0-9]+)\b[^>]*\bclass="(?:[^"]*\s)?%s(?:\s[^"]*)?"[^>]*>' % re.escape(c), s)
            if not m:
                break
            tag = m.group(1)
            depth, i = 0, m.start()
            for t in re.finditer(r'<(/?)%s\b[^>]*?(/?)>' % tag, s[m.start():]):
                if t.group(2):
                    continue
                depth += -1 if t.group(1) else 1
                if depth == 0:
                    i = m.start() + t.end()
                    break
            else:
                i = m.end()
            s = s[:m.start()] + ' ' + s[i:]
    s = re.sub(r'<span class="pe-mark"[^>]*>.*?</span>', '', s)
    s = re.sub(r'<[^>]+>', ' ', s)
    return re.sub(r'\s+', ' ', html.unescape(s))


def check_text(text, book, books, label):
    """Errors in one printed book's text."""
    out = []
    n_here = len([s for s in book['chapters'] if s != 'afterword'])
    for rx, why in BAD:
        for m in rx.finditer(text):
            out.append('%s: %s: …%s…' % (label, why, text[max(0, m.start() - 50):m.end() + 30]))
    for m in re.finditer(r'(?<!Book \d, )(?<!Book \d )\bChapter (\d+)\b', text):
        k = int(m.group(1))
        if k < 1 or k > n_here:
            out.append('%s: no Chapter %d in this book: …%s…' % (label, k, text[max(0, m.start() - 50):m.end() + 30]))
    nb = dict((b['n'], b) for b in books)
    for m in re.finditer(r'\bBook (\d), Chapter (\d+)\b', text):
        b = nb.get(int(m.group(1)))
        k = int(m.group(2))
        if not b or k < 1 or k > len([s for s in b['chapters'] if s != 'afterword']):
            out.append('%s: no %s in the series: …%s…' % (label, m.group(0), text[max(0, m.start() - 50):m.end() + 30]))
    return out


# ---------- what the print series leaves out of a chapter, and the "Scan to open" panels ----------
DROP_IDS = ('pillars', 'nine-fields', 'polymath-way', 'program', 'part-three', 'real-life-old')


def drop_sections(body, B):
    """Sections that belong on the website only: "More for your situation" (a list of site pages, each now reached by a
    code), "Inside you, and between you", "The fields behind this chapter", the online book's own navigation. Elements
    marked ps-omit, and the "Reading" lists (library pages; the chapter's "Go deeper" code leads to them all), go too."""
    for sid in DROP_IDS:
        while True:
            m = re.search(r'<h([23])\b[^>]*\bid="(?:[a-z0-9-]+--)?%s"[^>]*>' % re.escape(sid), body)
            if not m:
                break
            end = B.section_end(body, m.start())
            body = body[:m.start()] + body[end:]
    # "More for your situation" stays (each page in it gets its code): its pointers to the online book's parts are named
    # the series way instead
    body = body.replace('<strong>More in Part Three:</strong>', '<strong>Related chapters:</strong>')
    body = re.sub(r'(<a href="/book/self-2-now\.html"[^>]*>)Part One: who you are today(</a>)', r'\1Your wiring, weather and words\2', body)
    body = B.drop_element(body, r'<[a-z0-9]+\b[^>]*\bclass="[^"]*\bps-omit\b')
    body = B.drop_element(body, r'<h3 class="kind-h kind-h-reading"')
    body = B.drop_element(body, r'<ul class="kind-list kind-reading"')
    # voice18 (bookqa18 M3): a "Reading on the website" heading left with nothing under it goes too
    body = re.sub(r'<h2\b[^>]*>[^<]*</h2>((?:\s|<!--.*?-->)*)(?=<h[12]\b|</article>|</section>|$)', r'\1', body, flags=re.S)
    return body


INLINE_ADDR = re.compile(r'<span class="pe-only pe-u"> \((?:<span class="pe-nb">[^<]*</span>|/|<wbr>)*\)</span>')


def strip_inline_addresses(body):
    """The panels carry each address under its code, so the inline "(spreadloveandacceptance.com/…)" after a link goes,
    except after the safety links, whose wording stays exactly as it is, with its address beside it."""
    def sub(m):
        return m.group(1) if '/safety' not in m.group(2) else m.group(0)
    body = re.sub(r'(<a\b[^>]*\bhref="([^"]*)"[^>]*>(?:(?!</a>).)*</a>)' + INLINE_ADDR.pattern, sub, body, flags=re.S)
    # a safety link keeps its words exactly and always shows its address beside them
    addr = '<span class="pe-only pe-u"> (<span class="pe-nb">spreadloveandacceptance.com</span>/<wbr><span class="pe-nb">safety</span>)</span>'
    return re.sub(r'(<a\b[^>]*\bhref="(?:https://spreadloveandacceptance\.com)?/safety\.html"[^>]*>((?:(?!</a>).)*)</a>)(?!<span class="pe-only pe-u">)',
                  lambda m: m.group(1) if 'spreadloveandacceptance.com' in m.group(2) else m.group(1) + addr, body, flags=re.S)


SKIP_LINK = re.compile(r'class="(?:dig|book-fig-zoom)|data-u="series"|data-noqr')  # book30: data-noqr, a link whose address is already printed beside it
NO_QR_PATH = re.compile(r'^/(?:research\.html|five-pillars\.html|glossary\.html|assets/|book/[a-z0-9-]+\.html)')
QR_HOLDERS = ('pe-use', 'ps-deeper', 'pe-noprint', 'no-print', 'pe-xref')


def site_path(h):
    h = html.unescape(h)
    if h.startswith('https://spreadloveandacceptance.com'):
        h = h[len('https://spreadloveandacceptance.com'):] or '/'
    return h if h.startswith('/') else None


def _blocks(body):
    """(start, end, insert_at) for each place a panel goes: each big idea (<li> of ol.ideas, panel at its end) and each
    stretch between top-level headings outside the ideas list (panel at the end of the stretch)."""
    import build_book as B  # noqa
    out = []
    taken = []
    for m in re.finditer(r'<ol class="ideas"[^>]*>', body):
        olend = B.element_end(body, m.start())
        k = m.end()
        while True:
            j = body.find('<li', k)
            if j < 0 or j >= olend:
                break
            e = B.element_end(body, j)
            out.append((j, e, e - len('</li>')))
            k = e
        taken.append((m.start(), olend))
    # the rest: split at headings (h2 to h4 after demote), outside the ideas lists
    cuts = [0]
    for m in re.finditer(r'<h[2-4]\b', body):
        if not any(a <= m.start() < b for a, b in taken):
            cuts.append(m.start())
    for a, b in taken:
        cuts += [a, b]
    cuts = sorted(set(cuts + [len(body)]))
    for a, b in zip(cuts, cuts[1:]):
        if any(x <= a < y for x, y in taken):
            continue
        out.append((a, b, b))
    return sorted(out)


WIDE_PIECE = 20  # characters of an address piece that fit one column of a "Scan to open" panel (print.css: 6.5 pt mono, 4 columns; book30: the panel shows paths, the domain is said once in its heading)
NEAR = 1500  # characters of printed text: closer than this, two codes are on the same page or facing pages


def _text_len(body, a, b):
    return len(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', body[a:b])))


def merge_same_page(items):
    """finalfix15: items [(target, label html)] of one panel, with at most one code per page address"""
    path = lambda t: t.split('#')[0].split('?')[0]
    kind = lambda lab: 'online' if lab.startswith('<b>Online</b>') else 'named'
    out = []
    for t, lab in items:
        same = [i for i, (t2, l2) in enumerate(out) if path(t2) == path(t)]
        if not same:
            out.append((t, lab))
            continue
        if kind(lab) == 'online' and any(kind(out[i][1]) == 'named' for i in same):
            continue  # the tool or workpaper on that page already has a code
        if kind(lab) == 'named':
            if any(out[i][1] == lab for i in same):
                continue  # the same form or tool again, with another ?option: it prints the same, so one code is enough
            # a named tool replaces a plain link to the same page; two different tools on one page keep a code each
            ons = [i for i in same if kind(out[i][1]) == 'online']
            if ons:
                out[ons[0]] = (t, lab)
                continue
            out.append((t, lab))
            continue
        i = same[0]
        t0, l0 = out[i]
        out[i] = (path(t0), l0 + ' · ' + lab[len('<b>Online</b><br>'):])
    return out


def scan_panels(body, qrfn, classify, short_address, addr_html, esc):
    """Every reference to a tool, workpaper or page on the website gets its own code, collected into a small "Scan to
    open" panel at the end of its idea or section (one code per address in each panel)."""
    blocks = _blocks(body)
    inserts = []
    count = 0
    # the codes the page already has (workpaper lines, "Put it to use", "Go deeper"), where they are
    recent = [(m.start(), html.unescape(m.group(1)).replace('https://spreadloveandacceptance.com', ''), None) for m in re.finditer(r'\bdata-qr="([^"]+)"', body)]
    for start, end, at in blocks:
        seg = body[start:end]
        # links inside elements that already carry their own code are left alone
        holders = []
        for cls in QR_HOLDERS:
            for m in re.finditer(r'<([a-z0-9]+)\b[^>]*\bclass="[^"]*\b%s\b[^"]*"' % cls, seg):
                import build_book as B  # noqa
                holders.append((m.start(), B.element_end(seg, m.start())))
        seen, items = set(), []
        for m in LINK_RE.finditer(seg):
            if any(a <= m.start() < b for a, b in holders):
                continue
            attrs, text = m.group(1), m.group(2)
            if SKIP_LINK.search(attrs):
                continue
            hm = re.search(r'\bhref="([^"]+)"', attrs)
            if not hm:
                continue
            p = site_path(hm.group(1))
            if not p or NO_QR_PATH.match(p):
                continue
            target, label = classify(p, re.sub(r'<[^>]+>', '', text).strip())
            if target in seen:
                continue
            seen.add(target)
            items.append((target, label))
        # the same tool twice under one name (the page and one of its modes): keep the deeper link only
        keep = []
        for t, lab in items:
            twin = next((i for i, (t2, l2) in enumerate(keep) if l2 == lab and t2.split('#')[0] == t.split('#')[0]), None)
            if twin is None:
                keep.append((t, lab))
            elif '#' in t and '#' not in keep[twin][0]:
                keep[twin] = (t, lab)
        items = keep
        # finalfix15: one code per address on a page. Two links to the same page in one panel share a code: a tool or
        # workpaper keeps its own code and a plain "Online" link to the same page goes; two plain links are named
        # together under one code to the page.
        items = merge_same_page(items)
        # and a code that the same address already has a little earlier (or just after, in a workpaper line) is not
        # printed again: it would be on the same page or the facing one
        # (the same form or tool under the same name, with another ?option, counts as the same address: it prints the same)
        pth = lambda x: x.split('#')[0].split('?')[0]
        same = lambda t, lab, u, l2: u == t or (pth(u) == pth(t) and (l2 == lab or '/workpapers/fill/' in pth(t)))
        items = [(t, lab) for t, lab in items if not any(same(t, lab, u, l2) and _text_len(body, min(p, at), max(p, at)) < NEAR for p, u, l2 in recent)]
        recent.extend((at, t, lab) for t, lab in items)
        if not items:
            continue
        path = lambda t: short_address(t).replace('spreadloveandacceptance.com', '', 1) or '/'
        # finalfix15: an address with a piece too long for one column (it can break only after "/" or ".") gets two columns
        wide = lambda t: max(len(x) for x in re.findall(r'/[^/?]+/?|\?.*|[^/?]+', short_address(t).replace('spreadloveandacceptance.com', '', 1) or '/')) > WIDE_PIECE
        lis = ''.join('<li%s>%s<span class="ps-scan-t">%s</span><span class="ps-scan-u">%s</span></li>' % (
            ' class="ps-wide"' if wide(t) else '', qrfn(t), lab, addr_html(path(t))) for t, lab in items)
        count += len(items)
        inserts.append((at, '<div class="ps-scan pe-only"><p class="ps-scan-k">Scan to open<span class="ps-scan-dom">, or type spreadloveandacceptance.com and the path</span></p><ul class="ps-scan-list">%s</ul></div>' % lis))
    for at, h in sorted(inserts, reverse=True):
        body = body[:at] + h + body[at:]
    return body, count
