# step 1: rasterize land/lakes + elevation to raw buffers.  step 2 ("pack"): raw ids -> PNG
import json, sys, numpy as np
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS=None
T='/tmp/hg/'; W,H=4096,2048; S=2
def ring(d,pts,v):
    if max(y for _,y in pts)<-60: return            # Antarctica: never owned
    o=[]; off=0; px=None                             # unwrap the antimeridian, draw 3 copies
    for x,y in pts:
        if px is not None:
            if x-px>180: off-=360
            elif x-px<-180: off+=360
        px=x; o.append((x+off,y))
    for k in (-360,0,360): d.polygon([((x+k+180)/360*W*S,(90-y)/180*H*S) for x,y in o],fill=v)
if sys.argv[1]=='raster':
    t=json.load(open(T+'land.json')); sx,sy=t['transform']['scale']; tx,ty=t['transform']['translate']; arcs=[]
    for a in t['arcs']:
        x=y=0; o=[]
        for dx,dy in a: x+=dx; y+=dy; o.append((x*sx+tx,y*sy+ty))
        arcs.append(o)
    def stitch(r):
        o=[]
        for i in r:
            a=arcs[i] if i>=0 else arcs[~i][::-1]; o+=a[1:] if o else a
        return o
    im=Image.new('L',(W*S,H*S)); d=ImageDraw.Draw(im)
    def geom(g):
        if g['type']=='GeometryCollection': [geom(x) for x in g['geometries']]
        elif g['type']=='Polygon': poly(g['arcs'])
        elif g['type']=='MultiPolygon': [poly(p) for p in g['arcs']]
    def poly(p):
        for i,r in enumerate(p):
            q=stitch(r)
            if len(q)>2: ring(d,q,0 if i else 255)
    geom(t['objects']['land'])
    np.asarray(im.resize((W,H),Image.BOX)).tofile(T+'land.raw')
    lk=Image.new('L',(W*S,H*S)); d=ImageDraw.Draw(lk)
    for f in json.load(open(T+'lakes.json'))['features']:
        g=f['geometry']; ps=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
        for p in ps:
            for i,r in enumerate(p): ring(d,[(c[0],c[1]) for c in r],0 if i else 255)
    np.asarray(lk.resize((W,H),Image.BOX)).tofile(T+'lakes.raw')
    np.asarray(Image.open(T+'topo.png').convert('L').resize((W,H),Image.BICUBIC)).tofile(T+'elev.raw')
else:
    a=np.fromfile(T+'prov.raw',dtype=np.uint8).reshape(H,W,3)
    Image.fromarray(a).save('assets/provinces.png',optimize=True)
