"""Regenerate placeholder icon/splash PNGs (binary assets are not in git snapshot).
Run: python3 scripts/make-assets.py  (needs Pillow)"""
from PIL import Image, ImageDraw
import os
OUT=os.path.join(os.path.dirname(__file__),'..','assets'); os.makedirs(OUT,exist_ok=True)
GREEN=(11,122,85); ORANGE=(230,126,34); WHITE=(255,255,255)
def draw(size,path,pad_ratio=0.18):
    img=Image.new('RGB',(size,size),GREEN); d=ImageDraw.Draw(img)
    p=int(size*pad_ratio); w=size-2*p
    # W as bars turning into barcode
    bars=[0.55,0.9,0.4,0.75,0.3,0.65,0.45,0.85]
    bw=w/len(bars)
    for i,h in enumerate(bars):
        x=p+i*bw; d.rectangle([x,p+w*(1-h),x+bw*0.62,p+w],fill=WHITE if i<4 else ORANGE)
    img.save(path)
draw(1024,os.path.join(OUT,'icon.png'))
draw(1024,os.path.join(OUT,'adaptive-icon.png'),0.28)
draw(1242,os.path.join(OUT,'splash.png'),0.32)
print('assets regenerated in',OUT)
