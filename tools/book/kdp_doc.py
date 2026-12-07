#!/usr/bin/env python3
"""One document for every Amazon listing (owner, December 2026): each title laid out the way KDP asks for it, screen by
screen, with the files to upload and the decisions for that title.

It reads the three guides the listing tools write (the adult step-by-step guide and listing, and the kids listing) and
writes kdp-doc.json; tools/book/kdp_doc.js turns that into "Amazon KDP listings, every title.docx".

    KDP_LISTING_OUT=<dir> python3 tools/book/listing_kdp.py && python3 tools/book/kdp_steps.py <dir>
    PYTHONPATH=<markdown lib> python3 tools/kids/make_package.py <kidsdir>
    python3 tools/book/kdp_doc.py <dir> <kidsdir>/kids-listing-kdp.md <package dir>
    NODE_PATH=$(npm root -g) node tools/book/kdp_doc.js <dir>/kdp-doc.json "<package dir>/Amazon KDP listings, every title.docx"

The listings are private business notes, so nothing here is written into the site.
"""
import json
import os
import re
import sys

ADULT_FOLDERS = {'Book 1:': 'book-1-know-yourself-kindly', 'Book 2:': 'book-2-heal-and-steady', 'Book 3:': 'book-3-understanding-each-other',
                 'Book 4:': 'book-4-share-the-load', 'Short edition, pocket guide': 'pocket-the-logic-behind-it',
                 'Short edition, workbook (black': 'workbook-bw', 'Short edition, workbook (color': 'workbook',
                 'Box set': 'boxset', 'Combined paperback': 'omnibus-complete-series'}
HEADS = {'book-1-know-yourself-kindly': 'Book 1: Know Yourself Kindly', 'book-2-heal-and-steady': 'Book 2: Heal and Steady',
         'book-3-understanding-each-other': 'Book 3: Understanding Each Other', 'book-4-share-the-load': 'Book 4: Share the Load',
         'pocket-the-logic-behind-it': 'Pocket guide: The Logic Behind It',
         'workbook-bw': 'Workbook, black-and-white edition (recommended)', 'workbook': 'Workbook, color edition (the alternative)',
         'boxset': 'Kindle box set: The Complete Series', 'omnibus-complete-series': 'Combined paperback: The Complete Series (Books 1 to 4, 7 x 10 in)',
         'picture-book': "Kids book 1: Tidbit and Sugarfoot's Big Picnic", 'chapter-book': 'Kids book 2: Turn Down the Static'}
FORMATS = {'boxset': 'Kindle ebook only', 'omnibus-complete-series': 'Paperback only', 'pocket-the-logic-behind-it': 'Paperback only',
           'workbook': 'Paperback only', 'workbook-bw': 'Paperback only', 'picture-book': 'Paperback only', 'chapter-book': 'Paperback only'}


def sections(text, level):
    """split markdown into (heading, body) at the given heading level"""
    mark = '#' * level + ' '
    parts = re.split(r'(?m)^(?=%s)' % re.escape(mark), text)
    out = []
    for p in parts:
        if not p.startswith(mark):
            continue
        head, _, body = p.partition('\n')
        out.append((head[len(mark):].strip(), body.strip().rstrip('-').strip()))
    return out


def table(body, keep_header=False):
    """the first markdown table in body as a list of rows (lists of cells), header row dropped unless keep_header"""
    rows = []
    for line in body.splitlines():
        line = line.strip()
        if not line.startswith('|'):
            if rows:
                break
            continue
        cells = [c.strip() for c in line.strip('|').split('|')]
        if all(re.fullmatch(r':?-{2,}:?', c) for c in cells):
            continue
        rows.append(cells)
    return rows if keep_header else rows[1:]


def fenced(body):
    m = re.search(r'```html\n(.*?)\n```', body, re.S)
    return m.group(1).strip() if m else ''


def before_table(body):
    """the prose of a section before its first table or code block"""
    out = []
    for line in body.splitlines():
        if line.strip().startswith('|') or line.strip().startswith('```'):
            break
        out.append(line)
    return '\n'.join(out).strip()


def paras(text):
    return [p.strip() for p in re.split(r'\n\s*\n', text) if p.strip() and not p.strip().startswith('#')]


def bullets(text):
    return [re.sub(r'^\s*(?:[-*]|\d+\.)\s+', '', l).strip() for l in text.splitlines() if re.match(r'^\s*(?:[-*]|\d+\.)\s+', l)]


def folder_files(pkg, folder):
    d = os.path.join(pkg, folder)
    if not os.path.isdir(d):
        return []
    return sorted(f for f in os.listdir(d) if not f.startswith('.'))


