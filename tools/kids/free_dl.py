#!/usr/bin/env python3
"""free_dl.py: "Free to download", with a QR code, for the books that are free (listing26, the owner's choice).

The pocket guide, the workbook, the four Frequency Buddies books and Color and Breathe are free to download from
the site's download page; each code opens that book's own place on the page. (Books 1 to 4 are never described as
free; their wording lives in tools/book/build_series.py.)
"""
import json
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SITE = 'https://spreadloveandacceptance.com'
ADDR = 'spreadloveandacceptance.com/book/download'
ANCHOR = {'picture-book': 'kids-picture-book', 'chapter-book': 'kids-chapter-book', 'coloring-younger': 'kids-coloring-younger',
          'coloring-older': 'kids-coloring-older', 'adult': 'adult-coloring-book', 'pocket': 'pocket', 'workbook': 'workbook'}
_CACHE = {}


def go(path):
    """the permanent /go/ card for a site path (tools/go/map.json), so a printed code keeps working if the page moves;
    the path itself if it has no card yet (add it to tools/go/targets.json and run tools/go/build_go.py)"""
    try:
        m = json.load(open(os.path.join(ROOT, 'tools', 'go', 'map.json'), encoding='utf-8'))['map']
    except (OSError, ValueError, KeyError):
        m = {}
    return SITE + m.get(path, path)


def url(key):
    return go('/book/download.html#' + ANCHOR[key])


def qr_svg(u):
    """the QR code for u as one SVG path, from the site's own generator (assets/js/share-kit.js), made offline"""
    if u in _CACHE:
        return _CACHE[u]
    js = ("const K=require(%s);const m=K.qr.matrix(%s);let d='';"
          "for(let y=0;y<m.size;y++)for(let x=0;x<m.size;x++)if(m.modules[y][x])d+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';"
          "process.stdout.write('<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 '+(m.size+8)+' '+(m.size+8)+'\" shape-rendering=\"crispEdges\" role=\"img\" aria-label=\"QR code\" style=\"width:100%%;height:100%%;display:block\"><rect width=\"100%%\" height=\"100%%\" fill=\"#fff\"/><path d=\"'+d+'\" fill=\"#141414\"/></svg>');") % (
        json.dumps(os.path.join(ROOT, 'assets', 'js', 'share-kit.js')), json.dumps(u))
    _CACHE[u] = subprocess.run(['node', '-e', js], capture_output=True, text=True, check=True).stdout
    return _CACHE[u]


def sentence(what='This book'):
    return '<strong>Free to download.</strong> %s is free to download and print (the site asks for an email address once) at %s. Scan the code to go straight to it. The print book is optional.' % (what, ADDR)


def block(key, what='This book', size_in=0.85, font_pt=None):
    """the code beside the sentence, for a print page"""
    fs = (' font-size:%gpt;' % font_pt) if font_pt else ''
    return ('<span style="display:flex;gap:.16in;align-items:center;margin:0 0 .14in;%s"><span style="flex:none;display:block;width:%gin;height:%gin">%s</span>'
            '<span style="display:block;text-align:left">%s</span></span>') % (fs, size_in, size_in, qr_svg(url(key)), sentence(what))
