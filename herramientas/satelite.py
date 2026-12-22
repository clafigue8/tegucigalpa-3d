# Recorta Sentinel-2 (10 m) sobre el área del mapa, en la misma proyección que los datos. Uso: python satelite.py CARPETA
import sys, os, math, numpy as np, rasterio
from rasterio.warp import transform
from rasterio.windows import from_bounds
from concurrent.futures import ThreadPoolExecutor
os.environ.setdefault('GDAL_DISABLE_READDIR_ON_OPEN','EMPTY_DIR')
W,S,E,N=-87.29,14.02,-87.12,14.15
B='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/16/P/DA/2026/'
FECHAS=['12/S2C_16PDA_20261221_0_L2A','10/S2B_16PDA_20261007_0_L2A','10/S2B_16PDA_20261027_0_L2A','2/S2C_16PDA_20260214_0_L2A']
nx,ny=2048,1604
lon,lat=np.meshgrid(W+(np.arange(nx)+.5)/nx*(E-W),N-(np.arange(ny)+.5)/ny*(N-S))
def lee(a):
    f,b=a
    with rasterio.open(f'{B}{f}/{b}.tif') as d:
        x,y=map(np.array,transform('EPSG:4326',d.crs,lon.ravel(),lat.ravel()))
        w=from_bounds(x.min()-50,y.min()-50,x.max()+50,y.max()+50,d.transform).round_offsets().round_lengths(); im=d.read(1,window=w).astype('f4'); t=d.window_transform(w)
    c=((x-t.c)/t.a-.5).reshape(ny,nx); r=((y-t.f)/t.e-.5).reshape(ny,nx); i=np.floor(c).astype(int); j=np.floor(r).astype(int); u,v=c-i,r-j
    return im[j,i]*(1-u)*(1-v)+im[j,i+1]*u*(1-v)+im[j+1,i]*(1-u)*v+im[j+1,i+1]*u*v
T=[(f,b) for f in FECHAS for b in('B04','B03','B02','B08')]
with ThreadPoolExecutor(8) as ex: r=list(ex.map(lee,T))
np.savez(f'{sys.argv[1]}/s2.npz',a=np.array(r,'f4').reshape(len(FECHAS),4,ny,nx))
