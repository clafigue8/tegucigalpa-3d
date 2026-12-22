# Descarga las capas de Overture Maps y el relieve para Tegucigalpa. Uso: python descargar.py CARPETA
import sys, os, math, urllib.request
import pyarrow.dataset as ds, pyarrow.parquet as pq, pyarrow.compute as pc
from pyarrow import fs
REL="2026-12-16.0"; W,S,E,N=-87.29,14.02,-87.12,14.15
out=sys.argv[1]
ca=os.environ.get("SSL_CERT_FILE") or os.environ.get("AWS_CA_BUNDLE")
kw=dict(anonymous=True,region="us-west-2")
if os.environ.get("HTTPS_PROXY"): kw["proxy_options"]=os.environ["HTTPS_PROXY"]
if ca: kw["tls_ca_file_path"]=ca
s3=fs.S3FileSystem(**kw)
Q={
"seg":("transportation","segment"),"bld":("buildings","building"),"poi":("places","place"),
"div":("divisions","division"),"wat":("base","water"),"use":("base","land_use"),"inf":("base","infrastructure"),"cov":("base","land_cover"),"lnd":("base","land")}
b=lambda f:pc.field("bbox",f)
flt=(b("xmin")<E)&(b("xmax")>W)&(b("ymin")<N)&(b("ymax")>S)
for k,(t,ty) in Q.items():
    if os.path.exists(f"{out}/{k}.parquet"): continue
    d=ds.dataset(f"overturemaps-us-west-2/release/{REL}/theme={t}/type={ty}/",filesystem=s3)
    tb=d.to_table(filter=flt); pq.write_table(tb,f"{out}/{k}.parquet"); print(k,tb.num_rows,tb.column_names,flush=True)
z=13
tx=lambda lo:int((lo+180)/360*2**z)
ty=lambda la:int((1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*2**z)
for x in range(tx(W),tx(E)+1):
    for y in range(ty(N),ty(S)+1):
        if not os.path.exists(f"{out}/t_{x}_{y}.png"): urllib.request.urlretrieve(f"https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png",f"{out}/t_{x}_{y}.png")