def upload_list(pkg, folder):
    """what goes to KDP from the title's folder, and what each file is"""
    out = []
    for f in folder_files(pkg, folder):
        if f.endswith('.epub'):
            out.append([f, 'Kindle manuscript (Kindle eBook Content screen)'])
        elif f.endswith('-kindle.jpg'):
            out.append([f, 'Kindle cover (Kindle eBook Content screen)'])
        elif f.startswith('cover-') and f.endswith('.pdf'):
            out.append([f, 'Paperback cover, full wrap (Paperback Content screen)'])
        elif f.endswith('.pdf'):
            out.append([f, 'Paperback manuscript, the inside pages (Paperback Content screen)'])
    return out


def adult(steps_md, listing_md, pkg):
    titles = []
    for head, body in sections(steps_md, 2):
        folder = next((v for k, v in ADULT_FOLDERS.items() if head.startswith(k)), None)
        if not folder:
            continue
        facts = paras(before_table(body.split('\n### ', 1)[0]))
        screens = []
        for sh, sb in sections('### ' + body.split('\n### ', 1)[1] if '\n### ' in body else '', 3):
            lead = before_table(sb)
            screens.append({'name': sh, 'lead': lead, 'rows': table(sb), 'description': fenced(sb)})
        titles.append({'id': folder, 'head': HEADS[folder], 'format': FORMATS.get(folder, 'Paperback and Kindle'),
                       'files': upload_list(pkg, folder), 'facts': facts, 'screens': screens, 'notes': []})
    # the color workbook: the step guide only lists how it differs, so its screens come straight from kdp_steps here
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import kdp_steps as KS
    wb_item = next(it for it in KS.items() if it['kind'] == 'workbook' and not it.get('bw'))
    rows, desc = KS.details_rows(wb_item, 'paperback')
    for t in titles:
        if t['id'] == 'workbook':
            t['screens'] = [{'name': 'Paperback, screen 1 of 3: Paperback Details', 'lead': 'From your Bookshelf click “+ Create,” then “Paperback.”', 'rows': [list(r) for r in rows], 'description': desc},
                            {'name': 'Paperback, screen 2 of 3: Paperback Content', 'lead': 'Click “Save and Continue” at the bottom of screen 1 to get here.', 'rows': [list(r) for r in KS.paperback_content_rows(wb_item)], 'description': ''},
                            {'name': 'Paperback, screen 3 of 3: Paperback Rights & Pricing', 'lead': 'Click “Save and Continue” to get here.', 'rows': [list(r) for r in KS.paperback_pricing_rows(wb_item)], 'description': ''}]
    # decisions that live in the listing file: which workbook edition, and the combined book's ink and price
    L = dict(sections(listing_md, 2))
    wb = next((b for h, b in L.items() if h.startswith('Which workbook edition')), '')
    om = next((b for h, b in L.items() if h.startswith('The combined paperback')), '')
    om_pr = next((b for h, b in sections(om, 3) if h.startswith('Pricing and ink')), '')
    for t in titles:
        if t['id'] in ('workbook', 'workbook-bw') and wb:
            t['notes'].append({'title': 'Which workbook edition? (publish one) [OWNER: decide; black-and-white is recommended]',
                               'paras': paras(before_table(wb)), 'table': table(wb, True), 'after': paras(wb.split('\n\n', 1)[-1].split('|---', 1)[-1].split('\n\n', 1)[-1]) if '|' in wb else []})
        if t['id'] == 'omnibus-complete-series' and om_pr:
            t['notes'].append({'title': 'Ink and price [OWNER: decide before you publish]', 'paras': paras(before_table(om_pr)), 'table': table(om_pr, True),
                               'after': paras(om_pr[om_pr.rfind('|') + 1:])})
    first = dict(sections(listing_md, 2)).get('Read this first', '')
    order = dict(sections(steps_md, 2)).get('The order to do things in', '')
    ai = dict(sections(steps_md, 2)).get('The AI questions (every book asks them)', '')
    prev = dict(sections(steps_md, 2)).get('If the previewer complains', '')
    after = dict(sections(steps_md, 2)).get('After publishing', '')
    bio = dict(sections(listing_md, 2)).get('Author Central bio (short, warm and true)', '')
    return titles, {'read_first': bullets(first), 'order': bullets(order), 'ai': paras(ai), 'previewer': bullets(prev), 'after': bullets(after),
                    'bio': [p.lstrip('> ').strip() for p in paras(bio)]}


