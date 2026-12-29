"""Build the mobile's inline vector pieces from the original Homeward renderer."""
from pathlib import Path
from io import BytesIO
import os
import re
import sys
import cairo

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]).resolve()
os.chdir(source)
sys.path.insert(0, str(source))
import brand as film

film.hat = .4
film.bass = .3

def boat():
    film.pie(0,0,178,0,film.pi,film.R)
    film.arc(0,0,203,0,film.pi,10,film.P)
    film.bird(5,-70,78,1,-.04,0,True,.04)

def moon():
    film.circle(0,0,100,film.R)
    film.circle(0,0,62,film.P)
    film.circle(0,0,28,film.K)

def illustration(draw, size):
    rec = cairo.RecordingSurface(cairo.CONTENT_COLOR_ALPHA, None)
    film.c = cairo.Context(rec)
    draw()
    x,y,w,h = rec.ink_extents()
    data = BytesIO()
    surface = cairo.SVGSurface(data,160,160)
    film.c = cairo.Context(surface)
    scale = size/max(w,h)
    film.c.translate(80-(x+w/2)*scale,-y*scale)
    film.c.scale(scale,scale)
    draw()
    surface.finish()
    paths = re.findall(r'<path [^>]+/>',data.getvalue().decode())
    assert paths
    return '<g transform="scale(.01) translate(-80 0)">'+''.join(paths)+'</g>'

pieces = [
    (lambda: film.bird(0,0,100,1,-.1,0,True),142),
    (lambda: film.flash(0,0,100,film.W),98),
    (moon,88),
    (boat,112),
    (lambda: film.lighthouse(0,0,1,0,0),142),
]
out = ['// Generated from Homeward/source/brand.py by tools/homeward-art.py','export const pieces = [']
for draw,size in pieces:
    out.append('  `'+illustration(draw,size)+'`,')
out.append(']')
(root/'homeward-art.js').write_text('\n'.join(out)+'\n')
