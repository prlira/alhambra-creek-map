// Alhambra Creek community map, built on MapLibre GL JS.
// Read top to bottom: config -> map -> data layers (drawn bottom to top) -> markers -> panel.
import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';

// ---------------------------------------------------------------------------
// 1. Basemap
// A data map needs a quiet basemap: "the best map is the one you barely notice".
// OpenFreeMap "Positron" is a light grey vector style made for MapLibre: free,
// no API key, OpenStreetMap data, so it works on GitHub Pages as is.
// If you have a MapTiler key, its "Dataviz" style plays the same role
// (a backdrop built for overlays); paste the key below to switch.
// ---------------------------------------------------------------------------
const MAPTILER_KEY = '';
const BASEMAP = MAPTILER_KEY
  ? `https://api.maptiler.com/maps/dataviz/style.json?key=${MAPTILER_KEY}`
  : 'https://tiles.openfreemap.org/styles/positron';

// Colours shared with style.css (TEX deck palette + semantic water blues).
const C = {
  ink: '#1d2a33', water: '#1f6fb2', flood100: '#1f6fb2', flood500: '#4f9bd9',
};

const WATERSHED_BOUNDS = [[-122.1956, 37.9366], [-122.1008, 38.0285]];

const map = new maplibregl.Map({
  container: 'map',
  style: BASEMAP,
  bounds: WATERSHED_BOUNDS,
  fitBoundsOptions: { padding: 30 },
  minZoom: 10,                       // below this the watershed is a speck
  maxZoom: 17,                       // data is 10 m resolution; deeper zoom adds nothing
  maxBounds: [[-122.40, 37.82], [-121.90, 38.15]], // keep people near the creek
  hash: true,                        // URL keeps the view, so a link opens the same spot
  attributionControl: { compact: true, customAttribution: 'FEMA NFHL · CGS · Thriving Earth Exchange' },
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'imperial' }), 'bottom-right'); // US audience: feet / miles
map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: true }), 'top-right'); // "where am I?" in the field

