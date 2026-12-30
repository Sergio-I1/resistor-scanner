# Draws a made-up "photo" of a resistor on paper, for testing the screens without a camera.
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
HEX={'black':(28,28,28),'brown':(110,62,30),'red':(200,36,30),'orange':(235,120,30),'yellow':(238,205,40),'green':(40,140,70),'blue':(40,80,200),'violet':(128,60,180),'grey':(135,138,142),'white':(240,240,235),'gold':(176,140,60),'silver':(190,192,196)}
def render(bands, out, W=1600, H=1200, L=640, seed=1, angle=0, tan=(214,180,134)):
    rng=np.random.default_rng(seed); S=2
    img=Image.new('RGB',(W*S,H*S),(236,234,228)); d=ImageDraw.Draw(img)
    cx,cy=W*S//2,H*S//2; l=L*S; r=int(l*0.17); cap=int(l*0.2); rc=int(r*1.18)
    # shadow
    sh=Image.new('L',(W*S,H*S),0); ds=ImageDraw.Draw(sh); ds.rounded_rectangle([cx-l//2+10,cy-r+34,cx+l//2+10,cy+r+44],radius=r,fill=110); sh=sh.filter(ImageFilter.GaussianBlur(26))
    img=Image.composite(Image.new('RGB',img.size,(150,148,144)),img,sh); d=ImageDraw.Draw(img)
    d.line([cx-l*1.4,cy,cx+l*1.4,cy],fill=(168,170,174),width=int(r*0.16)); d.line([cx-l*1.4,cy-4,cx+l*1.4,cy-4],fill=(214,216,220),width=4)
    body=Image.new('RGB',img.size,tan); db=ImageDraw.Draw(body); mask=Image.new('L',img.size,0); dm=ImageDraw.Draw(mask)
    dm.rounded_rectangle([cx-l//2+cap//2,cy-r,cx+l//2-cap//2,cy+r],radius=r//3,fill=255)
    dm.rounded_rectangle([cx-l//2,cy-rc,cx-l//2+cap,cy+rc],radius=rc*2//3,fill=255); dm.rounded_rectangle([cx+l//2-cap,cy-rc,cx+l//2,cy+rc],radius=rc*2//3,fill=255)
    n=len(bands); bw=int(l*0.058)
    xs=[0.14,0.31,0.46,0.86] if n==4 else [0.13,0.28,0.41,0.54,0.87] if n==5 else [0.14,0.32,0.5][:n]
    for b,x in zip(bands,xs):
        X=cx-l//2+int(l*x); db.rectangle([X-bw//2,cy-rc-4,X+bw//2,cy+rc+4],fill=HEX[b])
    # cylinder shading
    yy=np.linspace(-1,1,2*rc+1); shade=(0.62+0.5*np.sqrt(np.clip(1-yy**2,0,1))-0.18*yy); spec=np.exp(-((yy+0.45)/0.09)**2)*0.55
    arr=np.asarray(body).astype(float); rows=slice(cy-rc,cy+rc+1)
    arr[rows]=np.clip(arr[rows]*shade[:,None,None]+255*spec[:,None,None]*0.6,0,255)
    body=Image.fromarray(arr.astype('uint8')); img.paste(body,(0,0),mask.filter(ImageFilter.GaussianBlur(1.5)))
    if angle: img=img.rotate(angle,resample=Image.BICUBIC,fillcolor=(236,234,228))
    img=img.resize((W,H),Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.1))
    a=np.asarray(img).astype(float); y,x=np.mgrid[0:H,0:W]; vig=1-0.16*(((x-W/2)/W)**2+((y-H/2)/H)**2)*4
    a=a*vig[...,None]*np.array([1.0,0.985,0.95])+rng.normal(0,2.6,a.shape)
    Image.fromarray(np.clip(a,0,255).astype('uint8')).save(out,quality=90)
if __name__=='__main__':
    render(sys.argv[2].split('-'),sys.argv[1],angle=float(sys.argv[3]) if len(sys.argv)>3 else 0, seed=len(sys.argv[2]))
