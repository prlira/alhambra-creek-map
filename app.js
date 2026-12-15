// Alhambra Creek community map, built on MapLibre GL JS.
// Read top to bottom: config -> map + controls -> layers (drawn bottom to top) -> markers -> panels.
import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { INFO, RASTER_GROUPS } from './layers.js';

// ---------------------------------------------------------------------------
// 1. Basemap and terrain
// A data map needs a quiet basemap: "the best map is the one you barely notice".
// OpenFreeMap "Positron" is a light grey vector style made for MapLibre: free,
// no API key, OpenStreetMap data, so it works on GitHub Pages as is.
// Elevation for hillshade / 3D comes from AWS Terrain Tiles (also free, no key).
// With a MapTiler key, both switch to MapTiler (Dataviz style + terrain-rgb).
// ---------------------------------------------------------------------------
const MAPTILER_KEY = '';
const BASEMAP = MAPTILER_KEY
  ? `https://api.maptiler.com/maps/dataviz/style.json?key=${MAPTILER_KEY}`
  : 'https://tiles.openfreemap.org/styles/positron';
const DEM = MAPTILER_KEY
  ? { type: 'raster-dem', url: `https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=${MAPTILER_KEY}` }
  : { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 14,
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      attribution: 'Terrain: AWS Terrain Tiles (USGS 3DEP)' };

const C = { ink: '#1d2a33', water: '#1f6fb2', flood100: '#1f6fb2', flood500: '#4f9bd9' };
const PROJECT_URL = 'https://thrivingearthexchange.org/project/martinez-ca/';
const SURVEY_URL = 'https://survey123.arcgis.com/share/5100e6107e1a429aae827a84fad75c22';
const DEFAULT_FIELD = 'priority_score'; // first view: the composite priority index

const map = new maplibregl.Map({
  container: 'map',
  style: BASEMAP,
  bounds: [[-122.1956, 37.9366], [-122.1008, 38.0285]],
  // Leave room for the two floating cards (guide left, Map layers right) on wide screens.
  fitBoundsOptions: { padding: innerWidth > 720 ? { top: 20, bottom: 20, left: 340, right: 320 } : 20 },
  minZoom: 10,                       // below this the watershed is a speck
  maxZoom: 17,                       // data is 10 m resolution; deeper zoom adds nothing
  maxBounds: [[-122.40, 37.82], [-121.90, 38.15]], // keep people near the creek
  maxPitch: 70,
  hash: true,                        // URL keeps the view, so a link opens the same spot
  attributionControl: { compact: true, customAttribution: 'FEMA NFHL · CGS · USDA NRCS · Thriving Earth Exchange' },
});
// Map controls sit top-left, just right of the guide card (offset in style.css).
map.addControl(new maplibregl.NavigationControl(), 'top-left');
map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: true }), 'top-left'); // "where am I?" in the field
map.addControl(new maplibregl.TerrainControl({ source: 'dem-3d', exaggeration: 1.5 }), 'top-left'); // 3D on/off (SDK control)
map.addControl(new maplibregl.ScaleControl({ unit: 'imperial' }), 'bottom-right'); // US audience: feet / miles

// A custom control is just an object with onAdd/onRemove that returns a DOM element.
map.addControl({
  onAdd: () => Object.assign(document.createElement('a'), {
    className: 'maplibregl-ctrl project-link', href: PROJECT_URL, target: '_blank', rel: 'noopener',
    textContent: 'More about the project ↗',
  }),
  onRemove: () => {},
}, 'bottom-right');

// Only one popup open at a time: opening a new one closes the last.
let openPopup;
const track = (popup) => {
  popup.on('open', () => { if (openPopup !== popup) openPopup?.remove(); openPopup = popup; });
  return popup;
};

const rasters = await (await fetch('data/rasters.json')).json(); // legends + image corners (tools/prep_rasters.py)