def kids(kids_md, pkg):
    out = []
    S2 = dict(sections(kids_md, 2))
    for head, body in sections(kids_md, 2):
        m = re.match(r'Book (\d): (.*)', head)
        if not m:
            continue
        folder = 'picture-book' if m.group(1) == '1' else 'chapter-book'
        sub = dict(sections(body, 3))
        basic = [r[:2] for r in table(sub.get('Basic details', ''))]
        desc = fenced(body)
        cats = table(sub.get('Categories (pick 3)', ''))
        kws = table(sub.get('Keywords (the 7 boxes)', ''))
        prints = [r[:2] for r in table(sub.get('Print details', ''))]
        pr_key = next((k for k in sub if k.startswith('Pricing')), '')
        prices = table(sub.get(pr_key, ''))
        get = dict((r[0], r[1]) for r in basic)
        aud = get.get('Primary audience', '')
        d_rows = [['Language', get.get('Language', 'English')], ['Book Title', get.get('Book title', '')], ['Subtitle', get.get('Subtitle', '')],
                  ['Series', get.get('Series', '')], ['Edition Number', get.get('Edition number', '1')], ['Author (Primary Author or Contributor)', 'First name: Patrick Christian. Last name: Andrews.'],
                  ['Contributors', get.get('Contributors', 'None')], ['Description', 'Paste the formatted text under this table.'],
                  ['Publishing Rights', get.get('Publishing rights', '')], ['Primary Audience', aud], ['Primary marketplace', get.get('Primary marketplace', 'Amazon.com')],
                  ['Categories', 'Click “Choose categories” and pick these three: ' + '; '.join('%s. %s' % (r[0], r[1]) for r in cats) +
                   '. If one is missing in the picker, use the alternate in the same position: ' + '; '.join(r[2] for r in cats if len(r) > 2) + '. [OWNER: confirm in the picker]'],
                  ['Keywords (7 boxes)', ' | '.join('%s. %s' % (r[0], r[1]) for r in kws)]]
        c_rows = []
        for f, v in prints:
            if f.startswith('Front cover picture') or f == 'Fonts':
                continue
            c_rows.append([f, v])
        p_rows = [['Territories', '“All territories (worldwide rights)”'], ['Primary marketplace', 'Amazon.com'],
                  ['Royalty', '60% (KDP pays 60% of the list price minus printing at $9.99 and above on Amazon.com, 50% below that).']]
        for r in prices:
            if r[0].startswith('Expanded'):
                p_rows.append(['Expanded Distribution', 'Leave it unticked. ' + r[-1]])
            elif r[0].startswith('Amazon.com'):
                p_rows.append(['Amazon.com list price', '%s. Printing %s. You keep %s.' % (r[1], r[2], r[3])])
            else:
                p_rows.append([r[0], r[1] + ' ' + r[3]])
        p_rows.append(['Request a proof copy', 'Do this before you publish. On your Bookshelf, click the “…” button next to the book and choose “Request Printed Proofs.”'])
        p_rows.append(['Terms & Conditions', 'Read, then “Publish Your Paperback Book” only after the proof has been checked.'])
        notes = paras(sub.get(pr_key, '')[sub.get(pr_key, '').rfind('|') + 1:])
        out.append({'id': folder, 'head': HEADS[folder], 'format': 'Paperback only', 'files': upload_list(pkg, folder),
                    'facts': ['Paperback only: both kids books are free to download from the website, so there is no Kindle edition on Amazon (owner, December 2026).'],
                    'screens': [{'name': 'Paperback, screen 1 of 3: Paperback Details', 'lead': 'From your Bookshelf click “+ Create,” then “Paperback.”', 'rows': d_rows, 'description': desc},
                                {'name': 'Paperback, screen 2 of 3: Paperback Content', 'lead': 'Click “Save and Continue” at the bottom of screen 1 to get here.', 'rows': c_rows, 'description': ''},
                                {'name': 'Paperback, screen 3 of 3: Paperback Rights & Pricing', 'lead': 'Click “Save and Continue” to get here.', 'rows': p_rows, 'description': ''}],
                    'notes': [{'title': 'The printing cost math', 'paras': notes, 'table': [], 'after': []}] if notes else []})
    return out, {'read_first': bullets(S2.get('Read this first', ''))}


def main():
    out_dir, kids_md, pkg = sys.argv[1], sys.argv[2], sys.argv[3]
    steps_md = open(os.path.join(out_dir, 'Amazon-KDP-step-by-step.md'), encoding='utf-8').read()
    listing_md = open(os.path.join(out_dir, 'listing-kdp.md'), encoding='utf-8').read()
    a_titles, a_info = adult(steps_md, listing_md, pkg)
    k_titles, k_info = kids(open(kids_md, encoding='utf-8').read(), pkg)
    titles = a_titles + k_titles
    for t in titles:
        if not t['screens'] or not any(s['description'] for s in t['screens']):
            raise SystemExit('kdp_doc: %s has no screens or no description' % t['id'])
        if not t['files']:
            raise SystemExit('kdp_doc: no files found for %s in %s' % (t['id'], pkg))
    data = {'titles': titles, 'adult': a_info, 'kids': k_info}
    with open(os.path.join(out_dir, 'kdp-doc.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print('kdp_doc: %d titles (%s)' % (len(titles), ', '.join('%s %d screens' % (t['id'], len(t['screens'])) for t in titles)))


if __name__ == '__main__':
    main()
