"""Turn the project's GeoTIFFs (03_rasters_geotiff/) into coloured, transparent PNGs
for the "Map layers" panel, plus data/rasters.json with each layer's legend.

python tools/prep_rasters.py <folder with ALH-v3F25_RAS_*.tif>

Why PNGs and not the GeoTIFFs? Browsers cannot draw GeoTIFFs without an extra
library, and a coloured PNG of a 10 m grid is 30-300 KB. Colours are baked in
here, so the map only sets opacity. Colour ramps match the project's technical maps.
"""
import json, sys, pathlib
import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.warp import calculate_default_transform, reproject, Resampling, transform_bounds
from matplotlib import colormaps
from matplotlib.colors import to_hex, to_rgb, LinearSegmentedColormap
from scipy import ndimage as ndi
from PIL import Image
import geopandas as gpd

SRC = pathlib.Path(sys.argv[1])
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "rasters"
OUT.mkdir(parents=True, exist_ok=True)

PRIORITY = LinearSegmentedColormap.from_list("p", ["#f7f3d9", "#f2d28a", "#e9a86a", "#d47d5c", "#b94a42"])

# id, file, kind, settings. "ramp" = continuous (cmap, vmin, vmax, unit, low/high words)
# "classes" = categories {value: (colour, label)}
LAYERS = [
    ("priority_score", "01_composite_priority", "ramp", dict(cmap=PRIORITY, vmin=0, vmax=50, unit="", low="Low", high="High", ticks=[0, 10, 20, 30, 40, "50+"])),
    ("twi", "11_twi", "ramp", dict(cmap="YlGnBu", p=(2, 99), unit="", low="Dry ridges", high="Wettest")),
    ("spi", "10_spi", "ramp", dict(cmap="inferno_r", p=(2, 99), log=True, channel=True, unit="log10", low="Gentle", high="Strongest")),
    ("hand", "03_hand_m", "ramp", dict(cmap="Spectral", vmin=0, vmax=15, unit="m", low="Creek level", high="15 m+")),
    ("runoff", "08_runoff_depth_in", "ramp", dict(cmap="Blues", vmin=0, vmax=4, unit="in", low="Soaks in", high="Runs off")),
    ("riparian", "07_riparian_deficit", "ramp", dict(cmap="PiYG_r", vmin=0, vmax=100, unit="%", low="Fully wooded", high="No trees", widen=1)),
    ("impervious", "04_impervious_pct", "ramp", dict(cmap="Purples", vmin=0, vmax=100, unit="%", low="None", high="Fully paved", zero_clear=True)),
    ("landcover", "05_landcover5", "classes", {1: ("#9e9e9e", "Built-up / bare"), 2: ("#e8e29a", "Grassland / farmland"),
        3: ("#d08c3a", "Shrub / chaparral"), 4: ("#2f6b3a", "Woodland / forest"), 5: ("#5aa9e6", "Water / wetland")}),
    ("soils", "09_soil_group", "classes", {1: ("#1a9641", "A: drains fast"), 2: ("#a6d96a", "B: moderate"),
        3: ("#fdae61", "C: slow"), 4: ("#d7191c", "D: very slow (clay)")}),
    ("landslide", "06_landslide_class", "classes", {2: ("#7f5a2e", "Inside CGS landslide zone")}),
    ("flood_class", "02_flood_class", "classes", {1: ("#fdae61", "0.2% annual chance (500-yr)"), 2: ("#2166ac", "1% annual chance (100-yr)")}),
]

creeks = gpd.read_file(ROOT / "data" / "creeks.geojson")
meta, bounds = {}, None
for lid, stem, kind, s in LAYERS:
    with rasterio.open(SRC / f"ALH-v3F25_RAS_{stem}.tif") as r:
        a = r.read(1, masked=True).astype("float64")
        valid = ~np.ma.getmaskarray(a)
        v = a.filled(np.nan)
        if kind == "ramp":
            if s.get("log"): v = np.log10(np.clip(v, 1e-3, None))
            if s.get("channel"):  # stream power only means something in channels: keep cells on the creek lines
                ch = rasterize(((g, 1) for g in creeks.to_crs(r.crs).geometry), out_shape=v.shape, transform=r.transform)
                valid &= ndi.binary_dilation(ch.astype(bool), iterations=1)
            if s.get("widen"):  # thin creek-side band: widen by 1 cell so it reads at overview zooms
                grow = ndi.grey_dilation(np.nan_to_num(v, nan=-1), size=3)
                fill = ~valid & (grow >= 0); v[fill] = grow[fill]; valid |= fill
            if s.get("zero_clear"): valid &= v > 0
            vmin, vmax = (s["vmin"], s["vmax"]) if "vmin" in s else np.nanpercentile(v[valid], s["p"])
            cmap = colormaps[s["cmap"]] if isinstance(s["cmap"], str) else s["cmap"]
            rgba = (cmap(np.clip((np.nan_to_num(v) - vmin) / (vmax - vmin), 0, 1)) * 255).astype("uint8")
            rgba[..., 3] = np.where(valid, 255, 0)
            legend = {"type": "ramp", "colors": [to_hex(cmap(x)) for x in np.linspace(0, 1, 6)],
                      "min": round(float(vmin), 1), "max": round(float(vmax), 1), "unit": s["unit"],
                      "low": s["low"], "high": s["high"]}
            if "ticks" in s: legend["ticks"] = s["ticks"]
        else:
            rgba = np.zeros(v.shape + (4,), "uint8")
            for k, (col, _) in s.items():
                rgba[valid & (v == k)] = [int(c * 255) for c in to_rgb(col)] + [255]
            legend = {"type": "classes", "items": [[c, l] for c, l in s.values()]}
        # reproject each RGBA band to Web Mercator (nearest: never invent new colours)
        dst = "EPSG:3857"
        tr, w, h = calculate_default_transform(r.crs, dst, r.width, r.height, *r.bounds)
        out = np.zeros((4, h, w), "uint8")
        for b in range(4):
            reproject(rgba[..., b], out[b], src_transform=r.transform, src_crs=r.crs, dst_transform=tr,
                      dst_crs=dst, resampling=Resampling.nearest)
        bounds = transform_bounds(dst, 4326, tr.c, tr.f + tr.e * h, tr.c + tr.a * w, tr.f)
    p = OUT / f"{lid}.png"
    im = Image.fromarray(np.moveaxis(out, 0, -1))
    # 64-colour palette: 3-5x smaller files, no visible difference on a smooth ramp
    im.quantize(64, method=Image.Quantize.FASTOCTREE).save(p, optimize=True)
    meta[lid] = {"url": f"data/rasters/{lid}.png", "legend": legend}
    print(f"{lid}: {p.stat().st_size // 1024} KB")

w_, s_, e_, n_ = bounds
(ROOT / "data" / "rasters.json").write_text(json.dumps(
    {"coordinates": [[w_, n_], [e_, n_], [e_, s_], [w_, s_]], "layers": meta}, indent=1))