// ---------------------------------------------------------------------------
// 2. Layers
// Order is the visual hierarchy. MapLibre draws layers in array order, so later = on top.
// Data goes *under* the basemap's first label layer (beforeId), so place and street
// names stay readable above the colour. Hillshade goes lower still, under the roads.
// Bottom -> top: [basemap land] hillshade [roads] mask, colour field, watershed edge,
//                creeks [basemap labels] markers.
// ---------------------------------------------------------------------------
map.on('load', async () => {
  const layers = map.getStyle().layers;
  const beforeId = layers.find((l) => l.type === 'symbol')?.id;
  const roadsId = layers.find((l) => l['source-layer'] === 'transportation')?.id ?? beforeId;
  const add = (layer, before = beforeId) => map.addLayer(layer, before);

  // 2a. Hillshade: relief as context, soft and under roads ("symbolic realism").
  // Multidirectional light (several sun angles) reads better than one harsh light;
  // low exaggeration and warm grey shadows keep it from fighting the data colours.
  map.addSource('dem', DEM);
  map.addSource('dem-3d', DEM); // MapLibre advises separate sources for hillshade and 3D terrain
  add({ id: 'hillshade', type: 'hillshade', source: 'dem', paint: {
    'hillshade-method': 'multidirectional',
    'hillshade-illumination-direction': [270, 315, 0, 45],
    'hillshade-illumination-altitude': [30, 30, 30, 30],
    'hillshade-shadow-color': ['#6b6250', '#6b6250', '#6b6250', '#6b6250'],
    'hillshade-highlight-color': ['#ffffff', '#ffffff', '#ffffff', '#ffffff'],
    'hillshade-exaggeration': 0.35,
  } }, roadsId);

  // 2b. Mask: dim everything outside the watershed so the eye lands inside it.
  const watershed = await (await fetch('data/watershed.geojson')).json();
  map.addSource('mask', { type: 'geojson', data: { type: 'Polygon', coordinates: [
    [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], watershed.features[0].geometry.coordinates[0]] } });
  add({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.55 } });

  // 2c. Colour fields. Only one shows at a time (see section 4): stacked fills turn to mud.
  // Priority classes: a pre-rendered 3-colour PNG, much lighter than 10 m polygons.
  map.addSource('priority', { type: 'image', url: 'data/priority.png', coordinates: rasters.coordinates });
  add({ id: 'priority', type: 'raster', source: 'priority', layout: { visibility: 'none' }, paint: {
    'raster-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.75, 15, 0.45], // strong far out, see streets close in
    'raster-resampling': 'nearest', // crisp class edges, no blended in-between colours
  } });
  // Analysis rasters share ONE image source; picking a layer just swaps the image (updateImage).
  map.addSource('analysis', { type: 'image', url: rasters.layers.priority_score.url, coordinates: rasters.coordinates });
  add({ id: 'analysis', type: 'raster', source: 'analysis', layout: { visibility: 'none' },
    paint: { 'raster-opacity': 0.8, 'raster-resampling': 'nearest' } });

  // FEMA flood zones: one hue (blue: it is water), two strengths (darker = more likely).
  map.addSource('flood', { type: 'geojson', data: 'data/flood.geojson' });
  add({ id: 'flood-fill', type: 'fill', source: 'flood', paint: {
    'fill-color': ['match', ['get', 'zone'], '100-year', C.flood100, C.flood500],
    'fill-opacity': ['interpolate', ['linear'], ['zoom'],
      11, ['match', ['get', 'zone'], '100-year', 0.55, 0.35],
      15, ['match', ['get', 'zone'], '100-year', 0.30, 0.18]], // fade as you zoom in, so houses show
  } });
  add({ id: 'flood-edge', type: 'line', source: 'flood', minzoom: 13, // edges only once there is room
    paint: { 'line-color': C.flood100, 'line-width': 0.8, 'line-opacity': 0.7 } });

  // 2d. Watershed edge: thin, dark and dashed, a frame not a feature.
  map.addSource('watershed', { type: 'geojson', data: watershed });
  add({ id: 'watershed-line', type: 'line', source: 'watershed', paint: {
    'line-color': C.ink, 'line-dasharray': [3, 2],
    'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 10, 1.2, 16, 3],
  } });

  // 2e. Creeks: the subject of the map, so the strongest line.
  // White casing under a blue line lifts the creek off any fill. Widths grow
  // exponentially with zoom, like roads; main stem wider than tributaries ('match' on kind).
  const w = (main, trib) => ['match', ['get', 'kind'], 'main', main, trib];
  const zoomed = (a, b, c) => ['interpolate', ['exponential', 1.6], ['zoom'], 10, a, 13, b, 16, c];
  map.addSource('creeks', { type: 'geojson', data: 'data/creeks.geojson' });
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  add({ id: 'creek-casing', type: 'line', source: 'creeks', layout: round, paint: {
    'line-color': '#ffffff', 'line-opacity': 0.9, 'line-width': zoomed(w(5, 0), w(6.5, 4.4), w(10, 6)) } });
  add({ id: 'creek-line', type: 'line', source: 'creeks', layout: round, paint: {
    'line-color': C.water, 'line-width': zoomed(w(2, 0.6), w(3.5, 1.4), w(7, 3)) } });

  // 2f. Click a flood zone for a plain-words explanation.
  map.on('click', 'flood-fill', (e) => {
    if (e.originalEvent.target !== map.getCanvas()) return; // marker clicks have their own popup
    const z = e.features[0].properties.zone;
    const p = track(new maplibregl.Popup());
    p.setLngLat(e.lngLat).setHTML(`<h3>${z} flood zone</h3><p>${z === '100-year'
      ? '1% chance of flooding in any year, about 1 in 4 over a 30-year mortgage.'
      : '0.2% chance of flooding in any year: lower, but not zero.'}</p>`).addTo(map);
  });
  map.on('mouseenter', 'flood-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'flood-fill', () => { map.getCanvas().style.cursor = ''; });

  setField(DEFAULT_FIELD); // layers now exist, so show the default colour field
});

