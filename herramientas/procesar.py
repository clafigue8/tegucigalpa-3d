# Convierte lo descargado en los JSON que lee la web. Uso: python procesar.py CARPETA_ORIGEN CARPETA_DATOS
import sys, json, math, base64, re, unicodedata, collections
import numpy as np, shapely, pyarrow.parquet as pq
from shapely import wkb
from PIL import Image
raw,out=sys.argv[1:3]
W,S,E,N=-87.29,14.02,-87.12,14.15
U=0.3                                   # metros por unidad entera
MX=math.cos(math.radians((S+N)/2))*111319.5; MY=110640.0
AX,AY=(E-W)*MX,(N-S)*MY
R=lambda k:pq.read_table(f"{raw}/{k}.parquet").to_pylist()
nm=lambda r:((r['names'] or {}).get('primary') or '').strip()
xy=lambda a:np.c_[(a[:,0]-W)*MX,(N-a[:,1])*MY]
geom=lambda r:shapely.transform(wkb.loads(r['geometry']),xy)
def save(n,o):
    s=json.dumps(o,ensure_ascii=False,separators=(',',':')); open(f"{out}/{n}.json","w").write(s); print(n,len(s)//1024,"KB",flush=True)
def rows(n,a):
    s="[\n"+",\n".join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in a)+"\n]"; open(f"{out}/{n}.json","w").write(s); print(n,len(a),len(s)//1024,"KB",flush=True)
b64=lambda a:base64.b64encode(a.tobytes()).decode()

# --- relieve
xs=range(2109,2114); ys=range(3770,3774)
im=np.concatenate([np.concatenate([np.asarray(Image.open(f"{raw}/t_{x}_{y}.png").convert("RGB")).astype(float) for x in xs],1) for y in ys],0)
el=im[...,0]*256+im[...,1]+im[...,2]/256-32768
k=np.exp(-np.arange(-4,5)**2/(2*1.4**2)); k/=k.sum()
for ax in(0,1): el=np.apply_along_axis(lambda v:np.convolve(np.pad(v,4,mode='edge'),k,'valid'),ax,el)
nx,ny=int(AX/30),int(AY/30); cx,cy=AX/nx,AY/ny
def px(lon,lat):
    return (lon+180)/360*8192*256-2109*256-.5,(1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*8192*256-3770*256-.5
gx,gy=np.meshgrid(np.arange(nx+1)*cx,np.arange(ny+1)*cy)
fx,fy=px(W+gx/MX,N-gy/MY); i=np.floor(fx).astype(int).clip(0,el.shape[1]-2); j=np.floor(fy).astype(int).clip(0,el.shape[0]-2); u,v=fx-i,fy-j
H=el[j,i]*(1-u)*(1-v)+el[j,i+1]*u*(1-v)+el[j+1,i]*(1-u)*v+el[j+1,i+1]*u*v
H=np.round(H*10)/10
def ground(x,y):
    i=min(max(int(x/cx),0),nx-1); j=min(max(int(y/cy),0),ny-1); u=x/cx-i; v=y/cy-j
    a,b,c,d=H[j,i],H[j,i+1],H[j+1,i],H[j+1,i+1]
    return a+u*(b-a)+v*(c-a) if u+v<=1 else d+(1-u)*(c-d)+(1-v)*(b-d)
save("relieve",dict(nx=nx,ny=ny,ancho=round(AX,2),alto=round(AY,2),min=float(H.min()),max=float(H.max()),oeste=W,sur=S,este=E,norte=N,dm=b64((H*10).astype('<u2'))))

# --- vias
CL=["trunk","primary","secondary","tertiary","unclassified","residential","living_street","service","pedestrian","footway","steps","path","track"]
SU={"paved":1,"unpaved":2,"dirt":3,"gravel":4,"paving_stones":5}
names=[""]; ni={"":0}; nodes={}; segs=[]
for r in R("seg"):
    if r['subtype']!='road': continue
    fl=[(f['between'] or [0,1],v) for f in(r['road_flags'] or []) for v in f['values']]
    if any(v=='is_tunnel' and b[1]-b[0]>.9 for b,v in fl): continue
    p=shapely.get_coordinates(geom(r)); d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; L=d[-1]
    if L<1: continue
    br=[(b[0]*L,b[1]*L) for b,v in fl if v=='is_bridge']
    cut=list(d)
    for a,b in br: cut+=list(np.linspace(a,b,max(2,int((b-a)/9)+1)))
    cc=[(c['at']*L,c['connector_id']) for c in r['connectors']]
    if br: cut+= [c for c,_ in cc]
    cut=np.unique(np.round(cut,2)); q=np.c_[np.interp(cut,d,p[:,0]),np.interp(cut,d,p[:,1])]
    ok=(q[:,0]>0)&(q[:,0]<AX)&(q[:,1]>0)&(q[:,1]<AY)
    if not ok.any(): continue
    if not ok.all():
        a=int(np.argmax(ok)); b=a
        while b<len(ok) and ok[b]: b+=1
        q=q[a:b]; cut=cut[a:b]
        if len(q)<2: continue
        cc=[c for c in cc if cut[0]-.5<=c[0]<=cut[-1]+.5]
    c={}
    for at,i_ in cc: c[int(np.argmin(abs(cut-at)))]=nodes.setdefault(i_,len(nodes))
    ow=0
    for a in r['access_restrictions'] or []:
        w=a['when'] or {}
        if a['access_type']=='denied' and w.get('heading') and not w.get('mode') and not w.get('using') : ow=1 if w['heading']=='backward' else 2
    n=nm(r)
    if n not in ni: ni[n]=len(names); names.append(n)
    cl=r['class'] if r['class'] in CL else 'unclassified'
    sp=next((s['max_speed']['value'] for s in r['speed_limits'] or [] if s['max_speed']),0)
    su=next((SU.get(s['value'],0) for s in r['road_surface'] or []),0)
    t=max(s['update_time'] or '' for s in r['sources']); src=next((s['record_id'] for s in r['sources'] if (s['record_id'] or '').startswith('w')),'')
    lv=max([l['value'] for l in r['level_rules'] or []]+[0]); lo=min([l['value'] for l in r['level_rules'] or []]+[0])
    segs.append(dict(n=ni[n],c=CL.index(cl),ow=ow,link=int(any(v=='is_link' for _,v in fl)),sp=sp,su=su,t=int(t[2:4]+t[5:7]) if t else 0,w=int(re.sub(r'@.*','',src)[1:] or 0),q=q,s=cut,br=br,cn=c,lv=lv))
# puentes: suben solo si cruzan sobre otra via
ln=[shapely.LineString(s['q']) for s in segs]; tree=shapely.STRtree(ln); touch=collections.defaultdict(list)
isbr=lambda s,x:any(a-.5<=x<=b+.5 for a,b in s['br'])
for s in segs:
    for i_,nd in s['cn'].items(): touch[nd].append(isbr(s,s['s'][i_]))
nb=0; over={}
for a,s in enumerate(segs):
    for k_,(b0,b1) in enumerate(s['br']):
        m=(s['s']>=b0-.05)&(s['s']<=b1+.05)
        if m.sum()<2: continue
        g=shapely.LineString(s['q'][m]); mine=set(s['cn'].values())
        over[a,k_]=any(b!=a and segs[b]['c']<8 and segs[b]['lv']<max(1,s['lv']) and not mine&set(segs[b]['cn'].values()) for b in tree.query(g,'crosses'))
# un puente partido en tramos comparte altura
for _ in range(6):
    hot={nd for (a,k_),o in over.items() if o for i_,nd in segs[a]['cn'].items() if segs[a]['br'][k_][0]-.5<=segs[a]['s'][i_]<=segs[a]['br'][k_][1]+.5 and all(touch[nd])}
    for (a,k_) in over:
        if any(nd in hot for nd in segs[a]['cn'].values()): over[a,k_]=True
recs=[]
for a,s in enumerate(segs):
    dk=np.zeros(len(s['q']))
    for k_,(b0,b1) in enumerate(s['br']):
        idx=np.where((s['s']>=b0-.05)&(s['s']<=b1+.05))[0]
        if len(idx)<2: continue
        nb+=1; L=b1-b0; g0,g1=ground(*s['q'][idx[0]]),ground(*s['q'][idx[-1]])
        full=[i_ in s['cn'] and all(touch[s['cn'][i_]]) and len(touch[s['cn'][i_]])>1 for i_ in(idx[0],idx[-1])]
        top=5.8 if over[a,k_] else .3
        if not any(full): top=min(top,.13*L)
        for i_ in idx:
            t=(s['s'][i_]-b0)/L; ramp=max(8,min(45,L*.4)); e=1
            if not full[0]: e=min(e,t*L/ramp)
            if not full[1]: e=min(e,(1-t)*L/ramp)
            e=max(0,e); e=e*e*(3-2*e); gr=ground(*s['q'][i_])
            dk[i_]=max(gr,g0+(g1-g0)*t)+top*e
    Q=np.round(s['q']/U).astype(int); D=np.diff(Q,axis=0,prepend=0)
    # [nombre, clase, sentido, enlace, velocidad, superficie, AAMM, id OSM, [vertice,nodo,...], [dx,dy,...], alturas de puente en dm]
    e=[s['n'],s['c'],s['ow'],s['link'],s['sp'],s['su'],s['t'],s['w'],[v for kv in sorted(s['cn'].items()) for v in kv],D.ravel().tolist()]
    if dk.any(): e.append(np.round(dk*10).astype(int).tolist())
    recs.append(e)
rows("vias",recs); save("nombres",names)
km=sum(l.length for l in ln)/1000; km_v=sum(l.length for l,s in zip(ln,segs) if s['c']<8)/1000
print("km",km,km_v,"puentes",nb,"sobre via",sum(over.values()))

# --- edificios
B=R("bld"); G=shapely.transform(shapely.from_wkb([r['geometry'] for r in B]),xy); ar=shapely.area(G); ce=shapely.get_coordinates(shapely.centroid(G))
ch=shapely.get_coordinates; ob=shapely.oriented_envelope(G)
rect=[]; poly=[]; rng=np.random.default_rng(504); rnd=rng.random((len(B),3)); top=[]
for r,g,a,c,o,z in zip(B,G,ar,ce,ob,rnd):
    if a<12 or r['is_underground'] or not(0<c[0]<AX and 0<c[1]<AY) or o.geom_type!='Polygon': continue
    fl,h=r['num_floors'],r['height']; kn=1
    if fl and h and h/fl>6: h=None
    if h is None and fl: h=fl*3.2
    if h is None:
        kn=0; f=1 if a<55 else 1+(z[0]<.42) if a<220 else 2+(z[0]<.35) if a<700 else 2+int(z[0]*2.6) if a<2500 else 2+(z[0]<.4)
        if r['class'] in('warehouse','industrial','shed','garage','hangar','roof'): f=1.8 if a>200 else 1
        h=f*3+z[1]*.8
    q=ch(o)[:4]; e1,e2=q[1]-q[0],q[2]-q[1]; l1,l2=np.hypot(*e1),np.hypot(*e2)
    if l1<l2: e1,l1,l2=e2,l2,l1
    ra=a/(l1*l2)
    if h>28: top.append((round(h),nm(r)))
    if (ra<.8 and a>220) or (g.geom_type=='Polygon' and len(g.interiors) and a>250) or (ra<.93 and a>900) or (kn and h>22 and ra<.97):
        p=g if g.geom_type=='Polygon' else max(g.geoms,key=lambda t:t.area)
        an_=[np.round(ch(shapely.simplify(e,.6))/U).astype(int)[:-1] for e in [p.exterior,*[i for i in p.interiors if shapely.Polygon(i).area>40]]]
        # [altura en dm, conocida, [contorno], [patio], ...] con coordenadas delta
        if len(an_[0])>=3 and an_[0].min()>=0: poly.append([round(h*10),kn]+[np.diff(e,axis=0,prepend=0).ravel().tolist() for e in an_ if len(e)>=3]); continue
    f=math.sqrt(ra); an=math.atan2(e1[1],e1[0])%math.pi
    rect.append((int(c[0]/U),int(c[1]/U),min(65535,int(l1*f*10)),min(65535,int(l2*f*10)),int(an/math.pi*65535),int(h*10)*2+kn))
rect=np.array(rect,'<u2'); print("rect",len(rect),"poly",len(poly),"altura conocida",int((rect[:,5]&1).sum())+sum(p[1] for p in poly)); print(sorted(top,reverse=True)[:14])
save("edificios",dict(n=len(rect),d=b64(rect))); rows("edificios-forma",poly)

ch=shapely.get_coordinates
# --- colonias y lugares
key=lambda s:re.sub(r'^(barrio|colonia|residencial) ','',''.join(c for c in unicodedata.normalize('NFD',s.lower()) if unicodedata.category(c)!='Mn')).strip()
L=[]; seen=collections.defaultdict(list)
def put(n,g,x,y,rad):
    if not n or len(n)>60 or not(0<x<AX and 0<y<AY): return
    if any(math.hypot(x-a,y-b)<rad for a,b in seen[key(n)]): return
    seen[key(n)].append((x,y)); L.append([n,g,round(x),round(y)])
for r in sorted(R("div"),key=lambda r:r['subtype']!='macrohood'):
    if r['subtype'] in('county',): continue
    c=ch(geom(r))[0]; put(nm(r),'colonia',*c,900)
GR={'comida':'restaurant casual_eatery cafe coffee_shop fast_food_restaurant bakery bar food_and_drink pizza_restaurant',
'salud':'hospital pharmacy_and_drug_store outpatient_care_facility emergency_room',
'educación':'college_university place_of_learning specialty_school school high_school elementary_school library',
'compras':'shopping_mall warehouse_club_store convenience_store grocery_store supermarket department_store food_and_beverage_store',
'hotel':'hotel lodging hostel resort','gobierno':'government_office community_and_government police_station fire_station post_office embassy courthouse',
'cultura':'museum historic_site monument arts_and_entertainment theatre performing_arts_venue movie_theater stadium_arena art_gallery landmark_and_historical_building',
'parque':'park national_park zoo plaza sport_or_fitness_facility','iglesia':'christian_place_of_worship place_of_worship',
'servicios':'bank_or_credit_union gas_station airport bus_station'}
g2={c:g for g,v in GR.items() for c in v.split()}
for r in sorted(R("poi"),key=lambda r:-r['confidence']):
    g=g2.get(r['basic_category'])
    if not g or r['confidence']<.6 or r['operating_status'] in('permanently_closed','temporarily_closed'): continue
    n=nm(r)
    if r['basic_category']=='historic_site' and re.match(r'(col|res|barrio|lomas|colonia|aldea|villa)\b',n,re.I): continue
    c=ch(geom(r))[0]; put(n,g,*c,250)
rows("lugares",L); print(collections.Counter(l[1] for l in L))
u=[s['t'] for s in segs]
save("resumen",dict(tramos=len(segs),km=round(km),km_vehiculos=round(km_v),edificios=len(rect)+len(poly),alturas_reales=int((rect[:,5]&1).sum())+sum(p[1] for p in poly),editados2026=sum(t//100==26 for t in u),publicado="2026-12-16",osm="2026-12-05",ultima=max(u),clases=CL))
