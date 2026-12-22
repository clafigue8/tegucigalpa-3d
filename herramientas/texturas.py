# Compone el satélite sin nubes, la máscara de árboles y las montañas lejanas. Uso: python texturas.py CRUDO DATOS
import sys, os, math, json, base64, io, urllib.request, numpy as np
from PIL import Image, ImageFilter
from concurrent.futures import ThreadPoolExecutor
raw,out=sys.argv[1:3]
a=np.load(f'{raw}/s2.npz')['a']; D,O=a[0],a[1]; F=a[3]           # 21-dic-2026, 7-oct-2026, 14-feb-2026
ref=np.median(a,0)
g=lambda m,r:np.asarray(Image.fromarray((np.clip(m,0,1)*255).astype('u1')).filter(ImageFilter.GaussianBlur(r))).astype('f4')/255
def malo(x,r):
    nube=(x[2]>1500)&(x[2]>r[2]*1.55+350); sombra=(x[3]<r[3]*.5)&(x[2]<r[2]*.8)
    m=g(((g(nube,4)>.45)|(g(sombra,5)>.55)),9)>.12
    return g(m,7)
mD,mO=malo(D,ref),malo(O,ref)
def iguala(x,y,ok): # lleva x al tono de y
    r=x.copy()
    for b in range(4): p,q=x[b][ok],y[b][ok]; r[b]=(x[b]-p.mean())/p.std()*q.std()+q.mean()
    return r
lim=(mD<.02)&(mO<.02); lim2=(mD<.02); C=lambda x:np.clip(x,1,6000)
O2=iguala(C(O),C(D),lim); F2=iguala(C(F),C(D),lim2); O2=O2*(1-mO)+F2*mO; X=np.clip(C(D)*(1-mD)+O2*mD,20,9000)
print('reemplazado por nubes',(mD>.5).mean())
ndvi=(X[3]-X[0])/(X[3]+X[0])
rgb=X[:3]/10000; L=rgb.mean(0); d=L-g(np.clip(L*2.5,0,1),1.4)/2.5; rgb=np.clip(rgb+d*.7,0.004,1)      # nitidez
enc=lambda v:np.where(v<.0031308,v*12.92,1.055*np.clip(v,1e-6,None)**(1/2.4)-.055)
Image.fromarray((np.clip(enc(rgb*2.3),0,1)*255).astype('u1').transpose(1,2,0)).save(f'{out}/satelite.jpg',quality=88)
# árboles: verdor alto y rojo oscuro
t=np.clip((ndvi-.52)/.2,0,1)*np.clip((900-X[0])/450,0,1)
Image.fromarray((t*255).astype('u1')).resize((1024,802)).save(f'{out}/verdor.jpg',quality=80)
print('arbolado',t.mean(),os.path.getsize(f'{out}/satelite.jpg')//1024,'KB',os.path.getsize(f'{out}/verdor.jpg')//1024,'KB')
Image.open(f'{out}/satelite.jpg').resize((1024,802)).save(f'{raw}/sat-mini.png')
# montañas alrededor
W,S,E,N=-87.29,14.02,-87.12,14.15; z=10; n=1024
tx=lambda lo:(lo+180)/360*n; ty=lambda la:(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n
x0,x1,y0,y1=int(tx(-87.72)),int(tx(-86.69)),int(ty(14.53)),int(ty(13.64))
def tile(p): return np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{p[0]}/{p[1]}.png').read())).convert('RGB')).astype('f4')
P=[(x,y) for y in range(y0,y1+1) for x in range(x0,x1+1)]
with ThreadPoolExecutor(8) as ex: T=list(ex.map(tile,P))
w=x1-x0+1; M=np.concatenate([np.concatenate(T[i*w:(i+1)*w],1) for i in range(y1-y0+1)],0); H=M[...,0]*256+M[...,1]+M[...,2]/256-32768
MX=math.cos(math.radians((S+N)/2))*111319.5; MY=110640.; q=240; R=45000; e=np.linspace(-R,R,q); gx,gz=np.meshgrid(e,e)
lon=(W+E)/2+gx/MX; lat=(S+N)/2-gz/MY
c=((tx(0)*0+(lon+180)/360*n-x0)*256).clip(0,H.shape[1]-1).astype(int); r=((np.vectorize(ty)(lat)-y0)*256).clip(0,H.shape[0]-1).astype(int)
json.dump(dict(n=q,radio=R,m=base64.b64encode(H[r,c].clip(0).astype('<u2').tobytes()).decode()),open(f'{out}/montanas.json','w')); print('montañas',H[r,c].min(),H[r,c].max())
