# Healthy Watershed, Healthy Martinez: Alhambra Creek community map

A small web map for people who live along Alhambra Creek. It shows where the creek and its tributaries run, the FEMA flood zones, the project's composite priority map, 13 sites of interest from the site briefer, a link to the field data collection survey (Survey123), and a **Map layers** panel with the 11 analysis and input rasters (each with an (i) button explaining the method) over a MapLibre terrain hillshade.

Built with **MapLibre GL JS 6** (plain HTML, CSS and JavaScript, no build step). Data is about 1 MB in total (vector layers ~110 KB, 12 raster PNGs ~800 KB), loaded on demand.

![Overview](screenshot.png)

![Composite priority score in the Map layers panel](screenshot_layers.png)

## Files

| File | What it does |
|---|---|
| `index.html` | Page layout: full-width title bar, map stage with two floating cards (guide left, Map layers right), info dialog |
| `style.css` | Brand colours from the TEX deck, panels, markers, popups, phone layout |
| `app.js` | Everything MapLibre: basemap, terrain, layers, markers, popups, panels (about 250 lines) |
| `layers.js` | Layer catalogue: names, groups and the method text behind every (i) button |
| `icon.svg` | Page icon (creek through green hills on the meadow colour) |
| `data/` | Simplified GeoJSON, `priority.png`, `rasters/*.png` and `rasters.json` (legends + corners) |
| `tools/` | Python scripts that made `data/` from the project's v3 outputs (not needed to host) |

## Put it on GitHub Pages

1. Create a new public repository on GitHub, for example `alhambra-creek-map`.
2. Upload the contents of this folder (`index.html`, `style.css`, `app.js`, `data/`, and optionally `README.md`, `tools/`, screenshots) to the root of the repository. On github.com, **Add file > Upload files** works; drag the folder contents in.
3. Go to **Settings > Pages**. Under **Build and deployment**, pick **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
4. After a minute the site is live at `https://<your-username>.github.io/alhambra-creek-map/`.

To try it on your own computer first, run a local server in this folder (the page loads data with `fetch`, which browsers block from `file://`):

```
python -m http.server 8000
```

then open http://localhost:8000.

## Basemap choice

The default is **OpenFreeMap Positron**: a light grey, low-contrast vector style made for MapLibre. It is free, needs no API key and no sign-up, so it works on GitHub Pages straight away. A light, quiet basemap is the standard choice for a data map: the roads and labels give orientation, and the colour budget is left for the data.

Elevation for the hillshade and 3D terrain comes from **AWS Terrain Tiles** (Terrarium encoding, USGS 3DEP in the US), also free with no key.

If you have a MapTiler API key, paste it into `MAPTILER_KEY` at the top of `app.js` and the map switches to MapTiler's **Dataviz** style and MapTiler terrain, which play the same roles.

## Code walkthrough (for the interview)

**1. Map setup** (`app.js`, section 1). One `new maplibregl.Map({...})` call. It opens on the watershed's bounds, limits zoom to 10 to 17 (the data is 10 m resolution, so deeper zoom adds nothing) and keeps panning near the creek with `maxBounds`. `hash: true` puts the view in the URL so a link reopens the same spot. Controls: zoom, imperial scale bar (US audience) and "find me" for people in the field.

**2. Layer order is the visual hierarchy** (section 2). MapLibre draws layers in order, so later means on top. Every data layer is inserted with `beforeId` set to the basemap's first `symbol` (label) layer, so street and place names always stay readable above the colour fills. From bottom to top:

| Layer | Styling decision |
|---|---|
| Hillshade | Below the roads, as in MapTiler's own styles. Multidirectional light (four sun angles), low exaggeration (0.35) and warm grey shadows: relief as context, never competing with the data. |
| Mask | White, 55% opacity, over everything outside the watershed. The surroundings stay visible but quiet, so the eye lands inside. |
| Priority (image) | Green / orange / red, the same three colours as the field maps. 75% opacity zoomed out, 45% zoomed in so streets show through. `nearest` resampling keeps class edges crisp. Off by default. |
| Flood zones | One hue (blue, because it is water), two strengths: darker for the 100-year zone, lighter for the 500-year zone. Opacity fades as you zoom in. Outlines only from zoom 13, when there is room for them. |
| Analysis raster | One shared image source; choosing a layer swaps the image with `updateImage`. Opacity slider (default 80%). Colours baked into the PNG to match the project's technical maps. |
| Watershed edge | Thin, dark, dashed: a frame, not a feature. |
| Creeks | The subject of the map, so the strongest line. White casing under a blue line lifts the creek off any fill. Width grows exponentially with zoom, and the main stem is wider than the tributaries (data-driven `match` on the `kind` property). |
| Basemap labels | Stay above all data. |
| Markers | HTML elements above the canvas, so always on top. |

