// Layer catalogue: names, groups and the text behind each (i) button.
// Kept apart from app.js so the map code stays short and the science lives in one place.
// Legends (colours, min/max) are written by tools/prep_rasters.py into data/rasters.json.

export const RASTER_GROUPS = [
  { title: 'Analysis products', ids: ['priority_score', 'twi', 'spi', 'hand', 'runoff', 'riparian'] },
  { title: 'Input rasters', ids: ['impervious', 'landcover', 'soils', 'landslide', 'flood_class'] },
];

const DEM = 'Derived from the 2025 USGS 3DEP 10 m DEM (D8 flow routing).';

export const INFO = {
  // ---- Left panel: reference layers ----
  stops: {
    name: 'Sites of interest (AOI 1–13)',
    body: `<p>Thirteen field reconnaissance sites from the <i>Alhambra Creek Site Briefer</i>, chosen to sample headwater, valley and tidal reaches.</p>
      <p>Each popup lists the FEMA zone and the nearest predicted channel type (Pasternack / Wang et al. 2026 classification: N = natural, A = artificial). Filled markers have public access; hollow markers are on private land.</p>`,
  },
  creeks: {
    name: 'Stream network (DEM-derived)',
    body: `<p>Main stem and tributaries traced from the DEM by flow accumulation. ${DEM}</p>
      <p>In the flat downtown reach the traced line can sit a few metres off the surveyed channel used by FEMA.</p>`,
  },
  flood: {
    name: 'FEMA Special Flood Hazard Area',
    body: `<p>FEMA National Flood Hazard Layer (S_FLD_HAZ_AR, DFIRM 06013C), clipped to the watershed.</p>
      <ul><li><b>1% annual chance</b> (100-year): zones A, AE, AO. 215 ha.</li>
      <li><b>0.2% annual chance</b> (500-year): shaded zone X. About 33 ha.</li></ul>
      <p>A 1% annual chance is about a 26% chance over a 30-year mortgage.</p>`,
  },
  priority: {
    name: 'Composite Priority Score (classes)',
    body: `<p>The composite score (see <b>Composite Priority Score</b> in Map layers) split into three field classes:</p>
      <ul><li><b>Red</b>: top 10% of the watershed (score ≥ 25.3), 428 ha.</li>
      <li><b>Orange</b>: next 25% (17.6 to 25.3).</li><li><b>Green</b>: the remaining 65%.</li></ul>`,
  },

  // ---- Map layers panel: analysis products ----
  priority_score: {
    name: 'Composite Priority Score',
    body: `<p>Weighted linear combination (WLC), the most common GIS multicriteria method (Malczewski 2006). Each layer is rescaled 0–1, multiplied by its weight, summed and ×100.</p>
      <ul><li>FEMA 1% flood zone: <b>25%</b></li><li>Topographic wetness (TWI): 15%</li><li>Stream power (SPI): 15%</li>
      <li>Response reach (channel slope &lt; 3%): 15%</li><li>Riparian canopy deficit: 15%</li><li>CGS landslide zone: 15%</li></ul>
      <p>Storm runoff is left out (0%) because FEMA zones are already built from runoff. Supporting layers share weight equally, a defensible default when there is no local evidence to rank them (Dawes 1979).</p>`,
  },
  twi: {
    name: 'Topographic Wetness Index (TWI)',
    body: `<p><b>TWI = ln(a / tan β)</b>, where <i>a</i> is the upslope contributing area per unit contour width and β the local slope. ${DEM}</p>
      <p>High values mark valley floors and hollows where water collects and soils stay saturated. Field check: seeps, standing water, wetland plants.</p>`,
  },
  spi: {
    name: 'Stream Power Index (SPI)',
    body: `<p><b>SPI = a × tan β</b>, shown as log10 on channel cells only. ${DEM}</p>
      <p>A proxy for the erosive power of flowing water. Field check: scour pools, undercut banks, perched culverts.</p>`,
  },
  hand: {
    name: 'Height Above Nearest Drainage (HAND)',
    body: `<p>Vertical distance from each cell down to the channel cell it drains to. ${DEM}</p>
      <p>7.5% of the watershed is within 1.5 m of creek level and 15.5% within 5 m: low ground that floods first. Field check: low banks, overflow marks.</p>`,
  },
  runoff: {
    name: 'Storm runoff depth (SCS-CN)',
    body: `<p>NRCS TR-55 curve-number runoff for the NOAA Atlas 14 10-year, 24-hour storm (3.5–4.7 in). Curve numbers come from land cover, hydrologic soil group and impervious share.</p>
      <p>Watershed mean 2.1 in; about 2.4 in inside the flood zone. Mapped for context, weighted 0% in the composite.</p>`,
  },
  riparian: {
    name: 'Riparian canopy deficit',
    body: `<p>Share of ground <b>without</b> tree canopy within 50 m of a stream: 100 − (conifer + hardwood cover) from the ALCC fine-scale vegetation map.</p>
      <p>ALCC records canopy only in forest polygons, so downtown street trees count as 0. Field check: bare banks, sunny water, planting space.</p>`,
  },

  // ---- Map layers panel: input rasters ----
  impervious: {
    name: 'Impervious surface (%)',
    body: `<p>Share of each 10 m cell covered by buildings, paved roads and other paving, from the Contra Costa County Impervious Surfaces layer.</p>
      <p>10.8% of the watershed is sealed (plus 1.7% dirt or gravel); the 2004 county atlas estimated 15%.</p>`,
  },
  landcover: {
    name: 'Land cover (ALCC)',
    body: `<p>Alameda–Contra Costa fine-scale vegetation map (2020 imagery, LIFEFORM field) grouped into five classes.</p>
      <p>Woodland 41.7%, grassland 41.4%, built-up 14.0%.</p>`,
  },
  soils: {
    name: 'Hydrologic soil group (SSURGO)',
    body: `<p>USDA NRCS SSURGO, Web Soil Survey area CA013 (field hydgrpdcd). Dual groups such as C/D are shown as D.</p>
      <p>D 54.7%, C 43.6%, A 1.4%, B 0.4%: mostly clay-rich soils that shed rain quickly.</p>`,
  },
  landslide: {
    name: 'Landslide hazard zone (CGS)',
    body: `<p>California Geological Survey Seismic Hazard Zones for earthquake-induced landslides (Benicia, Briones Valley, Vine Hill and Walnut Creek quadrangles).</p>
      <p>43.5% of the watershed, mostly the steep southern and western hills. These zones show earthquake hazard, not every past slide.</p>`,
  },
  flood_class: {
    name: 'FEMA flood class (raster)',
    body: `<p>The FEMA flood zones rasterized to the 10 m analysis grid: this is the exact input the composite score used.</p>`,
  },

  // ---- Terrain ----
  hillshade: {
    name: 'Terrain hillshade',
    body: `<p>Shaded relief computed in the browser by MapLibre from elevation tiles (AWS Terrain Tiles, Terrarium encoding; MapTiler terrain if a key is set).</p>
      <p>Multidirectional lighting, kept soft and under roads and data so it gives a sense of the hills without competing. The mountain button on the map adds 3D terrain.</p>`,
  },
};
