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

# Wide original compositions using the same drawing functions as the film.
def print_svg(name, width, height, draw):
    data = BytesIO()
    surface = cairo.SVGSurface(data, width, height)
    film.c = cairo.Context(surface)
    draw()
    surface.finish()
    drawing = data.getvalue().decode()
    drawing = re.sub(r'id="surface\d+"', 'id="scene"', drawing)
    (root/'assets'/f'{name}.svg').write_text(drawing)

def coast():
    # Draw whole overlapping discs. The frame crops the lower halves,
    # avoiding fractional seams between adjacent semicircles.
    film.circle(1062,118,96,film.R)
    film.box(0,217,1440,58,film.K)
    for x in range(-119,1600,164):
        film.circle(x,218,82,film.K)
    for x in range(-50,1660,218):
        film.circle(x,278,110,film.R)
    for x in range(4,1660,218):
        film.circle(x,279,54,film.P)
    for x,y,r,u,j in [(70,101,36,1,1),(191,65,24,0,2),(323,98,51,.66,0),
                      (496,68,30,1,2),(632,109,25,0,0),(780,80,47,1,1),
                      (907,49,24,.45,0),(1183,106,43,1,0),(1350,62,33,0,2)]:
        film.bird(x,y,r,u,-.19,j)
    for x,y,r,color in [(112,45,13,film.R),(412,45,20,film.K),(567,119,12,film.K),
                        (855,123,17,film.R),(1068,86,27,film.P),(1279,57,18,film.K)]:
        film.flash(x,y,r,color)

def flight():
    for i,(x,y,r) in enumerate([(45,55,27),(120,43,21),(182,60,13)]):
        film.bird(x,y,r,1-i*.46,-.19,[0,2,1][i])
    film.flash(85,20,10,film.R)
    film.flash(154,65,7,film.K)

def mosaic():
    for i,kind in enumerate([2,5,7,3,8,1,6,9,4,2,5,7,8,3,1,6]):
        film.tr(i*90,0)
        bg,ink,accent=[(film.G,film.D,film.R),(film.A,film.K,film.P),
                       (film.D,film.G,film.A),(film.P,film.D,film.R)][i%4]
        film.box(-.6,-1,91.2,92,bg)
        if i in (2,7,12):
            film.bird(46,48,26,.15*i,-.2,i%3,i==2)
        else:
            film.tile(kind,45,45,90,i%4*film.pi/2,pal=(bg,ink,accent))
        film.end()

print_svg('coast',1440,274,coast)
print_svg('flight',212,90,flight)
print_svg('mosaic',1440,90,mosaic)