// ---------------------------------------------------------------------------
// 2. Data layers
// Order is the visual hierarchy. MapLibre draws layers in array order, so later = on top.
// All our layers go *under* the basemap's first label layer (beforeId), so street
// and place names always stay readable on top of the colour fills.
// Bottom -> top: mask, priority, flood, watershed edge, creeks, [basemap labels], markers.
// ---------------------------------------------------------------------------
map.on('load', async () => {
  const beforeId = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  const add = (layer) => map.addLayer(layer, beforeId);

  // 2a. Mask: dim everything outside the watershed so the eye lands inside it.
  // A world-sized polygon with the watershed cut out as a hole.
  const watershed = await (await fetch('data/watershed.geojson')).json();
  const ring = watershed.features[0].geometry.coordinates[0];
  map.addSource('mask', {
    type: 'geojson',
    data: { type: 'Polygon', coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ring] },
  });
  add({ id: 'mask', type: 'fill', source: 'mask',
    paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.55 } }); // 55%: context stays visible, just quieter

  // 2b. Priority classes: a pre-rendered PNG (3 colours, ~100 KB). An image is
  // much lighter than turning 10 m cells into polygons. Off by default so the
  // first view is simple: flood zones + creeks + places.
  // Corner coordinates (NW, NE, SE, SW) come from tools/priority_bounds.json.
  map.addSource('priority', { type: 'image', url: 'data/priority.png',
    coordinates: [[-122.19682, 38.03026], [-122.09879, 38.03026], [-122.09879, 37.93503], [-122.19682, 37.93503]] });
  add({ id: 'priority', type: 'raster', source: 'priority', layout: { visibility: 'none' },
    paint: {
      // Stronger when zoomed out (pattern reading), lighter when zoomed in (see streets beneath).
      'raster-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.75, 15, 0.45],
      'raster-resampling': 'nearest', // crisp class edges, no blurred in-between colours
    } });

  // 2c. FEMA flood zones (100-year + 500-year).
  // Same hue, two strengths: darker = more likely to flood. Blue because it is water;
  // orange is kept for the priority map so the two never get confused.
  map.addSource('flood', { type: 'geojson', data: 'data/flood.geojson' });
  add({ id: 'flood-fill', type: 'fill', source: 'flood',
    paint: {
      'fill-color': ['match', ['get', 'zone'], '100-year', C.flood100, C.flood500],
      'fill-opacity': ['interpolate', ['linear'], ['zoom'],
        11, ['match', ['get', 'zone'], '100-year', 0.55, 0.35],
        15, ['match', ['get', 'zone'], '100-year', 0.30, 0.18]], // fade as you zoom in, so houses show
    } });
  add({ id: 'flood-edge', type: 'line', source: 'flood', minzoom: 13, // edges only once there is room for them
    paint: { 'line-color': C.flood100, 'line-width': 0.8, 'line-opacity': 0.7 } });

  // 2d. Watershed edge: thin, dark and dashed, a frame not a feature.
  map.addSource('watershed', { type: 'geojson', data: watershed });
  add({ id: 'watershed-line', type: 'line', source: 'watershed',
    paint: {
      'line-color': C.ink,
      'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 10, 1.2, 16, 3],
      'line-dasharray': [3, 2],
    } });

  // 2e. Creeks: the subject of the map, so the strongest line.
  // Casing (white, under) + line (blue, over): the white halo lifts the creek off any fill.
  // Widths grow exponentially with zoom, like roads on a basemap; casing = line + 2 x 1.5 px.
  // Main stem is wider than tributaries (data-driven 'match' on the kind property).
  const creekWidth = (main, trib) => ['match', ['get', 'kind'], 'main', main, trib];
  const width = ['interpolate', ['exponential', 1.6], ['zoom'],
    10, creekWidth(2, 0.6), 13, creekWidth(3.5, 1.4), 16, creekWidth(7, 3)];
  const casing = ['interpolate', ['exponential', 1.6], ['zoom'],
    10, creekWidth(5, 0), 13, creekWidth(6.5, 4.4), 16, creekWidth(10, 6)];
  map.addSource('creeks', { type: 'geojson', data: 'data/creeks.geojson' });
  add({ id: 'creek-casing', type: 'line', source: 'creeks', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': casing, 'line-opacity': 0.9 } });
  add({ id: 'creek-line', type: 'line', source: 'creeks', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': C.water, 'line-width': width } });

  // 2f. Click a flood zone to learn what it means (plain words).
  map.on('click', 'flood-fill', (e) => {
    if (e.originalEvent.target !== map.getCanvas()) return; // a marker click already has its own popup
    const z = e.features[0].properties.zone;
    new maplibregl.Popup().setLngLat(e.lngLat).setHTML(
      `<h3>${z} flood zone</h3><p>${z === '100-year'
        ? 'About a 1 in 100 chance of flooding in any year. Over a 30-year mortgage that is roughly 1 in 4.'
        : 'About a 1 in 500 chance of flooding in any year: lower, but not zero.'}</p>`).addTo(map);
  });
  map.on('mouseenter', 'flood-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'flood-fill', () => { map.getCanvas().style.cursor = ''; });
});

// ---------------------------------------------------------------------------
// 3. Places to visit (the 13 areas of interest from the site briefer)
// HTML markers sit above the WebGL canvas, so they are always the top layer
// and need no font or sprite files. Filled = public access, hollow = ask first.
// ---------------------------------------------------------------------------
const stops = (await (await fetch('data/stops.geojson')).json()).features;
const list = document.getElementById('stop-list');
let active;

for (const f of stops) {
  const p = f.properties;
  const el = document.createElement('div');
  el.className = `marker${p.public ? '' : ' private'}`;
  el.textContent = p.n;
  el.setAttribute('aria-label', p.name);

  const popup = new maplibregl.Popup({ offset: 16, maxWidth: '280px' }).setHTML(`
    <h3>${p.n}. ${p.name}</h3>
    <p>${p.about}</p>
    <dl><dt>Flood zone</dt><dd>${p.fema}</dd>
        <dt>Creek type</dt><dd>${p.channel}</dd>
        <dt>Land</dt><dd>${p.owner}</dd></dl>
    <p><b>Getting there:</b> ${p.access}</p>`);
  const marker = new maplibregl.Marker({ element: el }).setLngLat(f.geometry.coordinates).setPopup(popup).addTo(map);
  popup.on('open', () => { active?.classList.remove('active'); el.classList.add('active'); active = el; });

  // Matching button in the panel: fly there, then open the same popup.
  const li = document.createElement('li');
  li.innerHTML = `<button><span class="num${p.public ? '' : ' private'}">${p.n}</span>
    <span>${p.name}<span class="where">${p.owner}</span></span></button>`;
  li.querySelector('button').addEventListener('click', () => {
    map.flyTo({ center: f.geometry.coordinates, zoom: 15, speed: 1.4 });
    map.once('moveend', () => { if (!popup.isOpen()) marker.togglePopup(); });
    if (matchMedia('(max-width: 720px)').matches) document.body.classList.add('panel-closed');
  });
  list.append(li);
}

// ---------------------------------------------------------------------------
// 4. Panel: layer toggles and the mobile open/close button
// Toggling 'visibility' (not removing layers) keeps the data loaded, so it is instant.
// ---------------------------------------------------------------------------
// Flood zones and priority are shown one at a time: priority already contains the
// flood zone (25% of its score), and two stacked colour fills turn into mud.
const boxes = [...document.querySelectorAll('[data-layers]')];
const setLayers = (box) => {
  for (const id of box.dataset.layers.split(',')) {
    if (id === 'stops') document.body.classList.toggle('hide-stops', !box.checked);
    else if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', box.checked ? 'visible' : 'none');
  }
};
boxes.forEach((box) => box.addEventListener('change', () => {
  const other = boxes.find((b) => b.dataset.excludes === box.dataset.layers);
  if (box.checked && other?.checked) { other.checked = false; setLayers(other); }
  setLayers(box);
}));

const toggle = document.getElementById('panel-toggle');
toggle.addEventListener('click', () => {
  const closed = document.body.classList.toggle('panel-closed');
  toggle.setAttribute('aria-expanded', String(!closed));
  map.resize(); // the map container changed size; tell MapLibre to redraw
});
