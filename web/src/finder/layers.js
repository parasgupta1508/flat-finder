// Every map layer, grouped as the left panel shows it. Each one names its source.
const MDDA41 = ['MDDA draft, July 2026', 'https://mddaonline.in/index.php/2026/07/10/master-plan-2041-draft/'], MDDA31 = ['MDDA, approved Dec 2016', 'https://mddaonline.in/index.php/master-plan/'];
const OSM = ['OpenStreetMap', 'https://www.openstreetmap.org/copyright'], DEM = ['Copernicus 30 m heights', 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM'];
export const LAYERS = [
  ['Government plans', [
    { id: 'plan2041', name: 'Master plan 2041', color: '#dd9061', pic: 1, src: MDDA41, note: 'Draft, can change. Off by about 60 m, in places 140 m.', key: [['#dd9061', 'Built-up homes'], ['#f2db6b', 'Residential'], ['#f7b462', 'Affordable housing'], ['#9fb9cf', 'Commercial'], ['#c9a9cd', 'Industrial'], ['#c86170', 'Public'], ['#e18cb3', 'Central institute'], ['#72a05f', 'Park'], ['#aad2e9', 'Water'], ['#dfe8c8', 'Farm, green belt']] },
    { id: 'plan2031', name: 'Doon Valley plan 2031', color: '#ffbf00', pic: 1, src: MDDA31, note: 'Doiwala, airport, Thano, Selaqui, Sahaspur. The Thano sheet can be 200 m off.', key: [['#ffbf00', 'Residential'], ['#0000ff', 'Commercial'], ['#8a00b8', 'Industrial'], ['#ff3f00', 'Public'], ['#6edc46', 'Farm, recreation'], ['#bfff00', 'Orchard'], ['#259500', 'Forest, tea'], ['#00bfff', 'River'], ['#ff7be0', 'See city plan']] },
  ]],
  ['Government lists', [
    { id: 'soc', name: 'Societies and approved colonies', color: '#1b7a4b', src: ['RERA, MDDA, Magicbricks, OpenStreetMap', 'https://uttarakhandrera.uk.gov.in/viewRegisteredProjects'], note: 'Solid edge: worked out from streets. Dashed: true size, shape not known.', key: [['#1b7a4b', 'On an official list'], ['#4a6b9a', 'Other society']] },
    { id: 'agents', name: 'Dealers and registered agents', color: '#5b3f9e', dot: 1, src: ['RERA list of agents, dealers’ videos', 'https://uttarakhandrera.uk.gov.in/viewRegisteredAgents'], note: 'Pins are at the locality in the address, not the door.' },
    { id: 'projects', name: 'Upcoming roads and projects', color: '#d9480f', line: 1, src: ['Official pages and news, linked on each', ''], note: 'Solid: being built or partly open. Dashed: waiting, disputed or planned. Click one for how its line was drawn.' },
    { id: 'cases', name: 'Illegal plotting cases', color: '#c62828', dot: 1, src: ['MDDA case lists', 'https://mddaonline.in/index.php/illegal-unauthorized-plotting/'], note: 'Pins mark the area, not the plot.' },
  ]],
  ['Forest and restricted land', [
    { id: 'forest', name: 'Forest', color: '#4fae5b', nat: ['forest'], src: OSM, note: 'Not a legal record.' },
    { id: 'protected', name: 'National park, reserve', color: '#0f7a3d', nat: ['protected'], src: OSM },
    { id: 'reserved', name: 'Military and airport', color: '#d0564f', nat: ['reserved'], src: OSM, note: 'Incomplete: much military land is not mapped.' },
  ]],
  ['Water', [
    { id: 'river', name: 'Rivers and lakes', color: '#1c7fe0', line: 1, nat: ['river', 'water'], src: OSM },
    { id: 'stream', name: 'Streams and seasonal nalas', color: '#6db5f2', line: 1, nat: ['stream'], src: OSM },
    { id: 'flood', name: 'River and flood hint', color: '#2878e6', pic: 1, src: ['Our estimate from heights and rivers', ''], note: 'Not an official flood zone.', key: [['#143ca0', 'River bed'], ['#2878e6', 'Within 200 m and low'], ['#78bef0', 'Low ground near water']] },
  ]],
  ['Ground and hills', [
    { id: 'height', name: 'Height', color: '#a87650', pic: 1, src: DEM, key: [['#5c8a54', '300 m'], ['#96b268', '450 m'], ['#d6ce86', '600 m'], ['#d6aa68', '800 m'], ['#a87650', '1,200 m'], ['#96786e', '1,800 m']] },
    { id: 'steep', name: 'Steep ground', color: '#eb7832', pic: 1, src: DEM, note: 'Harder and costlier to build on. Not a landslide map.', key: [['#f5be50', '15° or more'], ['#eb7832', '25°'], ['#be2828', '35°']] },
    { id: 'relief', name: 'Hill shading', color: '#8b8f8c', src: ['Terrain Tiles on AWS', 'https://registry.opendata.aws/terrain-tiles/'] },
  ]],
  ['Things to stay away from', [
    { id: 'power', name: 'High-voltage lines, substations', color: '#8e24aa', line: 1, extra: 1, kinds: ['power', 'substation'], src: OSM, note: 'Zoom in for the voltage. New lines are planned, but their routes are not public.' },
    { id: 'jam', name: 'Reported traffic jams', color: '#b71c1c', line: 1, src: ['Traffic police chief, in the press, 2026', 'https://pioneeredge.in/poor-civic-discipline-worsening-doons-traffic-say-residents-and-officials/'] },
    { id: 'rail', name: 'Railway line', color: '#5d4037', line: 1, src: OSM },
    { id: 'waste', name: 'Landfill and quarries', color: '#6d4c41', extra: 1, src: OSM },
    { id: 'industry', name: 'Industrial land', color: '#8d7bb5', extra: 1, src: OSM },
  ]],
  ['Everyday places', [
    ...[['school', 'Schools', '#3949ab'], ['university', 'Universities, colleges', '#6a1b9a'], ['institute', 'Institutes, coaching', '#8e5bb5'], ['hospital', 'Hospitals', '#d81b60'], ['office', 'Government offices', '#455a64'], ['mall', 'Malls', '#ef6c00'], ['cinema', 'Cinemas', '#c2185b'], ['market', 'Markets, supermarkets', '#558b2f'], ['park', 'Parks', '#2e7d32'], ['bus', 'Bus stops', '#0277bd'], ['food', 'Places to eat', '#a1662f']].map(([id, name, color]) => ({ id, name, color, dot: 1, life: 1, src: OSM })),
    { id: 'student', name: 'Student areas', color: '#6a1b9a', src: ['Our estimate from colleges, institutes, hostels', ''], note: 'Darker means more of them close together.' },
    { id: 'station', name: 'Railway stations, airport', color: '#37474f', dot: 1, extra: 1, src: OSM },
    { id: 'viewpoint', name: 'Viewpoints and waterfalls', color: '#00897b', dot: 1, extra: 1, src: OSM },
  ]],
  ['Prices and areas', [
    { id: 'prices', name: 'Plot price by area', color: '#f0a63a', dot: 1, src: ['Middle asking rate of the listings here', ''], key: [['#1f7a48', 'to ₹20k a gaj'], ['#6f7d12', '₹20–35k'], ['#b96a00', '₹35–60k'], ['#b3301f', 'above ₹60k']] },
    { id: 'zones', name: 'Area guide', color: '#4a6fa5', dot: 1, src: ['Your notes, heights and prices re-measured', ''] },
  ]],
];
export const ALL = LAYERS.flatMap(([, l]) => l);

const FONT = ['Noto Sans Regular'], BOLD = ['Noto Sans Bold'];
export const priceColor = (r) => (r <= 20000 ? '#1f7a48' : r <= 35000 ? '#6f7d12' : r <= 60000 ? '#b96a00' : '#b3301f');
const fc = (features) => ({ type: 'FeatureCollection', features });
export const point = (lng, lat, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lng, lat] } });

