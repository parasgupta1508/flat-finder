// The "Houses and plots" view, the land layers and the click-anywhere land report.
import maplibregl from 'maplibre-gl';
import { formatINR } from './filters.js';
import { GAJ, HOME_DEFAULTS, HOME_KINDS, HOME_SORTS, STATUS, casePlaces, casesNear, decodeLand, gajOf, homeTitle, lookupCell, matchHome, projectsNear, questions, rateSearch, sizeLabel, warnings } from './homes.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const KIND_COLOR = { house: '#ffb454', plot: '#7fd48a', flat: '#7fb6ff', floor: '#b79bff', farm: '#c8d06a', commercial: '#ff8f8f' };
const LAND = {
  plan2041: { name: 'Master plan 2041 (draft)', note: 'Draft land use for the Dehradun planning area, July 2026. It is open to objections and can change. Placed by matching rivers and roads: usually within about 60 m, at some spots more than 140 m.', src: 'https://mddaonline.in/index.php/2026/07/10/master-plan-2041-draft/',
    key: [['#dd9061', 'Built-up residential'], ['#f2db6b', 'Residential, some mixed use'], ['#f7b462', 'Affordable housing'], ['#9fb9cf', 'Commercial'], ['#c9a9cd', 'Industrial'], ['#c86170', 'Public, education, health'], ['#e18cb3', 'Central government institute'], ['#72a05f', 'Park or open space'], ['#aad2e9', 'Water'], ['#dfe8c8', 'Agriculture, green belt, eco-sensitive']] },
  plan2031: { name: 'Doon Valley plan 2031', note: 'Approved 13 December 2016. Covers the valley outside the city plan: Doiwala, airport, Thano, Selaqui, Sahaspur. Zoom in for the detailed Doiwala, Bhaniyawala, Lal Tappar and Selaqui sheets. The Thano sheet is a sketch and can be 200 m off. For Ranipokhri open the official sheet.', src: 'https://mddaonline.in/index.php/master-plan/',
    key: [['#ffbf00', 'Residential'], ['#0000ff', 'Commercial'], ['#8a00b8', 'Industrial'], ['#ff3f00', 'Public or semi-public'], ['#6edc46', 'Agriculture or recreation'], ['#bfff00', 'Orchard or plantation'], ['#259500', 'Forest or tea garden'], ['#00bfff', 'River or stream'], ['#ff7be0', 'Inside the separate city plan']] },
  height: { name: 'Height of the land', note: 'Copernicus satellite height model, 30 m cells. Trees and buildings can add a few metres.', src: 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM',
    key: [['#5c8a54', '300 m'], ['#96b268', '450 m'], ['#d6ce86', '600 m'], ['#d6aa68', '800 m'], ['#a87650', '1,200 m'], ['#96786e', '1,800 m']] },
  flood: { name: 'River and flood hint', note: 'Our own estimate from distance to a river and height above it. It is not an official flood zone. Ask the irrigation department or MDDA for the notified flood plain.', src: null,
    key: [['#143ca0', 'River bed'], ['#2878e6', 'Within 200 m of a river and under 6 m above it'], ['#78bef0', 'Near a river or stream, low ground']] },
};