// ---------------------------------------------------------------------------
// 3. Sites of interest (AOI 1-13 from the site briefer)
// HTML markers sit above the WebGL canvas, so they are always the top layer and
// need no font or sprite files. Filled = public access, hollow = ask first.
// ---------------------------------------------------------------------------
const stops = (await (await fetch('data/stops.geojson')).json()).features;
let activeMarker;
for (const [i, f] of stops.entries()) {
  const p = f.properties;
  // Outer div is positioned by MapLibre; the inner .pin carries the look and the drop-in animation.
  const el = Object.assign(document.createElement('div'), { className: `marker${p.public ? '' : ' private'}` });
  el.innerHTML = `<span class="pin" style="--i:${i}">${p.n}</span>`;
  el.setAttribute('aria-label', p.name);
  const popup = track(new maplibregl.Popup({ offset: 16, maxWidth: '280px', focusAfterOpen: false }).setHTML(`
    <h3>${p.n}. ${p.name}</h3><p>${p.about}</p>
    <dl><dt>Flood zone</dt><dd>${p.fema}</dd><dt>Channel type</dt><dd>${p.channel}</dd><dt>Land</dt><dd>${p.owner}</dd></dl>
    <p><b>Getting there:</b> ${p.access}</p>
    <a class="survey-link" href="${SURVEY_URL}" target="_blank" rel="noopener">Record what you see (AOI ${p.n}) ↗</a>`));
  popup.on('open', () => { activeMarker?.classList.remove('active'); el.classList.add('active'); activeMarker = el; });
  popup.on('close', () => el.classList.remove('active'));
  const marker = new maplibregl.Marker({ element: el }).setLngLat(f.geometry.coordinates).setPopup(popup).addTo(map);

  // Matching button in the panel: fly there, then open the same popup.
  const li = document.createElement('li');
  li.style.setProperty('--i', i); // stagger for the slide-down animation
  li.innerHTML = `<button><span class="num${p.public ? '' : ' private'}">${p.n}</span>
    <span>${p.name}<span class="where">${p.owner}</span></span></button>`;
  li.querySelector('button').addEventListener('click', () => {
    map.flyTo({ center: f.geometry.coordinates, zoom: 15, speed: 1.4 });
    map.once('moveend', () => { if (!popup.isOpen()) marker.togglePopup(); });
    if (matchMedia('(max-width: 720px)').matches) document.body.classList.add('panel-closed');
  });
  document.getElementById('stop-list').append(li);
}