**3. Zoom-dependent styling.** Widths use `['interpolate', ['exponential', 1.6], ['zoom'], ...]`, so lines grow the way roads do on a basemap. Opacity uses `linear` interpolation, strong when zoomed out (reading patterns) and lighter when zoomed in (reading streets).

**4. Colour rules.** Every hue means one thing: blue is water, green / orange / red is priority, dark ink is the places to visit. Flood zones are blue rather than FEMA-deck orange so they never get confused with the priority map. Markers use shape instead of colour for access (filled = public, hollow = ask first), because all the hues are already taken.

**5. One colour field at a time** (section 4). The map opens on the Composite Priority Score (`DEFAULT_FIELD`). Flood zones, priority classes and every analysis raster are "colour fields". Two stacked fills turn into mud, and the priority score already contains the flood zone, so `setField()` shows exactly one. Toggles change `visibility` instead of removing layers, so they are instant.

**6. Map layers panel** (section 4 + `layers.js`). The list is generated from a small catalogue, so adding a layer means one entry in `layers.js` and one PNG. The active layer shows its legend (a CSS gradient for continuous ramps, swatches for classes, both from `rasters.json`) and an opacity slider bound to `raster-opacity`. Every (i) button opens one shared `<dialog>`.

**7. Controls.** Built-in `NavigationControl`, `GeolocateControl`, `TerrainControl` (3D on/off) and `ScaleControl`, plus one custom control: "More about the project", which shows the `IControl` pattern (an object with `onAdd` returning a DOM element). Popups are tracked so opening one closes the last.

**8. Layout and motion.** The title bar carries the story (title, scientific subtitle, plain description, three key numbers); the map fills the rest, with the guide and Map layers as floating cards so the map is never squeezed. The guide card slides in, the 13 markers drop onto the map one after another, and "Places to visit" is collapsed by default and slides open (CSS grid rows 0fr to 1fr, items staggered with a `--i` custom property). Animations go on an inner `.pin`, because MapLibre owns the marker element's own transform. All motion is switched off for visitors who ask for reduced motion.

**9. Sites of interest** (section 3). One loop over `stops.geojson` makes, for each stop, a numbered `Marker`, its `Popup`, and a matching button in the panel that calls `flyTo` and opens the same popup when the move ends.

**10. Data prep** (`tools/prep_data.py`, `tools/prep_rasters.py`). GitHub Pages serves static files, so every byte is a wait. Geometry is simplified by 3 to 10 m (invisible at these zooms), coordinates rounded to 5 decimals (about 1 m), and only the fields the popups use are kept. The priority classes ship as a 100 KB PNG reprojected to Web Mercator rather than as polygons of 10 m cells, which would be several MB. Each analysis GeoTIFF is coloured, reprojected to Web Mercator with nearest-neighbour resampling and saved as a 64-colour PNG (5 to 170 KB each).

## Data sources

- Watershed boundary and creek lines: traced from the 2025 USGS 10 m DEM (project v3).
- Flood zones: FEMA National Flood Hazard Layer, DFIRM 06013C.
- Priority: project composite (FEMA 25%; wetness, stream power, flat reaches, missing creek-side trees and landslide terrain 15% each). Red is the top 10% (score 25.3 or more), orange the next 25%.
- Analysis rasters: project v3 (FEMA 25 run) GeoTIFFs on the 10 m grid: TWI, SPI, HAND, SCS-CN runoff, riparian canopy deficit, impervious %, ALCC land cover, SSURGO soil group, CGS landslide zone, FEMA flood class.
- Terrain: AWS Terrain Tiles.
- Places to visit: the 13 areas of interest in the Alhambra Creek Site Briefer. The flood zone and creek type in each popup are the briefer's notes for that site.

## Known limits

- The creek lines were traced from the elevation model, so in places they sit a few metres off the FEMA flood zones, which were drawn from surveyed channels.
- Several places to visit are on private land. Popups say so; ask before entering.
