#!/usr/bin/env python3
"""merge_cards.py: run tools/go/build_go.py without losing the site-wide blocks other tools add to the /go/ pages.

    python3 tools/go/merge_cards.py

build_go.py writes plain pages; the site's head blocks (analytics, SEO, the app launch screen) are added later by
other tools. This runs build_go.py, then keeps each page as it was and swaps in only the changed card lines."""
import difflib
import glob
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
pages = sorted(glob.glob(os.path.join(ROOT, 'go', '*.html')))
old = {f: open(f, encoding='utf-8').read() for f in pages}
subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'go', 'build_go.py')], check=True)


def split(s):
    i = s.index('<body'); j = s.rindex('</body>')
    return s[:i], s[i:j], s[j:]


for f in sorted(glob.glob(os.path.join(ROOT, 'go', '*.html'))):
    new = open(f, encoding='utf-8').read()
    if f not in old:
        print('new page (no site blocks yet):', f)
        continue
    oh, ob, ot = split(old[f])
    _nh, nb, _nt = split(new)
    ol, nl = ob.splitlines(), nb.splitlines()
    out = []
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, ol, nl, autojunk=False).get_opcodes():
        if tag == 'equal':
            out += ol[i1:i2]
        elif all('go-card' in l for l in nl[j1:j2] + ol[i1:i2]):
            out += nl[j1:j2]
        else:
            # a change outside the cards: keep the page's own lines, and the new cards among them
            out += ol[i1:i2] + [l for l in nl[j1:j2] if 'go-card' in l and l not in ol]
    open(f, 'w', encoding='utf-8').write(oh + '\n'.join(out) + ('\n' if ob.endswith('\n') else '') + ot)
print('merged', len(pages), 'pages')