// ---------------------------------------------------------------------------
// 4. Panels
// Toggling 'visibility' (not removing layers) keeps data loaded, so switches are instant.
// "Colour fields" (flood zones, priority classes, any analysis raster) are exclusive:
// turning one on turns the others off, so only one colour story is on the map at once.
// ---------------------------------------------------------------------------
const show = (ids, on) => ids.forEach((id) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'));
const FIELD_LAYERS = { flood: ['flood-fill', 'flood-edge'], priority: ['priority'] };
let field = null;

function setField(next) {
  field = next;
  for (const [k, ids] of Object.entries(FIELD_LAYERS)) show(ids, k === next);
  document.querySelectorAll('[data-field]').forEach((b) => { b.checked = b.dataset.field === next; });
  const raster = rasters.layers[next];
  show(['analysis'], !!raster);
  document.querySelectorAll('[data-raster]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.raster === next));
  document.getElementById('active').hidden = !raster;
  if (!raster) return;
  map.getSource('analysis')?.updateImage({ url: raster.url, coordinates: rasters.coordinates });
  document.getElementById('active-name').textContent = INFO[next].name;
  document.getElementById('active-info').dataset.info = next;
  document.getElementById('legend').innerHTML = legendHTML(raster.legend);
}

// Legend: a CSS gradient for continuous ramps, swatches for classes. Same colours as the PNG.
function legendHTML(l) {
  if (l.type === 'classes') return l.items.map(([c, t]) => `<div class="cls"><i style="background:${c}"></i>${t}</div>`).join('');
  const ticks = l.ticks ?? [l.min, l.max];
  return `<div class="ramp" style="background:linear-gradient(90deg,${l.colors.join(',')})"></div>
    <div class="ticks">${ticks.map((t) => `<span>${t}${typeof t === 'number' && l.unit ? ` ${l.unit}` : ''}</span>`).join('')}</div>
    <div class="ticks"><span>${l.low}</span><span>${l.high}</span></div>`;
}

// Build the raster list from the catalogue (layers.js): one row per layer.
document.getElementById('raster-groups').innerHTML = RASTER_GROUPS.map((g) => `<h3>${g.title}</h3>` +
  g.ids.map((id) => `<div class="row"><button class="eye" data-raster="${id}" aria-pressed="false">${INFO[id].name}</button>
    <button class="info" data-info="${id}">i</button></div>`).join('')).join('');

document.querySelectorAll('[data-raster]').forEach((b) => b.addEventListener('click', () =>
  setField(field === b.dataset.raster ? null : b.dataset.raster)));
document.querySelectorAll('[data-field]').forEach((b) => b.addEventListener('change', () =>
  setField(b.checked ? b.dataset.field : null)));
document.getElementById('opacity').addEventListener('input', (e) => {
  map.setPaintProperty('analysis', 'raster-opacity', e.target.value / 100);
  document.getElementById('opacity-out').textContent = `${e.target.value}%`;
});

document.querySelectorAll('.survey-btn').forEach((a) => { a.href = SURVEY_URL; });
document.getElementById('toggle-stops').addEventListener('change', (e) => document.body.classList.toggle('hide-stops', !e.target.checked));
document.getElementById('toggle-creeks').addEventListener('change', (e) => show(['creek-casing', 'creek-line'], e.target.checked));
document.getElementById('toggle-hillshade').addEventListener('change', (e) => show(['hillshade'], e.target.checked));

// (i) buttons open one shared <dialog> filled from the catalogue.
const dialog = document.getElementById('info-dialog');
document.addEventListener('click', (e) => {
  const id = e.target.closest('.info')?.dataset.info;
  if (!id) return;
  document.getElementById('info-title').textContent = INFO[id].name;
  document.getElementById('info-body').innerHTML = INFO[id].body;
  dialog.showModal();
});
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); }); // click backdrop to close

if (matchMedia('(max-width: 720px)').matches) document.getElementById('layers').open = false; // phones: start collapsed

// Places list: collapsed by default; the CSS animates the open/close (grid rows 0fr -> 1fr).
const placesBtn = document.getElementById('places-toggle');
placesBtn.addEventListener('click', () => {
  const open = document.getElementById('places-body').classList.toggle('open');
  placesBtn.setAttribute('aria-expanded', String(open));
});

const toggle = document.getElementById('panel-toggle'); // phones: show / hide the guide sheet
toggle.addEventListener('click', () => {
  const closed = document.body.classList.toggle('panel-closed');
  toggle.setAttribute('aria-expanded', String(!closed));
});
