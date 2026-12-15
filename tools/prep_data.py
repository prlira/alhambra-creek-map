"""Build the small, web-ready layers in ../data/ from the project's v3 outputs.

Run once (python tools/prep_data.py <path-to-alhambra_watershed_v3>).
The web page itself never runs Python: it only reads the files this writes.

Why pre-process at all? GitHub Pages serves static files, so every byte the
browser downloads is a byte the visitor waits for. We simplify geometry
(~5-10 m tolerance, invisible at the zooms we allow), round coordinates to
5 decimals (~1 m), and keep only the attributes the popups use.
"""
import json, sys, pathlib
import numpy as np
import pandas as pd
import geopandas as gpd
import rasterio
from rasterio.warp import calculate_default_transform, reproject, Resampling, transform_bounds
from PIL import Image

SRC = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(__file__).resolve().parent.parent / "data"
OUT.mkdir(exist_ok=True)
UTM = 26910  # metric CRS so simplify tolerances are in metres


def save(gdf, name, tol_m):
    g = gdf.to_crs(UTM)
    g["geometry"] = g.geometry.simplify(tol_m, preserve_topology=True)
    g = g[~g.geometry.is_empty].to_crs(4326)
    gj = json.loads(g.to_json(drop_id=True))
    def rnd(c):
        return [rnd(x) for x in c] if isinstance(c[0], (list, tuple)) else [round(c[0], 5), round(c[1], 5)]
    for f in gj["features"]:
        f["geometry"]["coordinates"] = rnd(f["geometry"]["coordinates"])
    p = OUT / name
    p.write_text(json.dumps(gj, separators=(",", ":")))
    print(f"{name}: {len(g)} features, {p.stat().st_size/1024:.0f} KB")


# 1. Watershed boundary
save(gpd.read_file(SRC / "colab_inputs/alhambra_watershed_boundary.geojson"), "watershed.geojson", 10)

# 2. Creeks: main stem + tributaries in one file, told apart by `kind`
main = gpd.read_file(SRC / "colab_inputs/alhambra_creek.geojson")[["geometry"]].assign(kind="main")
trib = gpd.read_file(SRC / "colab_inputs/alhambra_tributaries.geojson")[["geometry"]].assign(kind="tributary")
# tributaries first so the main stem is drawn on top within the same layer
save(gpd.GeoDataFrame(pd.concat([trib, main]), crs=4326), "creeks.geojson", 5)

# 3. FEMA flood zones: keep only the 100-yr and 500-yr areas, dissolved to 2 shapes
fema = gpd.read_file(SRC / "databasin/upload_ready/fema_flood_zones_wgs84_shp.zip")
fema = fema[fema["PLAIN"].str.contains("100|500")].copy()
fema["zone"] = np.where(fema["PLAIN"].str.contains("100"), "100-year", "500-year")
save(fema.dissolve("zone").reset_index()[["zone", "geometry"]], "flood.geojson", 3)

# 4. Composite priority (FEMA 25 weights) -> 3 colour classes -> transparent PNG
#    A raster image is far lighter than polygonising 10 m cells into vectors.
with rasterio.open(SRC / "outputs_fema25/composite_priority.tif") as r:
    a = r.read(1, masked=True)
    v = a.compressed()
    red, orange = np.percentile(v, 90), np.percentile(v, 65)  # top 10 %, next 25 %
    cls = np.zeros(a.shape, "uint8")
    cls[~a.mask] = 1
    cls[(~a.mask) & (a.data >= orange)] = 2
    cls[(~a.mask) & (a.data >= red)] = 3
    # Reproject to Web Mercator so the image lines up with the basemap tiles
    dst_crs = "EPSG:3857"
    tr, w, h = calculate_default_transform(r.crs, dst_crs, r.width, r.height, *r.bounds)
    out = np.zeros((h, w), "uint8")
    reproject(cls, out, src_transform=r.transform, src_crs=r.crs, dst_transform=tr,
              dst_crs=dst_crs, resampling=Resampling.nearest, src_nodata=0, dst_nodata=0)
    west, south, east, north = transform_bounds(dst_crs, 4326, tr.c, tr.f + tr.e * h, tr.c + tr.a * w, tr.f)
# Same green / orange / red as the TEX field maps; alpha is set in the map style
pal = {1: (62, 125, 79), 2: (212, 146, 42), 3: (185, 74, 66)}
rgba = np.zeros((h, w, 4), "uint8")
for k, c in pal.items():
    rgba[out == k] = (*c, 255)
Image.fromarray(rgba).save(OUT / "priority.png", optimize=True)
meta = {"coordinates": [[west, north], [east, north], [east, south], [west, south]],
        "red_min": round(float(red), 1), "orange_min": round(float(orange), 1)}
(OUT.parent / "tools" / "priority_bounds.json").write_text(json.dumps(meta, indent=1))
# Paste meta["coordinates"] into the priority image source in app.js
print("priority.png", (OUT / "priority.png").stat().st_size // 1024, "KB", meta)
