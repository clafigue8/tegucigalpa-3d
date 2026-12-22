# Tegucigalpa en 3D

Tegucigalpa y Comayagüela en 3D con datos abiertos de diciembre de 2026: imagen satelital, relieve, calles, edificios y rutas.

## Abrirla

    cd web && python3 -m http.server 8000

Luego visite http://localhost:8000. No necesita compilación. También funciona en GitHub Pages u otro alojamiento estático.

## Carpetas

- `web/`: la aplicación. `red.js` (calles y rutas), `mundo.js` (gráficos), `app.js` (interfaz), `datos/`.
- `herramientas/`: genera `web/datos/`.

## Actualizar los datos

    pip install pyarrow numpy pillow shapely rasterio
    mkdir crudo
    python herramientas/descargar.py crudo            # Overture Maps y relieve
    python herramientas/satelite.py crudo             # Sentinel-2
    python herramientas/texturas.py crudo web/datos
    python herramientas/procesar.py crudo web/datos

Cambie antes `REL` en `descargar.py`, `FECHAS` en `satelite.py`, y las fechas de `procesar.py` y del texto «Datos» en `app.js`.

## Fuentes

© colaboradores de OpenStreetMap (ODbL), Overture Maps Foundation, Microsoft, Google. Contiene datos Copernicus Sentinel modificados, 2026. Relieve: Mapzen / SRTM. Motor: three.js (MIT, ver `web/lib/three-LICENSE.txt`).