export function createHomes({ base, cityId, getMap, store, onView, openCard, closeCard, toast }) {
  let D = null, gov = null, crit = { ...HOME_DEFAULTS, ...store.get('ff-homes', {}) }, sort = 'new', shown = 30, view = 'soc', list = [], land = '', rates = null, pics = null, popup = null, loading = null;
  const inr = (v) => `₹${Math.round(v).toLocaleString('en-IN')}`;

  let news = null, asked = null;
  const loadNews = () => (asked ||= fetch(`${base}gov/news.json`).then((r) => { if (!r.ok) throw new Error('no news'); return r.json(); }).then((n) => { news = n; newsList(); return n; }).catch(() => { asked = null; return null; }));
  const load = () => (loading ||= Promise.all([
    fetch(`${base}${cityId}-homes.json`).then((r) => { if (!r.ok) throw new Error('no homes'); return r.json(); }),
    fetch(`${base}gov/gov.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    loadNews(),
  ]).then(([d, g]) => { D = d; gov = g; for (const h of d.items) if (h.lat) h.around = d.places[`${h.lat.toFixed(3)},${h.lng.toFixed(3)}`]; $('homes-n').textContent = d.items.length.toLocaleString('en-IN'); return d; }).catch(() => { loading = null; toast('Could not load houses and plots.'); }));

  // ---------- list and filters ----------
  function chips(id, items, isOn, click) {
    $(id).replaceChildren(...items.map(([v, label]) => {
      const b = document.createElement('button');
      b.className = `chip${isOn(v) ? ' on' : ''}`;
      b.innerHTML = label;
      b.setAttribute('aria-pressed', isOn(v));
      b.onclick = () => { click(v); shown = 30; draw(); apply(); };
      return b;
    }));
  }
  const flip = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  function draw() {
    chips('h-kind', Object.entries(HOME_KINDS).map(([k, n]) => [k, `<i class="dot" style="background:${KIND_COLOR[k]}"></i>${n}`]), (k) => crit.kinds.includes(k), (k) => (crit.kinds = flip(crit.kinds, k)));
    chips('h-mode', [['buy', 'Buy'], ['rent', 'Rent']], (m) => crit.mode === m, (m) => { crit.mode = m; crit.maxPrice = null; });
    chips('h-bhk', [1, 2, 3, 4, 5].map((n) => [n, n === 5 ? '5+' : n]), (n) => crit.bhk.includes(n), (n) => (crit.bhk = flip(crit.bhk, n)));
    chips('h-src', [['', 'All'], ['mb', 'Magicbricks'], ['yt', 'YouTube dealers']], (s) => crit.src === s, (s) => (crit.src = s));
    chips('h-days', [[0, 'Any time'], [45, '45 days'], [15, '15 days'], [7, '7 days']], (n) => crit.days === n, (n) => (crit.days = n));
    $('h-bhk-row').hidden = crit.kinds.length > 0 && !crit.kinds.some((k) => ['house', 'flat', 'floor'].includes(k));
    const opts = crit.mode === 'buy' ? [2e6, 3e6, 5e6, 7.5e6, 1e7, 1.5e7, 2e7, 3e7, 5e7, 1e8] : [8e3, 12e3, 16e3, 2e4, 3e4, 5e4, 1e5];
    $('h-price').replaceChildren(new Option('Any budget', ''), ...opts.map((v) => new Option(`Up to ${formatINR(v)}`, v, false, v === crit.maxPrice)));
    for (const [id, key] of [['h-min', 'minGaj'], ['h-max', 'maxGaj'], ['h-q', 'q']]) if (document.activeElement !== $(id)) $(id).value = crit[key] ?? '';
    for (const k of ['dry', 'clear', 'zoned']) $(`h-${k}`).checked = crit[k];
  }
  function bind() {
    $('h-price').onchange = (e) => { crit.maxPrice = +e.target.value || null; shown = 30; apply(); };
    for (const [id, key] of [['h-min', 'minGaj'], ['h-max', 'maxGaj']]) $(id).oninput = (e) => { crit[key] = +e.target.value || null; shown = 30; apply(); };
    $('h-q').oninput = (e) => { crit.q = e.target.value.trim(); shown = 30; apply(); };
    for (const k of ['dry', 'clear', 'zoned']) $(`h-${k}`).onchange = (e) => { crit[k] = e.target.checked; shown = 30; apply(); };
    $('h-sort').onchange = (e) => { sort = e.target.value; apply(); };
    $('h-reset').onclick = () => { crit = { ...HOME_DEFAULTS }; shown = 30; draw(); apply(); };
    $('h-rates-q').oninput = (e) => circle(e.target.value.trim());
    $('h-rates').addEventListener('toggle', () => { if ($('h-rates').open) circle($('h-rates-q').value.trim()); });
    document.querySelectorAll('#f-view button').forEach((b) => (b.onclick = () => setView(b.dataset.v)));
  }

  const priceText = (h) => (h.price ? `${h.calc ? '~' : ''}${formatINR(h.price)}${h.deal === 'rent' ? '/mo' : ''}` : h.rate ? `${inr(h.rate)}/gaj` : 'Ask');
  function row(h) {
    const li = document.createElement('li');
    const n = questions(h, usual(h)).length;
    li.innerHTML = `<span class="nm"><i class="dot" style="background:${KIND_COLOR[h.kind]}"></i>${esc(homeTitle(h))}<small>${esc([sizeLabel(h), h.src === 'yt' ? `YouTube · ${h.dealer || 'dealer'}` : `Magicbricks · ${h.by || 'listing'}`, h.date].filter(Boolean).join(' · '))}</small>${n ? `<small class="warn">${n} thing${n > 1 ? 's' : ''} to ask</small>` : ''}</span><span class="tag match">${priceText(h)}${h.price && h.rate ? `<small>${inr(h.rate)}/gaj</small>` : ''}</span>`;
    li.tabIndex = 0;
    li.onclick = () => open(h);
    li.onkeydown = (e) => { if (e.key === 'Enter') open(h); };
    return li;
  }
  function apply() {
    if (!D) return;
    store.set('ff-homes', { ...crit, q: '' });
    list = D.items.filter((h) => matchHome(h, crit)).sort(HOME_SORTS[sort]);
    $('h-count').textContent = list.length.toLocaleString('en-IN');
    const off = list.filter((h) => !h.lat).length, soc = list.filter((h) => h.at_society).length;
    $('h-sub').textContent = `${soc ? `${soc.toLocaleString('en-IN')} pinned at the named society, the rest at the centre of the area` : 'Pins mark the area, not the exact house'}${off ? ` · ${off} name no area` : ''}`;
    $('h-list').replaceChildren(...list.slice(0, shown).map(row));
    if (!list.length) $('h-list').innerHTML = '<li class="empty">Nothing matches. Try a higher budget or fewer filters.</li>';
    $('h-more').hidden = list.length <= shown;
    $('h-more').textContent = `Show more (${list.length - shown} left)`;
    $('h-more').onclick = () => { shown += 50; apply(); };
    areaTable();
    paint();
  }
  function areaTable() {
    const rows = Object.entries(D.plot_rates).sort((a, b) => a[1][1] - b[1][1]);
    $('h-areas-body').innerHTML = `<table><tr><th>Area</th><th>Asking, middle</th><th>Government rate</th></tr>${rows.map(([a, [n, m]]) => `<tr><td><button class="linkbtn" data-a="${esc(a)}">${esc(a)}</button> <small>${n}</small></td><td>${inr(m)}</td><td>${D.circle[a] ? span(D.circle[a]) : '–'}</td></tr>`).join('')}</table>`;
    $('h-areas-body').querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { crit.q = b.dataset.a; crit.kinds = ['plot']; crit.mode = 'buy'; draw(); apply(); }));
  }
  const span = ([a, b]) => (a === b ? inr(a) : `${inr(a)} to ${inr(b)}`);

  async function circle(q) {
    rates ||= await fetch(`${base}gov/circle-rates.json`).then((r) => r.json()).catch(() => null);
    if (!rates) return;
    const hits = q ? rateSearch(rates.rows, q) : [];
    $('h-rates-out').innerHTML = !q ? '<p class="fine">Type an area or road, in English or Hindi.</p>' : !hits.length ? '<p class="fine">No match. Try a shorter spelling.</p>'
      : `<table><tr><th>Place</th><th>Land, per gaj</th><th>Flat, per sq ft</th></tr>${hits.slice(0, 25).map((r) => `<tr><td>${esc(r[1])}<small>${esc(r[0])}${r[2] ? ` · ${esc(r[2])}` : ''} · ${r[3]} p.${r[4]}</small></td><td>${inr(r[6] * 0.836)}${r[5] ? `<small>beside the main road ${inr(r[5] * 0.836)}</small>` : ''}</td><td>${inr(r[7] / 10.764)}</td></tr>`).join('')}</table>${hits.length > 25 ? `<p class="fine">${hits.length - 25} more. Type more letters.</p>` : ''}`;
  }

  // ---------- one property ----------
  const facts = (h) => {
    const z = gov || { zones2041: [], zones2031: [] }, r = [];
    if (h.elev) r.push(['Height', `${h.elev.toLocaleString('en-IN')} m above sea level`]);
    if (h.slope != null) r.push(['Slope', h.slope < 3 ? 'Almost flat' : `About ${h.slope}°`]);
    if (h.river != null) r.push(['Nearest river', h.far ? 'More than 5 km' : `About ${h.river >= 1000 ? `${(h.river / 1000).toFixed(1)} km` : `${h.river} m`}${h.above != null && h.river < 1500 ? `, ${Math.abs(h.above)} m ${h.above < 0 ? 'below' : 'above'} it` : ''}`]);
    if (h.flood != null) r.push(['Flood hint (ours)', ['No river sign', 'Near water, low ground', 'Close to a river and low', 'River bed or its edge'][h.flood]]);
    if (h.z41) r.push(['Plan 2041 (draft)', z.zones2041[h.z41]]);
    if (h.z31) r.push(['Plan 2031', z.zones2031[h.z31] + (h.rough ? ' (sheet roughly placed, can be 200 m off)' : '')]);
    if (h.protected || h.wood || h.reserved) r.push(['Land cover', [h.protected && 'National park or protected area', h.wood && 'Forest or trees', h.reserved && 'Military or airport land'].filter(Boolean).join(', ')]);
    return r;
  };
  const table = (rows) => `<table class="facts">${rows.filter((r) => r[1]).map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
  function open(h, fly = true) {
    const w = questions(h, usual(h)), n = h.around, a = h.area?.split(', ')[0], c = a && D.circle[a], m = a && D.plot_rates[a];
    const plotish = h.deal === 'buy' && ['plot', 'house', 'farm'].includes(h.kind);
    openCard(`<div class="k row"><span>${h.src === 'yt' ? 'From a dealer’s YouTube video' : `Magicbricks, ${h.by || 'listing'}`}</span><button class="iconbtn" id="c-close" aria-label="Close">×</button></div>
      <h2>${esc(homeTitle(h))}</h2><div class="meta">${esc([h.area, h.city, h.km != null && `${h.km} km from the city centre`].filter(Boolean).join(' · '))}</div>
      ${h.title ? `<p class="fine">“${esc(h.title)}”</p>` : ''}
      ${table([['Price', h.price ? `<b>${priceText(h)}</b>${h.calc ? ' <small>rate × size</small>' : ''}` : 'Not stated'], ['Rate', h.rate && `${inr(h.rate)} per gaj`], ['Size', esc(sizeLabel(h))], ['Road', h.road_ft ? `${h.road_ft} ft` : h.road ? `${h.road} m` : h.road_listed ? `${h.road_listed} listed as metres, probably feet` : null], ['Facing', esc(h.facing)], ['Ownership', esc(h.own)], ['Furnishing', esc(h.furnished)], ['RERA', h.rera && 'Mentioned. Check the number on the RERA site.'], ['Posted', h.date], ['Same home posted', h.same && `${h.same} times`]])}
      ${w.length ? `<h4>Ask the seller</h4><ul class="warns">${w.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <h4>The land around ${esc((h.at_society && h.society) || a || 'it')}</h4>${n ? table([['Height', `${n.elev.toLocaleString('en-IN')} m above sea level`], ['Low ground by a river', `${n.low}% of the area`], ['Forest, park, military', `${n.green}% of the area`], ['Residential in the plan', n.home != null ? `${n.home}% of the area (${n.plan}${n.plan === 2041 ? ' draft' : ''})` : 'No plan data here']]) : ''}<p class="fine">${h.at_society ? 'Within 700 m of the society’s pin. The exact building or plot is not public.' : `${n ? 'Within 700 m of the area’s centre.' : h.lat ? '' : 'The video names no area we know.'} The exact spot is not public.`} Ask the seller for a map pin, then click that spot on the map for its own land report.</p>
      ${plotish && (c || m) ? `<h4>Prices around ${esc(a)}</h4>${table([['Asking, middle of ' + (m?.[0] || 0) + ' plots', m && `${inr(m[1])} per gaj`], ['Government circle rate', c && `${span(c)} per gaj`]])}` : ''}
      ${h.deal === 'buy' && h.lat ? nearby(h.lat, h.lng) : ''}
      <div class="links"><a class="btnlink" href="${esc(h.url)}" target="_blank" rel="noopener">${h.src === 'yt' ? 'Watch the video' : 'Open the listing'}</a>
      ${h.lat ? `<a class="btnlink" href="https://www.google.com/maps/search/?api=1&query=${h.lat},${h.lng}" target="_blank" rel="noopener">${h.at_society ? 'Society' : 'Area'} on Google Maps</a>` : ''}</div>
      <div class="fine">Contact details are on the ${h.src === 'yt' ? 'video' : 'listing'} page.</div>`);
    const map = getMap();
    if (fly && map && h.lat) map.flyTo({ center: [h.lng, h.lat], zoom: 13.6, duration: 1600, essential: true, offset: innerWidth <= 700 ? [0, -120] : [-150, 0] });
    mark(h.lat ? [h.lng, h.lat] : null);
  }
  function openMany(hs) {
    openCard(`<div class="k row"><span>${hs.length} homes at this point</span><button class="iconbtn" id="c-close" aria-label="Close">×</button></div><ol class="results" id="c-many"></ol>`);
    $('c-many').replaceChildren(...hs.sort(HOME_SORTS[sort]).slice(0, 60).map(row));
  }
  function mark(at) { getMap()?.getSource('home-sel')?.setData({ type: 'FeatureCollection', features: at ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: at } }] : [] }); }

  // the middle asking rate for plots in a home's area
  function usual(h) { const m = h.deal === 'buy' && h.area && D?.plot_rates[h.area.split(', ')[0]]; return m && m[0] >= 5 ? m[1] : null; }

  // ---------- map ----------
  const collection = () => ({ type: 'FeatureCollection', features: view !== 'homes' ? [] : list.filter((h) => h.lat).map((h) => ({ type: 'Feature', properties: { id: h.id, kind: h.kind }, geometry: { type: 'Point', coordinates: [h.lng, h.lat] } })) });
  const paint = () => getMap()?.getSource('homes')?.setData(collection());
  let ready = false;
  function addLayers() {
    const map = getMap();
    ready = true;
    map.addSource('homes', { type: 'geojson', data: collection(), cluster: true, clusterRadius: 34, clusterMaxZoom: 17, maxzoom: 18 });
    map.addSource('home-sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'home-cluster', type: 'circle', source: 'homes', filter: ['has', 'point_count'], paint: { 'circle-color': '#26221b', 'circle-stroke-color': '#ffb454', 'circle-stroke-width': 1.5, 'circle-radius': ['step', ['get', 'point_count'], 12, 10, 15, 50, 20, 200, 26] } });
    map.addLayer({ id: 'home-count', type: 'symbol', source: 'homes', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#ffe9c9' } });
    map.addLayer({ id: 'home-dot', type: 'circle', source: 'homes', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': ['match', ['get', 'kind'], ...Object.entries(KIND_COLOR).flat(), '#ffffff'], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 16, 9], 'circle-stroke-color': '#111', 'circle-stroke-width': 1.5 } });
    map.addLayer({ id: 'home-ring', type: 'circle', source: 'home-sel', paint: { 'circle-radius': 15, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
    for (const l of ['home-dot', 'home-cluster']) { map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer')); map.on('mouseleave', l, () => (map.getCanvas().style.cursor = '')); }
    map.on('click', async (e) => {
      const hit = (ls) => map.queryRenderedFeatures(e.point, { layers: ls.filter((l) => map.getLayer(l)) })[0];
      const f = hit(['home-dot', 'home-cluster']), n = !f && hit(['np-dot', 'nc-dot', 'np-line']);
      if (n) return openNews(n, [e.lngLat.lng, e.lngLat.lat]);
      if (f?.properties.cluster) {
        const src = map.getSource('homes'), z = await src.getClusterExpansionZoom(f.properties.cluster_id);
        if (z <= 17) return void map.easeTo({ center: f.geometry.coordinates, zoom: z + 0.3 });
        const ids = new Set((await src.getClusterLeaves(f.properties.cluster_id, 500, 0)).map((x) => x.properties.id));
        return openMany(list.filter((h) => ids.has(h.id)));
      }
      if (f) return open(list.find((h) => h.id === f.properties.id), false);
      if ((view === 'homes' || land) && !(view === 'soc' && hit(['bld', 'site-fill', 'glow']))) report(e.lngLat);
    });
    // anything ticked while the map was still loading
    setNews(); setNature();
    if (land) setLand(land);
  }

  // ---------- land layers ----------
  async function setLand(k) {
    land = k;
    await load();
    const map = getMap();
    document.querySelectorAll('#land-menu [data-land]').forEach((b) => { b.classList.toggle('on', b.dataset.land === k); b.setAttribute('aria-pressed', b.dataset.land === k); });
    const op = $('land-op').value / 100, before = map?.getLayer('home-cluster') ? 'home-cluster' : undefined;
    if (ready && gov) for (const [id, o] of Object.entries(gov.overlays)) {
      const on = id === k || (k === 'plan2031' && id.startsWith('sheet-')), lid = `land-${id}`;
      if (on && !map.getSource(lid)) {
        map.addSource(lid, { type: 'image', url: base + o.url, coordinates: o.coordinates });
        map.addLayer({ id: lid, type: 'raster', source: lid, ...(id.startsWith('sheet-') ? { minzoom: 12 } : {}), paint: { 'raster-fade-duration': 0 } }, before);
      }
      if (map.getLayer(lid)) { map.setLayoutProperty(lid, 'visibility', on ? 'visible' : 'none'); map.setPaintProperty(lid, 'raster-opacity', op); }
    }
    const L = LAND[k];
    $('land-key').hidden = !L;
    document.body.classList.toggle('has-land', !!L);
    if (L) $('land-key').innerHTML = `<div class="k row">${L.name}<button class="iconbtn" id="land-x" aria-label="Turn off">×</button></div><div class="keys">${L.key.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div><p class="fine">${L.note} ${L.src ? `<a href="${L.src}" target="_blank" rel="noopener">Official source</a>` : ''}</p><p class="fine">Click any spot for its land report.</p>`;
    if (L) $('land-x').onclick = () => setLand('');
  }
  async function setNature() {
    const map = getMap(), on = { forest: $('land-forest').checked, river: $('land-river').checked };
    if (!ready) return;
    if (!map.getSource('nature')) {
      if (!on.forest && !on.river) return;
      map.addSource('nature', { type: 'geojson', data: `${base}gov/land.geojson` });
      const kind = (...k) => ['in', ['get', 'kind'], ['literal', k]], at = map.getLayer('home-cluster') ? 'home-cluster' : undefined;
      map.addLayer({ id: 'nat-forest', type: 'fill', source: 'nature', filter: kind('forest', 'protected', 'reserved'), paint: { 'fill-color': ['match', ['get', 'kind'], 'protected', '#1f9d55', 'reserved', '#d0564f', '#4fae5b'], 'fill-opacity': ['match', ['get', 'kind'], 'reserved', 0.4, 0.28] } }, at);
      map.addLayer({ id: 'nat-forest-line', type: 'line', source: 'nature', filter: kind('protected', 'reserved'), paint: { 'line-color': ['match', ['get', 'kind'], 'reserved', '#ff8a80', '#4be38a'], 'line-width': 1.4, 'line-dasharray': [3, 2] } }, at);
      map.addLayer({ id: 'nat-water', type: 'fill', source: 'nature', filter: kind('water'), paint: { 'fill-color': '#3b9bff', 'fill-opacity': 0.55 } }, at);
      map.addLayer({ id: 'nat-river', type: 'line', source: 'nature', filter: kind('river', 'stream'), paint: { 'line-color': '#3b9bff', 'line-width': ['match', ['get', 'kind'], 'river', 2.6, 1.1] } }, at);
      map.addLayer({ id: 'nat-name', type: 'symbol', source: 'nature', filter: ['all', ['has', 'name'], ['!=', ['get', 'name'], null]], minzoom: 10.5, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'symbol-placement': ['match', ['geometry-type'], 'LineString', 'line', 'point'] }, paint: { 'text-color': '#cfeaff', 'text-halo-color': '#0b1622', 'text-halo-width': 1.2 } }, at);
    }
    for (const l of ['nat-forest', 'nat-forest-line']) map.setLayoutProperty(l, 'visibility', on.forest ? 'visible' : 'none');
    for (const l of ['nat-water', 'nat-river']) map.setLayoutProperty(l, 'visibility', on.river ? 'visible' : 'none');
    map.setLayoutProperty('nat-name', 'visibility', on.forest || on.river ? 'visible' : 'none');
  }

  // ---------- projects, notices and MDDA cases ----------
  const day = (d) => new Date(`${d}T12:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const sources = (s) => s.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join(' · ');
  const badge = (s) => `<span class="st" style="--c:${STATUS[s][1]}">${STATUS[s][0]}</span>`;
  const projectBody = (p) => `<p>${esc(p.text)}</p><p><b>For a buyer:</b> ${esc(p.buyer)}</p><p class="fine">Status as of ${day(p.asof)}. ${sources(p.src)}</p>`;
  const caseRows = (cs) => `<ul class="cases">${cs.map((c) => `<li>${esc(c.address || 'No address given')}<small>Case ${esc(c.case)}${c.date ? `, order of ${day(c.date)}` : ''}</small></li>`).join('')}</ul>`;
  const CASE_NOTE = 'Pins mark the area, not the plot. MDDA may have settled some cases since. <a href="https://mddaonline.in/index.php/illegal-unauthorized-plotting/" target="_blank" rel="noopener">MDDA lists</a>';
  function newsList() {
    $('h-projects').innerHTML = news.projects.map((p, i) => `<details class="np"><summary>${esc(p.name)} ${badge(p.status)}</summary>${projectBody(p)}${p.at ? `<button class="linkbtn" data-p="${i}">Show on the map</button>` : '<p class="fine">Its exact place is not public, so it is not on the map.</p>'}</details>`).join('');
    $('h-projects').querySelectorAll('[data-p]').forEach((b) => (b.onclick = async () => {
      const p = news.projects[b.dataset.p];
      $('land-projects').checked = true; await setNews();
      getMap()?.flyTo({ center: [p.at[1], p.at[0]], zoom: 12.5, duration: 1400, essential: true });
      if (innerWidth <= 700) document.body.classList.add('m-collapsed'); // the panel would cover the pin
      bubble([p.at[1], p.at[0]], `<b>${esc(p.name)}</b> ${badge(p.status)}${projectBody(p)}`);
    }));
    $('h-notices').innerHTML = news.notices.map((n) => `<details class="np"><summary>${esc(n.title)} <small>${day(n.date)}</small></summary><p>${esc(n.text)}</p><p><b>For a buyer:</b> ${esc(n.buyer)}</p><p class="fine">${sources(n.src)}</p></details>`).join('');
    const placed = casePlaces(news.cases).sort((a, b) => b.list.length - a.list.length);
    $('h-cases').innerHTML = `<p class="fine">${news.cases.length} illegal-plotting cases on MDDA’s website. MDDA does not pass building plans on such plots. ${CASE_NOTE}</p>${placed.map((g) => `<details class="np"><summary>${esc(g.area)} <small>${g.list.length}</small></summary>${caseRows(g.list)}</details>`).join('')}<details class="np"><summary>Place not clear <small>${news.cases.filter((c) => !c.lat).length}</small></summary>${caseRows(news.cases.filter((c) => !c.lat))}</details>`;
    $('news-made').textContent = day(news.made);
  }
  const bubble = (at, html) => { popup?.remove(); popup = new maplibregl.Popup({ maxWidth: '320px', className: 'land-pop' }).setLngLat(at).setHTML(html).addTo(getMap()); };
  async function setNews() {
    const map = getMap(), on = { np: $('land-projects').checked, nc: $('land-cases').checked };
    if (!ready || (!map.getSource('np') && !on.np && !on.nc)) return; // addLayers calls again once the map is ready
    if (!(await loadNews())) { for (const id of ['land-projects', 'land-cases']) $(id).checked = false; return toast('Could not load projects and cases.'); }
    if (!map.getSource('np')) {
      const f = (geometry, properties) => ({ type: 'Feature', properties, geometry }), color = ['match', ['get', 's'], ...Object.entries(STATUS).flatMap(([k, v]) => [k, v[1]]), '#ffffff'];
      const pins = news.projects.flatMap((p, i) => [p.at, p.to].filter(Boolean).map(([y, x]) => f({ type: 'Point', coordinates: [x, y] }, { i, s: p.status, n: p.name })));
      const roads = news.projects.flatMap((p, i) => (p.line ? [f({ type: 'MultiLineString', coordinates: p.line }, { i, s: p.status })] : []));
      const places = casePlaces(news.cases);
      map.addSource('np', { type: 'geojson', data: { type: 'FeatureCollection', features: [...pins, ...roads] } });
      map.addSource('nc', { type: 'geojson', data: { type: 'FeatureCollection', features: places.map((g) => f({ type: 'Point', coordinates: [g.lng, g.lat] }, { a: g.area, c: g.list.length })) } });
      const font = { 'text-font': ['Noto Sans Regular'], 'text-size': 12 };
      map.addLayer({ id: 'nc-dot', type: 'circle', source: 'nc', paint: { 'circle-color': '#c5221f', 'circle-opacity': 0.85, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5, 'circle-radius': ['interpolate', ['linear'], ['get', 'c'], 1, 9, 13, 18] } });
      map.addLayer({ id: 'nc-n', type: 'symbol', source: 'nc', layout: { ...font, 'text-field': ['to-string', ['get', 'c']], 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
      map.addLayer({ id: 'np-line', type: 'line', source: 'np', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': color, 'line-width': 5, 'line-opacity': 0.8, 'line-dasharray': [2, 1] } });
      map.addLayer({ id: 'np-dot', type: 'circle', source: 'np', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': color, 'circle-radius': 9, 'circle-stroke-color': '#111', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'np-name', type: 'symbol', source: 'np', filter: ['==', ['geometry-type'], 'Point'], layout: { ...font, 'text-field': ['get', 'n'], 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': '#ffffff', 'text-halo-color': '#111', 'text-halo-width': 1.6 } });
      for (const l of ['nc-dot', 'np-dot', 'np-line']) { map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer')); map.on('mouseleave', l, () => (map.getCanvas().style.cursor = '')); }
    }
    for (const l of ['nc-dot', 'nc-n']) map.setLayoutProperty(l, 'visibility', on.nc ? 'visible' : 'none');
    for (const l of ['np-line', 'np-dot', 'np-name']) map.setLayoutProperty(l, 'visibility', on.np ? 'visible' : 'none');
  }
  function openNews(f, at) {
    if (f.layer.id === 'nc-dot') return bubble(f.geometry.coordinates, `<b>Illegal plotting near ${esc(f.properties.a)}</b>${caseRows(news.cases.filter((c) => c.lat && c.area === f.properties.a))}<p class="fine">${CASE_NOTE}</p>`);
    const p = news.projects[f.properties.i];
    bubble(at, `<b>${esc(p.name)}</b> ${badge(p.status)}${projectBody(p)}`);
  }
  /** What the government has planned or ordered near a point, as short lines for a card or a report. */
  function nearby(lat, lng) {
    if (!news) return '';
    const cs = casesNear(news.cases, lat, lng), ps = projectsNear(news.projects, lat, lng).filter((p) => p.status !== 'open');
    if (!cs.length && !ps.length) return '';
    return `<h4>Projects and MDDA cases near here</h4>${ps.map((p) => `<details class="np"><summary>${esc(p.name)} ${badge(p.status)}</summary>${projectBody(p)}</details>`).join('')}${cs.length ? `<details class="np"><summary>${cs.length} illegal-plotting case${cs.length > 1 ? 's' : ''} in this area</summary>${caseRows(cs)}<p class="fine">${CASE_NOTE}</p></details>` : ''}`;
  }

  // land report for any clicked spot, read from two packed pictures
  const pixels = async (url) => {
    const im = new Image();
    im.src = url;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = im.width; c.height = im.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    return g;
  };
  async function report({ lng, lat }) {
    await load();
    if (!gov) return;
    const at = lookupCell(lng, lat, gov.lookup);
    if (!at) return toast('This spot is outside the 30 km area.');
    pics ||= Promise.all(['lookup-a.png', 'lookup-b.png'].map((f) => pixels(`${base}gov/${f}`)));
    const [a, b] = await pics.catch(() => ((pics = null), []));
    if (!a) return toast('Could not load the land data.');
    const f = decodeLand(a.getImageData(...at, 1, 1).data, b.getImageData(...at, 1, 1).data), w = warnings(f);
    popup?.remove();
    popup = new maplibregl.Popup({ maxWidth: '300px', className: 'land-pop' }).setLngLat([lng, lat]).setHTML(`<b>Land report</b><div class="fine">${lat.toFixed(5)}, ${lng.toFixed(5)}</div>${table(facts(f))}${w.length ? `<ul class="warns">${w.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${nearby(lat, lng)}
      <div class="links"><a href="https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}" target="_blank" rel="noopener">Google Maps</a><a href="https://earth.google.com/web/@${lat.toFixed(6)},${lng.toFixed(6)},${f.elev}a,900d,35y,0h,55t,0r" target="_blank" rel="noopener">Google Earth</a><a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lng.toFixed(6)}" target="_blank" rel="noopener">Street View</a></div><div class="fine">A first check only. Zones can be off by 60 m or more. Confirm with MDDA and the revenue record before paying.</div>`).addTo(getMap());
  }

  async function setView(v) {
    view = v;
    store.set('ff-view', v);
    document.body.classList.toggle('v-homes', v === 'homes');
    document.querySelectorAll('#f-view button').forEach((b) => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); });
    closeCard();
    popup?.remove();
    mark(null);
    onView(v);
    if (v === 'homes') { await load(); draw(); apply(); } else paint();
  }

  bind();
  document.querySelectorAll('#land-menu [data-land]').forEach((b) => (b.onclick = () => setLand(b.dataset.land === land ? '' : b.dataset.land)));
  $('land-op').oninput = () => setLand(land);
  for (const id of ['land-forest', 'land-river']) $(id).onchange = setNature;
  for (const id of ['land-projects', 'land-cases']) $(id).onchange = setNews;
  return { load, addLayers, setView, setLand, clear: () => mark(null), get view() { return view; }, get list() { return list; } };
}