/** Adds one layer's sources and map layers below the homes. Safe to call twice. */
export function addLayer(map, l, { base, gov, strength, data }) {
  const under = map.getLayer('target-fill') ? 'target-fill' : undefined, id = `L-${l.id}`;
  if (map.getLayer(id) || map.getSource(id)) return;
  const src = (n, s) => map.getSource(n) || map.addSource(n, s);
  if (l.pic) {
    const pics = Object.entries(gov.overlays).filter(([k]) => k === l.id || (l.id === 'plan2031' && k.startsWith('sheet-')));
    if (l.id === 'steep') pics.push(['steep', { ...gov.overlays.height, url: 'gov/steep.webp' }]);
    pics.forEach(([k, o], i) => {
      const n = i ? `${id}-${k}` : id;
      map.addSource(n, { type: 'image', url: new URL(base + o.url, location.href).href, coordinates: o.coordinates });
      map.addLayer({ id: n, type: 'raster', source: n, minzoom: k.startsWith('sheet-') ? 12 : 0, paint: { 'raster-opacity': strength, 'raster-fade-duration': 0 } }, map.getLayer('L-base') ? 'L-base' : under);
    });
  } else if (l.id === 'relief') {
    map.addSource(id, { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 13, attribution: 'Terrain Tiles: Mapzen, AWS' });
    map.addLayer({ id, type: 'hillshade', source: id, paint: { 'hillshade-exaggeration': 0.55 } }, under);
  } else if (l.nat || l.extra) {
    const s = l.nat ? 'nature' : 'extra', kinds = l.nat || l.kinds || [l.id];
    src(s, { type: 'geojson', data: `${base}gov/${l.nat ? 'land' : 'extra'}.geojson` });
    const f = (t) => ['all', ['in', ['get', 'kind'], ['literal', kinds]], ['==', ['geometry-type'], t]];
    map.addLayer({ id, type: 'fill', source: s, filter: f('Polygon'), paint: { 'fill-color': l.color, 'fill-opacity': strength * 0.55, 'fill-outline-color': l.color } }, under);
    map.addLayer({ id: `${id}-line`, type: 'line', source: s, filter: f('LineString'), paint: { 'line-color': l.color, 'line-width': l.id === 'river' || l.id === 'power' ? 2.4 : 1.5 } }, under);
    if (l.extra) map.addLayer({ id: `${id}-dot`, type: 'circle', source: s, filter: f('Point'), paint: { 'circle-radius': 4.5, 'circle-color': l.color, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.3 } }, under);
    map.addLayer({ id: `${id}-name`, type: 'symbol', source: s, minzoom: l.nat ? 11 : 13, filter: ['all', ['in', ['get', 'kind'], ['literal', kinds]], ['has', 'name']], layout: { 'text-field': ['coalesce', ['get', 'name'], ''], 'text-font': FONT, 'text-size': 11, 'text-offset': l.dot ? [0, 1] : [0, 0], 'symbol-placement': l.line ? 'line' : 'point' }, paint: { 'text-color': l.color, 'text-halo-color': '#fff', 'text-halo-width': 1.4 } }, under);
  } else if (l.id === 'soc') {
    map.addSource(id, { type: 'geojson', data: fc(data.soc()) });
    const tint = ['case', ['get', 'ok'], '#1b7a4b', '#4a6b9a'], poly = ['==', ['geometry-type'], 'Polygon'], dot = ['==', ['geometry-type'], 'Point'], b4 = map.getLayer('cluster') ? 'cluster' : undefined, wide = ['interpolate', ['linear'], ['zoom'], 11, 1, 15, 2.6];
    map.addLayer({ id, type: 'fill', source: id, filter: poly, paint: { 'fill-color': tint, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 15, 0.24] } }, under);
    map.addLayer({ id: `${id}-line`, type: 'line', source: id, filter: ['all', poly, ['!', ['get', 'guess']]], paint: { 'line-color': tint, 'line-width': wide } }, under);
    map.addLayer({ id: `${id}-dash`, type: 'line', source: id, filter: ['all', poly, ['get', 'guess']], paint: { 'line-color': tint, 'line-width': wide, 'line-dasharray': [3, 2] } }, under);
    map.addLayer({ id: `${id}-dot`, type: 'circle', source: id, filter: ['all', dot, ['!', ['get', 'has']]], paint: { 'circle-radius': ['case', ['>', ['get', 'n'], 1], 10, 5], 'circle-color': ['case', ['>', ['get', 'n'], 1], '#fff', tint], 'circle-stroke-color': ['case', ['>', ['get', 'n'], 1], tint, '#fff'], 'circle-stroke-width': 1.6 } }, b4);
    map.addLayer({ id: `${id}-n`, type: 'symbol', source: id, filter: ['all', dot, ['>', ['get', 'n'], 1]], layout: { 'text-field': ['get', 'n'], 'text-font': BOLD, 'text-size': 11, 'text-allow-overlap': true }, paint: { 'text-color': '#1b7a4b' } }, b4);
    map.addLayer({ id: `${id}-far`, type: 'circle', source: id, maxzoom: 13, filter: ['all', dot, ['get', 'has']], layout: { visibility: 'none' }, paint: { 'circle-radius': 6, 'circle-color': tint, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.6 } }, b4);   // only while a society filter is on: from far away the areas are too small to see
    map.addLayer({ id: `${id}-name`, type: 'symbol', source: id, minzoom: 13, filter: dot, layout: { 'text-field': ['get', 'label'], 'text-font': BOLD, 'text-size': 12, 'text-offset': [0, 0.9], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': tint, 'text-halo-color': '#fff', 'text-halo-width': 1.8 } }, b4);
  } else if (l.id === 'student') {
    map.addSource(id, { type: 'geojson', data: fc(data.student()) });
    map.addLayer({ id, type: 'heatmap', source: id, paint: { 'heatmap-weight': ['get', 'w'], 'heatmap-radius': ['interpolate', ['exponential', 2], ['zoom'], 10, 12, 15, 380], 'heatmap-intensity': 0.35, 'heatmap-opacity': 0.55, 'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(106,27,154,0)', 0.25, 'rgba(149,117,205,.5)', 1, '#6a1b9a'] } }, under);
  } else if (l.life || ['projects', 'jam', 'rail'].includes(l.id)) {
    map.addSource(id, { type: 'geojson', data: fc(data[l.life ? 'life' : l.id](l.id)) });
    const tint = l.id === 'projects' ? ['match', ['get', 'status'], 'building', '#1b8a5a', ['waiting', 'disputed'], '#d9820a', 'planned', '#7a4fc9', 'registered', '#0b6e99', '#5f6366'] : l.color, big = l.id === 'projects';
    const line = (n, f, paint) => map.addLayer({ id: n, type: 'line', source: id, filter: ['all', ['!=', ['geometry-type'], 'Point'], f], layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': tint, 'line-width': l.id === 'rail' ? 2 : big ? ['interpolate', ['linear'], ['zoom'], 10, 4, 14, 8] : 4.5, 'line-opacity': 0.9, ...paint } }, under);
    if (big) line(`${id}-case`, ['!=', ['geometry-type'], 'Point'], { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 7, 14, 12], 'line-opacity': 0.85 });
    if (l.line) { line(id, ['!', ['to-boolean', ['get', 'maybe']]], {}); line(`${id}-maybe`, ['to-boolean', ['get', 'maybe']], { 'line-dasharray': [2, 1.2] }); }
    if (l.id === 'rail') return;
    map.addLayer({ id: `${id}-dot`, type: 'circle', source: id, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': l.life ? 4.5 : big ? 8 : 6.5, 'circle-color': tint, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.4 } }, under);
    map.addLayer({ id: `${id}-name`, type: 'symbol', source: id, minzoom: l.life ? 13 : big ? 10.4 : 11.5, filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'label'], 'text-font': big ? BOLD : FONT, 'text-size': big ? 12.5 : 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': tint, 'text-halo-color': '#fff', 'text-halo-width': 1.5 } }, under);
  } else {
    const rows = data[l.id]();
    map.addSource(id, { type: 'geojson', data: fc(rows) });
    const n = id, tag = l.id === 'prices' || l.id === 'zones';
    if (!tag) map.addLayer({ id: n, type: 'circle', source: id, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['cases', 'agents'].includes(l.id) ? ['interpolate', ['linear'], ['get', 'n'], 1, 7, 12, 14] : 7, 'circle-color': l.color, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.6 } });
    map.addLayer({ id: tag ? id : `${id}-name`, type: 'symbol', source: id, filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'label'], 'text-font': BOLD, 'text-size': ['cases', 'agents'].includes(l.id) ? 11 : 12, 'text-allow-overlap': ['cases', 'agents'].includes(l.id) },
      paint: { 'text-color': ['cases', 'agents'].includes(l.id) ? '#fff' : ['coalesce', ['get', 'color'], l.color], 'text-halo-color': ['cases', 'agents'].includes(l.id) ? l.color : '#fff', 'text-halo-width': ['cases', 'agents'].includes(l.id) ? 0 : 1.8 } });
  }
}
export const partsOf = (map, l) => map.getStyle().layers.filter((x) => x.id === `L-${l.id}` || x.id.startsWith(`L-${l.id}-`)).map((x) => x.id);
export function dropLayer(map, l) {
  for (const p of partsOf(map, l)) map.removeLayer(p);
  for (const s of Object.keys(map.getStyle().sources)) if (s === `L-${l.id}` || s.startsWith(`L-${l.id}-`)) map.removeSource(s);
}
export function setStrength(map, l, v) {
  for (const p of partsOf(map, l)) { const t = map.getLayer(p).type; if (t === 'raster') map.setPaintProperty(p, 'raster-opacity', v); if (t === 'fill') map.setPaintProperty(p, 'fill-opacity', v * 0.55); }
}
