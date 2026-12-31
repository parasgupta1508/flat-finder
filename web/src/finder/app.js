// Dehradun Property Finder: filters and map layers on the left, map in the middle, matching homes on the right.
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import { formatINR } from '../filters.js';
import { HOME_KINDS, STATUS, casePlaces, casesNear, decodeLand, homeTitle, lookupCell, projectsNear, rateSearch, sizeLabel, warnings } from '../homes.js';
import { CHECKS, DEFAULTS, GROUPS, inUse, LOC, PREFS, PRIORITIES, SETTINGS, SORTS, SOURCES, grouped, ownFind, prepare, ring, search, shortlist, spots } from './logic.js';
import { ALL, LAYERS, addLayer, dropLayer, point, priceColor, setStrength } from './layers.js';

const $ = (id) => document.getElementById(id), BASE = 'data/';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inr = (v) => `₹${Math.round(v).toLocaleString('en-IN')}`, num = (v) => (v || 0).toLocaleString('en-IN'), pl = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const link = (u, t) => (/^https?:/.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(`dpf-${k}`)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(`dpf-${k}`, JSON.stringify(v)); } catch { /* private window */ } } };
const day = (d) => new Date(`${d}T12:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const toast = (t) => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => ($('toast').hidden = true), 3200); };

let D, gov, news, rates, map, items = [], byId = new Map(), list = [], ready = false, spot = null, tab = store.get('tab', 'best'), best = { pick: [], fit: 0 }, openId = null, pics = null, popup = null, areaAt = {};
let c = { ...DEFAULTS, ...store.get('filters3', {}), q: '' };
let on = store.get('layers', ['forest', 'protected', 'reserved', 'river']), base = store.get('base', 'map'), strength = store.get('strength', 65), sort = store.get('sort', 'new'), group = store.get('group', 'src');
const saved = new Set(store.get('saved', [])), hidden = new Set(store.get('hidden', [])), openGroups = new Map();
let mine = store.get('mine', []), prefs = { ...PREFS, ...store.get('prefs', {}) }, side = 'filters';
for (const k in prefs.weight) prefs.weight[k] = Math.min(2, prefs.weight[k]);
const per = () => (c.mode === 'buy' ? 1e5 : 1e3);   // prices are typed in lakh, rents in thousands

// ---------- left: filters ----------
const flip = (a, v) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);
function buttons(el, opts, isOn, click) {
  el.replaceChildren(...opts.map(([v, label]) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = label; b.className = isOn(v) ? 'on' : ''; b.setAttribute('aria-pressed', isOn(v)); b.onclick = () => click(v); return b; }));
}
const tick = (attr, checked, name, small, n, color, cls = '') => `<label class="tick ${cls}"><input type="checkbox" ${attr} ${checked ? 'checked' : ''}>${color ? `<i class="sw dt" style="background:${color}"></i>` : ''}<span>${name}${small ? `<small>${small}</small>` : ''}</span>${n != null ? `<b class="n">${num(n)}</b>` : ''}</label>`;
const change = (p) => { c = { ...c, ...p }; spot = null; apply(); };

function drawFilters(n) {
  buttons($('mode'), [['buy', 'Buy'], ['rent', 'Rent']], (v) => c.mode === v, (v) => change({ mode: v, min: null, max: null }));
  buttons($('kinds'), Object.entries(HOME_KINDS).map(([k, t]) => [k, `${t}<small>${num(n.kinds[k] || 0)}</small>`]), (v) => c.kinds.includes(v), (v) => change({ kinds: flip(c.kinds, v) }));
  buttons($('bhk'), [1, 2, 3, 4, 5].map((v) => [v, v === 5 ? '5+' : v]), (v) => c.bhk.includes(v), (v) => change({ bhk: flip(c.bhk, v) }));
  $('bhk-row').hidden = c.kinds.length > 0 && !c.kinds.some((k) => ['house', 'flat', 'floor'].includes(k));
  $('unit').textContent = c.mode === 'buy' ? '₹ lakh' : '₹ thousand';
  for (const k of ['min', 'max']) if (document.activeElement !== $(k)) $(k).value = c[k] ? c[k] / per() : '';
  const steps = c.mode === 'buy' ? [[null, 3e6, 'To 30 L'], [3e6, 6e6, '30–60 L'], [6e6, 1e7, '60 L–1 Cr'], [1e7, 2e7, '1–2 Cr'], [2e7, null, '2 Cr+']] : [[null, 12e3, 'To 12k'], [12e3, 25e3, '12–25k'], [25e3, null, '25k+']];
  const same = ([a, b]) => c.min === a && c.max === b;
  buttons($('quick'), steps.map((x) => [x, x[2]]), same, (x) => change(same(x) ? { min: null, max: null } : { min: x[0], max: x[1] }));
  for (const k of ['minGaj', 'maxGaj', 'q']) if (document.activeElement !== $(k)) $(k).value = c[k] ?? '';
  $('km').value = c.km; $('by').value = c.by; $('days').value = c.days; $('days-note').hidden = !c.days; $('said').checked = c.said;

  $('loc').innerHTML = Object.entries(LOC).map(([k, l]) => tick(`data-loc="${k}"`, c.loc.includes(k), l.name, l.tip, n.loc[k] || 0, l.color)).join('');
  const box = $('src').querySelector('.channels'), at = box?.scrollTop, chOpen = $('src').querySelector('details')?.open;
  $('src').innerHTML = Object.entries(GROUPS).map(([g, name]) => {
    const ks = Object.keys(SOURCES).filter((k) => SOURCES[k].group === g && (k !== 'fb' && k !== 'ig' && k !== 'my' ? true : mine.some((m) => m.src === k)));
    if (!ks.length) return '';
    return tick(`data-group="${g}"`, ks.every((k) => c.src.includes(k)), name, '', null, null, 'gh') + ks.map((k) => tick(`data-src="${k}"`, c.src.includes(k), SOURCES[k].name, '', n.src[k] || 0, SOURCES[k].color, 'sub')).join('')
      + (g === 'social' ? `<details class="mini sub" ${chOpen ? 'open' : ''}><summary>Choose channels (${D.channels.length})</summary><div class="row"><button class="link" data-ch="all">Show all</button><button class="link" data-ch="none">Hide all</button></div><div class="channels">${D.channels.map(([d]) => tick(`data-channel="${esc(d)}"`, !c.channelsOff.includes(d), esc(d), '', n.channel[d] || 0)).join('')}</div></details>` : '');
  }).join('');
  if (at) $('src').querySelector('.channels').scrollTop = at;
  for (const i of $('src').querySelectorAll('[data-group]')) { const ks = Object.keys(SOURCES).filter((k) => SOURCES[k].group === i.dataset.group), some = ks.some((k) => c.src.includes(k)); i.indeterminate = some && !i.checked; }

  buttons($('setting'), Object.entries(SETTINGS).map(([k, s]) => [k, `${s.name}<small>${num(n.setting[k])}</small>`]), (v) => c.setting.includes(v), (v) => change({ setting: flip(c.setting, v) }));
  $('avoid').innerHTML = Object.entries(CHECKS).map(([k, x]) => tick(`data-avoid="${k}"`, c.avoid.includes(k), x.name, `Source: ${x.src}`)).join('') + tick('data-flag="cases"', c.cases, 'Illegal plotting case within 1.2 km', 'Source: MDDA lists') + tick('data-flag="odd"', c.odd, 'Price looks like a typing mistake', 'Source: our check');

  const all = Object.keys(LOC).length;
  const says = (id, t, off) => { $(id).textContent = t || off; $(id).className = t ? 'set' : ''; };
  says('s-loc', [c.km && `${c.km} km`, c.loc.length < all && `${c.loc.length} of ${all}`].filter(Boolean).join(', '), 'Any');
  says('s-seller', [c.by && $('by').selectedOptions[0].text, c.days && `${c.days} days`].filter(Boolean).join(', '), 'Any');
  says('s-src', (c.channelsOff.length || Object.keys(SOURCES).some((k) => !c.src.includes(k))) && 'Some hidden', 'All');
  says('s-setting', c.setting.map((k) => SETTINGS[k].name).join(', '), 'Any');
  const av = c.avoid.length + c.cases + c.odd;
  says('s-avoid', av && `${av} hidden`, 'None');
  const used = inUse(c, formatINR);
  $('applied').replaceChildren(...used.map(({ label, patch }) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', `Remove filter: ${label}`); b.onclick = () => change(patch); return b; }));
  $('applied').hidden = $('reset').hidden = !used.length;
  drawSide(used.length);
  const term = [c.q || 'Dehradun', c.kinds.length === 1 ? HOME_KINDS[c.kinds[0]] : 'property', 'for sale'].join(' ');
  $('outside').innerHTML = [['99acres', '99acres.com'], ['Housing.com', 'housing.com'], ['OLX', 'olx.in'], ['Facebook', 'facebook.com'], ['Instagram', 'instagram.com']].map(([t, s]) => `<a target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(`site:${s} ${term} ${c.q ? 'Dehradun' : ''}`)}">${t}</a>`).join('');
}
function drawSide(used = inUse(c).length) {
  buttons($('side'), [['filters', `Filters${used ? ` (${used})` : ''}`], ['layers', `Map layers (${on.length})`], ['facts', 'Rates, news']], (v) => side === v, (v) => { side = v; drawSide(); $('side').querySelector('.on').focus({ preventScroll: true }); });
  document.querySelectorAll('[data-side]').forEach((x) => (x.hidden = x.dataset.side !== side));
}
function bindFilters() {
  $('loc').onchange = (e) => change({ loc: flip(c.loc, e.target.dataset.loc) });
  $('src').onchange = ({ target: { dataset: d, checked } }) => {
    if (d.group) { const ks = Object.keys(SOURCES).filter((k) => SOURCES[k].group === d.group); change({ src: checked ? [...new Set([...c.src, ...ks])] : c.src.filter((k) => !ks.includes(k)) }); }
    if (d.src) change({ src: flip(c.src, d.src) });
    if (d.channel != null) change({ channelsOff: flip(c.channelsOff, d.channel) });
  };
  $('src').onclick = ({ target: { dataset: d } }) => { if (d.ch) change({ channelsOff: d.ch === 'all' ? [] : D.channels.map(([x]) => x) }); };
  $('avoid').onchange = ({ target: { dataset: d, checked } }) => change(d.avoid ? { avoid: flip(c.avoid, d.avoid) } : { [d.flag]: checked });
  $('said').onchange = (e) => change({ said: e.target.checked });
  for (const k of ['min', 'max', 'minGaj', 'maxGaj']) $(k).oninput = (e) => change({ [k]: Math.round(+e.target.value * (k.length > 3 ? 1 : per())) || null });
  $('prefs').onchange = (e) => setPrefs({ weight: { ...prefs.weight, [e.target.dataset.w]: +e.target.value } });
  $('km').onchange = (e) => change({ km: +e.target.value });
  $('size').onchange = (e) => setPrefs({ size: +e.target.value });
  $('prefs-reset').onclick = () => setPrefs(PREFS);
  let wait;
  $('q').oninput = (e) => { clearTimeout(wait); wait = setTimeout(() => change({ q: e.target.value.trim() }), 150); };
  $('by').onchange = (e) => change({ by: e.target.value });
  $('days').onchange = (e) => change({ days: +e.target.value });
  $('reset').onclick = () => { $('q').value = ''; change({ ...DEFAULTS }); };
  $('sort').replaceChildren(...Object.entries(SORTS).map(([k, [n]]) => new Option(n, k)));
  $('sort').value = sort; $('group').value = group;
  $('sort').onchange = (e) => { store.set('sort', (sort = e.target.value)); drawList(); };
  $('group').onchange = (e) => { store.set('group', (group = e.target.value)); openGroups.clear(); drawList(); };
  $('inview').onchange = drawList;
  document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => pane(b.dataset.p)));
  $('rate-q').oninput = (e) => circle(e.target.value.trim());
  $('add').onclick = () => { $('own-error').textContent = ''; $('own').showModal(); };
  $('own').querySelector('form').onsubmit = (e) => {
    if (e.submitter?.value !== 'ok') return;
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)), { home, error } = ownFind(f, areaAt);
    if (error) return void ($('own-error').textContent = error);
    mine = [...mine, home]; store.set('mine', mine); e.target.reset(); $('own').close();
    addItems([home]); if (!c.kinds.includes(home.kind) && c.kinds.length) c.kinds = [...c.kinds, home.kind];
    if (!c.src.includes(home.src)) c.src = [...c.src, home.src];
    apply(); show(home.id);
  };
}
function setPrefs(p) { prefs = { ...prefs, ...p }; store.set('prefs', prefs); tab = 'best'; spot = null; closeDetail(); drawPrefs(); apply(); }
function drawPrefs() {
  const focus = document.activeElement?.dataset?.w;
  $('prefs').innerHTML = Object.entries(PRIORITIES).map(([k, p]) => { const w = prefs.weight[k] || 0; return `<label class="pref ${w ? 'set' : ''}"><span>${p.name}</span><select data-w="${k}">${['Off', 'Some', 'A lot'].map((t, i) => `<option value="${i}" ${i === w ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`; }).join('');
  if (focus) $('prefs').querySelector(`[data-w="${focus}"]`)?.focus({ preventScroll: true });
  $('size').value = prefs.size;
  const by = Object.entries(prefs.weight).filter(([k, w]) => w && PRIORITIES[k]).sort((a, b) => b[1] - a[1]).map(([k]) => PRIORITIES[k].name.toLowerCase());
  $('s-prefs').textContent = by.length ? `Ranked by ${by.slice(0, 3).join(', ')}${by.length > 3 ? ` and ${by.length - 3} more` : ''}` : 'Not ranked by anything';
}
const pane = (p) => { document.body.dataset.pane = p; if (p === 'map') map?.resize(); };

// ---------- right: matching properties ----------
const priceText = (h) => (h.price ? `${h.calc ? '~' : ''}${formatINR(h.price)}${h.deal === 'rent' ? ' a month' : ''}` : h.rate ? `${inr(h.rate)} a gaj` : 'Price not given');
const locTag = (h) => `<span class="loc ${h.loc === 'building' || h.loc === 'pin' ? '' : 'vague'}" style="--c:${LOC[h.loc].color}">${LOC[h.loc].short}</span>`;
const srcText = (h) => [SOURCES[h.src].name, ...Object.keys(h.also || {}).map((s) => SOURCES[s].name)].join(' + ');
const evTags = (h) => h.ev.filter((e) => e.said || c.setting.includes(e.k)).map((e) => `<span class="ev ${e.said ? '' : 'guess'}" title="${esc(e.said ? 'The seller says so' : `The land suggests it: ${e.why}`)}">${e.name}${e.said ? '' : '?'}</span>`).join('');
const whyList = (r) => `<ul class="why">${r.good.map((t) => `<li class="y">${esc(t)}</li>`).join('')}${r.bad.map((t) => `<li class="n">${esc(t)}</li>`).join('')}${r.unknown.length ? `<li class="u">Not checked: ${esc(r.unknown.join(', ').toLowerCase())}</li>` : ''}</ul>`;
const whyLine = (r) => `<p class="brief">${r.good.length ? `<span class="y">${esc(r.good.join(' · '))}</span>` : ''}${r.bad.length ? `<span class="n">${esc(r.bad.join(' · '))}</span>` : ''}</p>`;
function card(h, r, i) {
  r = r?.good ? r : null;
  const el = document.createElement('div');
  el.className = 'card';
  el.innerHTML = `<button class="open"><div class="top">${r ? `<span class="rank">${i + 1}</span>` : ''}<span class="price">${priceText(h)}</span>${h.price && h.rate ? `<small>${inr(h.rate)}/gaj</small>` : ''}${r ? `<span class="score">${r.score}% fit</span>` : ''}</div>
    <div class="t">${esc(homeTitle(h))}${sizeLabel(h) ? ` · ${esc(sizeLabel(h))}` : ''}</div>
    <div class="tags">${locTag(h)}${h.society && h.area ? `<span>${esc(h.area.split(', ')[0])}</span>` : ''}<span>${esc(h.src === 'yt' && h.dealer ? `YouTube · ${h.dealer}` : srcText(h))}</span>${h.date ? `<span>${day(h.date)}</span>` : ''}${evTags(h)}${h.ask.length ? `<span class="warn">${pl(h.ask.length, 'thing')} to ask</span>` : ''}</div>${r ? whyLine(r) : ''}</button>
    <div class="acts"><button data-a="save" class="${saved.has(h.id) ? 'on' : ''}" title="Save" aria-label="Save" aria-pressed="${saved.has(h.id)}">${saved.has(h.id) ? '♥' : '♡'}</button><button data-a="hide" title="${hidden.has(h.id) ? 'Bring back' : 'Hide this property'}" aria-label="${hidden.has(h.id) ? 'Bring back' : 'Hide this property'}">${hidden.has(h.id) ? '↺' : '✕'}</button></div>`;
  el.querySelector('.open').onclick = () => show(h.id);
  el.onmouseenter = () => mark(h);
  el.querySelector('.acts').onclick = (e) => { const a = e.target.dataset.a; if (a) toggle(a === 'save' ? saved : hidden, a === 'save' ? 'saved' : 'hidden', h.id); };
  return el;
}
function toggle(set, k, id) { set.has(id) ? set.delete(id) : set.add(id); store.set(k, [...set]); if (k === 'hidden' && set.has(id)) toast('Hidden. Find it under Saved.'); apply(); }

function visible() {
  let l = list;
  if (spot) l = l.filter((h) => spot.ids.has(h.id));
  else if ($('inview').checked && map) { const b = map.getBounds(); l = l.filter((h) => h.lat && b.contains([h.lng, h.lat])); }
  return [...l].sort(SORTS[sort][1]);
}
function drawList() {
  if (!D) return;
  buttons($('tabs'), [['best', 'Shortlist'], ['all', 'All'], ['zones', 'Areas'], ['saved', `Saved ${saved.size || ''}`]], (v) => tab === v, (v) => { store.set('tab', (tab = v)); spot = null; closeDetail(); drawList(); paint(); });
  $('best-tools').hidden = tab !== 'best';
  $('tools').hidden = $('inview-row').hidden = tab !== 'all';
  $('spot').hidden = !spot || tab !== 'all';
  const el = $('list');
  if (tab === 'best') {
    $('count').textContent = best.pick.length; $('count-word').textContent = `best of ${num(best.fit)}`; $('tab-n').textContent = num(best.pick.length);
    $('best-note').textContent = 'At most three homes per area and two per society. Homes with no price or no place are left out.';
    return el.replaceChildren(...(best.pick.length ? best.pick.map((r, i) => card(r.h, r, i)) : [note('Nothing matches these filters. Remove one above, or widen the price or size.')]));
  }
  if (tab === 'zones') { $('count').textContent = D.zones.length; $('count-word').textContent = 'areas'; return zoneList(el); }
  if (tab === 'saved') {
    const s = items.filter((h) => saved.has(h.id)), x = items.filter((h) => hidden.has(h.id));
    $('count').textContent = s.length; $('count-word').textContent = 'saved';
    el.replaceChildren(...(s.length ? s.map((h) => card(h)) : [note('Nothing saved yet. Press ♡ on a property to keep it here.')]));
    if (x.length) { const d = document.createElement('details'); d.className = 'grp'; d.innerHTML = `<summary>Hidden by you<b>${x.length}</b></summary>`; d.append(...x.map((h) => card(h))); el.append(d); }
    return;
  }
  const l = visible();
  if (spot) { $('spot').innerHTML = `<span>${esc(spot.title)}</span><button class="link">Show all</button>`; $('spot').querySelector('button').onclick = () => { spot = null; drawList(); }; }
  $('count').textContent = num(l.length); $('count-word').textContent = l.length === 1 ? 'property' : 'properties'; $('tab-n').textContent = num(l.length);
  if (!l.length) return el.replaceChildren(note('Nothing matches these filters. Remove one above, or widen the price or size.'));
  const gs = grouped(l, group), out = []; let under = '';
  gs.forEach((g, i) => {
    if (g.under && g.under !== under) { const b = document.createElement('div'); b.className = 'big'; b.textContent = under = g.under; out.push(b); }
    const st = openGroups.get(g.key) || { open: gs.length <= 6 || i < 3, n: gs.length === 1 ? 40 : 6 };
    openGroups.set(g.key, st);
    const d = document.createElement(g.name ? 'details' : 'div'), body = document.createElement('div');
    const fill = () => {
      body.replaceChildren(...g.items.slice(0, st.n).map((h) => card(h)));
      if (g.items.length > st.n) { const m = document.createElement('div'); m.className = 'more'; m.innerHTML = `<button class="link">Show more (${num(g.items.length - st.n)} left)</button>`; m.firstChild.onclick = () => { st.n += 40; fill(); }; body.append(m); }
    };
    if (g.name) { d.className = 'grp'; d.open = st.open; d.innerHTML = `<summary>${esc(g.name)}<b>${num(g.items.length)}</b></summary>`; d.ontoggle = () => { st.open = d.open; if (d.open && !body.childElementCount) fill(); }; }
    if (!g.name || st.open) fill();
    d.append(body); out.push(d);
  });
  el.replaceChildren(...out);
}
const note = (t) => { const p = document.createElement('p'); p.className = 'empty'; p.textContent = t; return p; };

function apply() {
  if (!D) return;
  store.set('filters3', { ...c, q: '' });
  const r = search(items, c, hidden);
  list = r.list;
  best = shortlist(list, prefs);
  drawFilters(r.n); drawList(); paint();
}

// ---------- one property ----------
const table = (rows, cls = '') => `<table class="${cls}">${rows.filter((r) => r && r[1]).map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
function nearby(lat, lng) {
  if (!news) return '';
  const p = projectsNear(news.projects, lat, lng), k = casesNear(news.cases, lat, lng);
  return `${p.length ? `<h3>Government projects within 1.5 km</h3><ul>${p.map((x) => `<li>${esc(x.name)}: ${STATUS[x.status][0].toLowerCase()}</li>`).join('')}</ul>` : ''}${k.length ? `<h3>${pl(k.length, 'illegal plotting case')} within 1.2 km</h3><p class="fine">Case pins mark areas, not plots. ${link('https://mddaonline.in/index.php/illegal-unauthorized-plotting/', 'Check the address in MDDA’s list')}</p>` : ''}`;
}
const pickOf = (id) => best.pick.find((x) => x.h.id === id);
function show(id, fly = true) {
  const h = byId.get(id);
  if (!h) return;
  openId = id;
  const g = h.around, a = h.area?.split(', ')[0], m = a && D.plot_rates[a], cr = a && D.circle[a], land = ['plot', 'house', 'farm'].includes(h.kind), name = h.society || a;
  const where = { building: `The map point is that of <b>${esc(h.society)}</b>. ${h.kind === 'plot' ? 'The plot inside it is not known: ask for the plot number.' : 'Ask for the block and flat number.'}`,
    pin: 'This listing has its own point, given by the seller. It can be rough. Ask for a live location before you travel.',
    named: `It names <b>${esc(h.society)}</b>, but we have no point for it. The map shows the area’s centre. Search the name on Google Maps.`,
    area: h.wide ? `Only “${esc(a)}” is given. That is a long road or a whole town, so it could be anywhere inside a circle ${Math.round(h.wide / 500)} km wide.` : `Only the area is given. It could be anywhere around ${esc(a)}. Ask the seller for a map pin.`,
    none: h.clash ? `${esc(h.clash)}. We do not trust either.` : 'It names no place we know. Ask the seller before anything else.' }[h.loc];
  const g2 = h.society ? `${h.society}, ${a || ''}, Dehradun` : null;
  $('detail').innerHTML = `<div class="row"><button class="link" id="back">← All properties</button><span class="acts" style="position:static"><button id="d-save" class="${saved.has(id) ? 'on' : ''}" aria-label="Save">${saved.has(id) ? '♥' : '♡'}</button></span></div>
    <h2>${esc(homeTitle(h))}</h2><p class="fine">${esc([h.area, h.city, h.km != null && `${h.km} km from the city centre`].filter(Boolean).join(' · '))}</p>
    <div class="locbox" style="--c:${LOC[h.loc].color}"><b>${LOC[h.loc].name}</b><br>${where}</div>
    ${table([['Price', `<b>${priceText(h)}</b>${h.calc ? ' <small>rate × size</small>' : ''}`], ['Old price', h.was && `${formatINR(h.was)} <small>left in the page address, now hidden by the seller</small>`], ['Rate', h.rate && `${inr(h.rate)} a gaj`], ['Size', esc(sizeLabel(h) || '')], ['Road', h.road_ft ? `${h.road_ft} ft` : h.road ? `${h.road} m` : ''], ['Facing', esc(h.facing || '')], ['Ownership', esc(h.own || '')], ['Furnishing', esc(h.furnished || '')], ['Seller', esc(h.dealer || h.by || '')], ['Posted', h.date ? day(h.date) : 'No date shown'], ['Same details posted', h.same > 1 && `${h.same} times. May be reposts, or several like plots.`], ['RERA', h.rera && 'Mentioned. Check the number on UK RERA.']])}
    ${h.title || h.text || h.note ? `<h3>${h.mine ? 'Your note' : 'In the seller’s words'}</h3><p>${esc(h.text || h.title || h.note)}</p>` : ''}
    <div class="btns">${link(h.url, h.src === 'yt' ? 'Watch the video' : `Open on ${SOURCES[h.src].name.replace(' (added by you)', '')}`)}${Object.entries(h.also || {}).map(([s, u]) => link(u, SOURCES[s].name)).join('')}${g2 ? link(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(g2)}`, 'Find by name on Google Maps') : ''}${h.lat ? link(`https://www.google.com/maps/search/?api=1&query=${h.lat},${h.lng}`, h.loc === 'pin' || h.loc === 'building' ? 'Point on Google Maps' : 'Area on Google Maps') : ''}</div>
    ${pickOf(id) ? `<h3>Why it is pick ${best.pick.indexOf(pickOf(id)) + 1}, ${pickOf(id).score}% fit</h3>${whyList(pickOf(id))}` : ''}
    ${h.ev.length ? `<h3>Views and setting</h3><ul>${h.ev.map((e) => `<li>${e.name}: ${[e.said && 'the seller says so', e.land && `the land suggests it, ${esc(e.why)}`].filter(Boolean).join('; ')}</li>`).join('')}</ul>` : ''}
    ${h.ask.length ? `<h3>Ask the seller</h3><ul class="warn">${h.ask.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <h3>The land ${h.loc === 'pin' ? 'within 100 m of the pin' : h.loc === 'building' ? 'within 250 m' : 'within 700 m of the area’s centre'}</h3>
    ${g ? table([['Height', `${num(g.elev)} m`], ['Nearest river', `about ${num(g.river)} m`], ['Low ground by a river', `${g.low}%`], ['Forest, park, military', `${g.green}%`], ['Steep, 15° or more', `${g.steep}%`], ['Residential in the plan', g.home != null ? `${g.home}% <small>${g.plan}${g.plan === 2041 ? ' draft' : ''}</small>` : 'No plan data here']]) : `<p class="fine">${h.wide ? 'Not checked: the place is too wide to judge.' : 'Not checked: no usable location, or outside our map.'}</p>`}
    <p class="fine">Heights: Copernicus. Rivers and forest: OpenStreetMap. Plan: MDDA. With a pin from the seller, click that spot on the map for its own report.</p>
    ${land && h.deal === 'buy' && (m || cr) ? `<h3>Prices around ${esc(a)}</h3>${table([[`Asking, middle of ${m?.[0]} plots`, m && `${inr(m[1])} a gaj`], ['Government circle rate', cr && `${inr(cr[0])}${cr[1] !== cr[0] ? ` to ${inr(cr[1])}` : ''} a gaj`]])}` : ''}
    ${h.lat && !h.wide ? nearby(h.lat, h.lng) : ''}${h.mine ? '<p><button class="link warn" id="d-del">Delete this entry</button></p>' : ''}`;
  $('detail').hidden = false; $('detail').scrollTop = 0;
  $('back').onclick = closeDetail; $('back').focus({ preventScroll: true });
  $('d-save').onclick = () => { toggle(saved, 'saved', id); show(id, false); };
  if (h.mine) $('d-del').onclick = () => { mine = mine.filter((x) => x.id !== id); store.set('mine', mine); items = items.filter((x) => x.id !== id); byId.delete(id); closeDetail(); apply(); };
  mark(h);
  pane(innerWidth <= 860 ? 'results' : document.body.dataset.pane);
  if (fly && h.lat) map?.flyTo({ center: [h.lng, h.lat], zoom: h.wide ? 11.6 : h.loc === 'area' || h.loc === 'named' ? 13.4 : 15, duration: 900 });
}
function closeDetail() { $('detail').hidden = true; openId = null; mark(null); }

function zoneList(el) {
  let g = '';
  el.innerHTML = `<p class="fine foot">From your own notes. Heights and prices are re-measured, because the notes’ heights were 200 to 450 m too low in the valley. Its scores, flood and legal claims are not used.</p>` + D.zones.map((z, i) => {
    const head = z.group !== g ? `<div class="big">${esc((g = z.group))}</div>` : '';
    return `${head}<div class="zone"><div class="row"><button class="link" data-z="${i}"><b>${esc(z.name)}</b></button><span>${z.seen.length > 1 ? `${inr(z.seen[2])}/gaj` : ''}</span></div><small>${[z.g && `${num(z.g.elev)} m high`, z.seen.length > 1 ? `most ask ${inr(z.seen[1])} to ${inr(z.seen[3])}, ${pl(z.seen[0], 'plot')}` : 'too few priced plots', `your notes: ${esc(z.notes.price)}`, z.g && z.g.low > 15 && `${z.g.low}% low ground by a river`, z.g && z.g.green > 15 && `${z.g.green}% forest or restricted`, z.g && z.g.steep > 30 && 'steep'].filter(Boolean).join(' · ')}</small></div>`;
  }).join('');
  el.onclick = (e) => { const b = e.target.closest('[data-z]'); if (!b) return; const z = D.zones[b.dataset.z]; pane('map'); map.flyTo({ center: [z.at[1], z.at[0]], zoom: 13, duration: 900 }); };
}

// ---------- left: rates and news ----------
async function circle(q) {
  rates ||= await fetch(`${BASE}gov/circle-rates.json`).then((r) => r.json()).catch(() => null);
  if (!rates) return;
  const hits = q ? rateSearch(rates.rows, q) : [];
  $('rates').innerHTML = !q ? '' : !hits.length ? '<p class="fine">No match. Try a shorter spelling.</p>' : `<table class="plain"><tr><th>Place</th><th>Land, per gaj</th></tr>${hits.slice(0, 12).map((r) => `<tr><td>${esc(r[1])}</td><td>${inr(r[6] * 0.836)}</td></tr>`).join('')}</table>${hits.length > 12 ? `<p class="fine">${hits.length - 12} more. Type more letters.</p>` : ''}`;
}
const srcs = (s) => s.map(([n, u]) => link(u, n)).join(' · ');
const projectBody = (p) => `<b>${esc(p.name)}</b> <small>${STATUS[p.status][0]}</small><p>${esc(p.text)}</p><p class="fine">For a buyer: ${esc(p.buyer)}</p><p class="fine">As of ${day(p.asof)}. ${srcs(p.src)}</p>`;
function drawNews() {
  if (!news) { $('projects').textContent = $('notices').textContent = 'Could not load.'; return; }
  $('projects').innerHTML = news.projects.map((p) => `<div class="zone" style="padding-inline:0">${projectBody(p)}</div>`).join('');
  $('notices').innerHTML = news.notices.map((n) => `<div class="zone" style="padding-inline:0"><b>${esc(n.title)}</b><p>${esc(n.text)}</p><p class="fine">${day(n.date)}. ${srcs(n.src)}</p></div>`).join('');
}

// ---------- left: map layers ----------
const layerData = {
  projects: () => (news?.projects || []).flatMap((p) => [...(p.line || []).map((l) => ({ type: 'Feature', properties: { id: p.id }, geometry: { type: 'LineString', coordinates: l } })), ...(p.at ? [point(p.at[1], p.at[0], { id: p.id, label: p.name })] : [])]),
  cases: () => casePlaces(news?.cases || []).map((x) => point(x.lng, x.lat, { area: x.area, n: x.list.length, label: String(x.list.length) })),
  prices: () => { const at = {}; for (const h of items) if (h.lat && !h.wide && h.loc === 'area') at[h.area?.split(', ')[0]] ||= [h.lng, h.lat]; return Object.entries(D.plot_rates).filter(([a, r]) => at[a] && r[0] >= 5).map(([a, [n, m]]) => point(...at[a], { area: a, n, label: `₹${Math.round(m / 1000)}k\n${a}`, color: priceColor(m) })); },
  zones: () => D.zones.map((z, i) => point(z.at[1], z.at[0], { i, label: z.name.split(' / ')[0], color: '#2f4f7c' })),
};
const ctx = () => ({ base: BASE, gov, strength: strength / 100, data: layerData });
function drawLayers() {
  buttons($('base'), [['map', 'Map'], ['sat', 'Satellite'], ['dark', 'Dark']], (v) => base === v, (v) => { store.set('base', (base = v)); ready = false; map.setStyle(styleOf(v), { diff: false }); drawLayers(); });
  const opened = new Set([...$('layers').querySelectorAll('details[open]')].map((d) => d.dataset.g)), first = !$('layers').childElementCount;
  $('layers').innerHTML = LAYERS.map(([g, ls]) => { const k = ls.filter((l) => on.includes(l.id)).length; return `<details data-g="${g}" ${(first ? k : opened.has(g)) ? 'open' : ''}><summary>${g}<em class="${k ? 'set' : ''}">${k ? `${k} of ${ls.length} on` : ls.length}</em></summary><div class="in">${ls.map((l) => `<label class="tick"><input type="checkbox" data-l="${l.id}" ${on.includes(l.id) ? 'checked' : ''}><i class="sw ${l.line ? 'ln' : l.dot ? 'dt' : ''}" style="background:${l.color}"></i><span>${l.name}<small>${link(l.src[1], l.src[0])}${on.includes(l.id) && l.note ? `. ${l.note}` : ''}</small></span></label>${on.includes(l.id) && l.key ? `<div class="key">${l.key.map(([k, t]) => `<span><i style="background:${k}"></i>${t}</span>`).join('')}</div>` : ''}`).join('')}</div></details>`; }).join('');
  drawSide();
}
function bindLayers() {
  $('strength').value = strength;
  $('strength').oninput = (e) => { store.set('strength', (strength = +e.target.value)); if (ready) ALL.filter((l) => on.includes(l.id)).forEach((l) => setStrength(map, l, strength / 100)); };
  $('layers').onchange = (e) => {
    const id = e.target.dataset.l, l = ALL.find((x) => x.id === id);
    on = flip(on, id); store.set('layers', on); drawLayers();
    $('layers').querySelector(`[data-l="${id}"]`)?.focus({ preventScroll: true });
    if (ready) on.includes(id) ? putLayer(l) : dropLayer(map, l);
  };
}
function putLayer(l) { if ((l.pic && !gov) || (['projects', 'cases'].includes(l.id) && !news)) return toast(`Could not load ${l.name.toLowerCase()}.`); addLayer(map, l, ctx()); }

// ---------- map ----------
const styleOf = (b) => (b === 'sat' ? { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: { sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18, attribution: 'Imagery © Esri, Maxar' } }, layers: [{ id: 'sat', type: 'raster', source: 'sat' }] } : `https://tiles.openfreemap.org/styles/${b === 'dark' ? 'dark' : 'positron'}`);
const empty = { type: 'FeatureCollection', features: [] };
function setup() {
  const src = (id) => map.addSource(id, { type: 'geojson', data: empty });
  ['areas', 'area-n', 'dots', 'sel', 'picks'].forEach(src);
  const tight = ['<=', ['get', 'r'], 2000];
  map.addLayer({ id: 'spot-fill', type: 'fill', source: 'areas', minzoom: 12.2, filter: tight, paint: { 'fill-color': '#7b6a9c', 'fill-opacity': 0.13 } });
  map.addLayer({ id: 'spot-line', type: 'line', source: 'areas', minzoom: 12.2, filter: tight, paint: { 'line-color': '#6a5891', 'line-width': 1.3, 'line-dasharray': [3, 2] } });
  map.addLayer({ id: 'sel-area', type: 'fill', source: 'sel', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#b8430f', 'fill-opacity': 0.09 } });
  map.addLayer({ id: 'sel-line', type: 'line', source: 'sel', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': '#b8430f', 'line-width': 2, 'line-dasharray': [3, 2] } });
  map.addLayer({ id: 'spot-dot', type: 'circle', source: 'area-n', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['interpolate', ['linear'], ['get', 'n'], 1, 5, 200, 15], 13, ['interpolate', ['linear'], ['get', 'n'], 1, 10, 200, 22]], 'circle-color': '#ece7f6', 'circle-opacity': 0.88, 'circle-stroke-color': '#7b6a9c', 'circle-stroke-width': 1.2 } });
  map.addLayer({ id: 'spot-n', type: 'symbol', source: 'area-n', layout: { 'text-field': ['step', ['zoom'], ['to-string', ['get', 'n']], 12, ['concat', ['get', 'name'], '\n', ['to-string', ['get', 'n']]]], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'symbol-sort-key': ['-', 0, ['get', 'n']], 'text-padding': 3 }, paint: { 'text-color': '#4d3d73', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } });
  map.addLayer({ id: 'sel', type: 'circle', source: 'sel', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 15, 'circle-color': 'transparent', 'circle-stroke-color': '#b8430f', 'circle-stroke-width': 3 } });
  map.addLayer({ id: 'dots', type: 'circle', source: 'dots', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 4, 14, 8], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
  map.addLayer({ id: 'dot-name', type: 'symbol', source: 'dots', minzoom: 13, layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top' }, paint: { 'text-color': '#17211c', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
  map.addLayer({ id: 'pick', type: 'circle', source: 'picks', paint: { 'circle-radius': 12, 'circle-color': '#b8430f', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'pick-n', type: 'symbol', source: 'picks', layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
  ready = true;
  ALL.filter((l) => on.includes(l.id)).sort((a, b) => (b.pic || 0) - (a.pic || 0)).forEach(putLayer);
  paint();
}
function paint() {
  if (!ready) return;
  paintPicks();
  const s = spots(list), fc = (features) => ({ type: 'FeatureCollection', features });
  map.getSource('areas').setData(fc(s.areas.map((a) => ({ type: 'Feature', properties: { key: a.key, r: a.r }, geometry: { type: 'Polygon', coordinates: [ring(a.lat, a.lng, a.r)] } }))));
  map.getSource('area-n').setData(fc(s.areas.map((a) => point(a.lng, a.lat, { key: a.key, n: a.ids.length, name: a.name || '' }))));
  map.getSource('dots').setData(fc(s.dots.map((d) => point(d.lng, d.lat, { key: d.key, color: LOC[d.loc].color, label: `${d.name || ''}${d.ids.length > 1 ? ` (${d.ids.length})` : ''}` }))));
}
// picks at one point share a marker, so none hides another
function paintPicks() {
  const at = new Map();
  if (tab === 'best') best.pick.forEach(({ h }, i) => { const k = `${h.lat},${h.lng}`; (at.get(k) || at.set(k, { h, n: [] }).get(k)).n.push(i + 1); });
  map.getSource('picks').setData({ type: 'FeatureCollection', features: [...at.values()].map(({ h, n }) => point(h.lng, h.lat, { ids: n.join(), n: n.length > 1 ? `${n[0]}+` : String(n[0]) })) });
  for (const l of ['spot-n', 'dot-name', 'spot-fill', 'spot-line']) map.setLayoutProperty(l, 'visibility', tab === 'best' ? 'none' : 'visible');
  map.setPaintProperty('spot-dot', 'circle-opacity', tab === 'best' ? 0.35 : 0.88); map.setPaintProperty('spot-dot', 'circle-stroke-opacity', tab === 'best' ? 0.35 : 1);
  map.setPaintProperty('dots', 'circle-opacity', tab === 'best' ? 0.35 : 1);
}
function mark(h) { const x = h || byId.get(openId); if (ready) map.getSource('sel').setData(!x?.lat ? empty : x.loc === 'building' || x.loc === 'pin' ? point(x.lng, x.lat, {}) : { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring(x.lat, x.lng, x.wide || 700)] } }); }

const pop = (at, html) => { popup?.remove(); popup = new maplibregl.Popup({ maxWidth: '320px' }).setLngLat(at).setHTML(html).addTo(map); };
function click(e) {
  if (!ready) return;
  const near = [[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], hit = (ids, at = near) => { const l = ids.filter((i) => map.getLayer(i)); return l.length ? map.queryRenderedFeatures(at, { layers: l })[0]?.properties : null; };
  const pick = (p, kind) => {
    const s = spots(list), a = s[kind].find((x) => x.key === p.key);
    if (!a) return;
    tab = 'all'; closeDetail(); paint();
    if (a.ids.length === 1) { drawList(); return show(a.ids[0], false); }
    spot = { ids: new Set(a.ids), title: `${pl(a.ids.length, 'property').replace('propertys', 'properties')} ${kind === 'dots' ? 'at' : 'somewhere around'} ${a.name}` };
    drawList(); if (innerWidth <= 860) pane('results');
  };
  let p;
  if ((p = hit(['pick']))) { const [n, ...more] = p.ids.split(','), r = best.pick[n - 1]; if (!more.length) return show(r.h.id, false); closeDetail(); drawList(); if (innerWidth <= 860) pane('results'); return $('list').children[n - 1].scrollIntoView({ block: 'start' }); }
  if ((p = hit(['dots']))) return pick(p, 'dots');
  if ((p = hit(['L-projects-dot', 'L-projects']))) return pop(e.lngLat, projectBody(news.projects.find((x) => x.id === p.id)));
  if ((p = hit(['L-cases']))) { const l = news.cases.filter((x) => x.area === p.area); return pop(e.lngLat, `<b>${pl(l.length, 'illegal plotting case')} in ${esc(p.area)}</b><ul>${l.slice(0, 12).map((x) => `<li>${esc(x.address || 'No address')} <small>${esc(x.case)}</small></li>`).join('')}</ul><p class="fine">${link('https://mddaonline.in/index.php/illegal-unauthorized-plotting/', 'MDDA lists')}. Some may be settled.</p>`); }
  if ((p = hit(['hospital', 'school', 'station', 'viewpoint', 'waste'].map((k) => `L-${k}-dot`)))) return pop(e.lngLat, `<b>${esc(p.name || 'Viewpoint')}</b><p class="fine">OpenStreetMap</p>`);
  if ((p = hit(['spot-dot', 'spot-n']))) return pick(p, 'areas');
  if (map.getZoom() >= 12.2 && map.getZoom() < 13.2) { const f = map.queryRenderedFeatures(e.point, { layers: map.getZoom() < 12.2 ? [] : ['spot-fill'] }).sort((a, b) => a.properties.r - b.properties.r)[0]; if (f && f.properties.r <= 2000) return pick(f.properties, 'areas'); }
  report(e.lngLat);
}
const pixels = async (url) => { const im = new Image(); im.src = url; await im.decode(); const k = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }), g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return g; };
async function report({ lng, lat }) {
  if (!gov) return;
  const at = lookupCell(lng, lat, gov.lookup);
  if (!at) return toast('This spot is outside our 30 km map.');
  pics ||= Promise.all(['a', 'b'].map((k) => pixels(`${BASE}gov/lookup-${k}.png`)));
  const [a, b] = await pics.catch(() => ((pics = null), []));
  if (!a) return toast('Could not load the land data.');
  const f = decodeLand(a.getImageData(...at, 1, 1).data, b.getImageData(...at, 1, 1).data), w = warnings(f), q = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  pop([lng, lat], `<b>Land report for this spot</b>${table([['Height', `${num(f.elev)} m`], ['Slope', f.slope < 3 ? 'Almost flat' : `About ${f.slope}°`], ['Nearest river', f.far ? 'More than 5 km' : `About ${num(f.river)} m`], ['Plan 2041, draft', f.z41 && gov.zones2041[f.z41]], ['Plan 2031', f.z31 && gov.zones2031[f.z31]], ['Land cover', [f.protected && 'National park or reserve', f.wood && 'Forest or trees', f.reserved && 'Military or airport'].filter(Boolean).join(', ')]])}${w.length ? `<ul class="warn">${w.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${nearby(lat, lng)}<p>${link(`https://www.google.com/maps/search/?api=1&query=${q}`, 'Google Maps')} · ${link(`https://earth.google.com/web/@${q},${f.elev}a,900d,35y,0h,55t,0r`, 'Google Earth')}</p><p class="fine">A first check. Zones can be off by 60 m or more. Confirm with MDDA and the revenue record.</p>`);
}

function addItems(rows) { for (const h of rows) { prepare(h, D, news?.cases); items.push(h); byId.set(h.id, h); } }
async function boot() {
  const get = (f) => fetch(BASE + f).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
  bindFilters(); bindLayers();
  try { [D, gov, news] = await Promise.all([get('dehradun-finder.json'), get('gov/gov.json').catch(() => null), get('gov/news.json').catch(() => null)]); }
  catch { $('count').textContent = ''; $('count-word').textContent = 'Could not load'; return $('list').replaceChildren(note('The property list did not load. Reload the page to try again.')); }
  addItems(D.items); addItems(mine);
  for (const h of items) if (h.loc === 'area' && h.lat) areaAt[h.area.split(', ')[0]] ||= { lat: h.lat, lng: h.lng, ...(h.wide ? { wide: h.wide } : {}), ...(h.g ? { g: h.g } : {}) };
  $('area-list').replaceChildren(...Object.keys(areaAt).sort().map((a) => new Option(a)));
  $('about').innerHTML = `${num(D.items.length)} properties, collected up to ${day(D.made)}. YouTube videos from ${day(D.youtube[0])}. We keep no phone numbers: open the listing to reach the seller. ~ means rate × size.`;
  $('legend').innerHTML = `<span><i style="background:${LOC.building.color}"></i>Society known</span><span><i style="background:${LOC.pin.color}"></i>Seller’s own pin</span><span><i class="o"></i>Only the area known, with number</span>`;
  drawLayers(); drawNews(); drawPrefs(); apply();
  try {
    map = new maplibregl.Map({ container: 'map', style: styleOf(base), center: [78.03, 30.33], zoom: 10.7, attributionControl: { compact: true } });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.GeolocateControl({}), 'top-right');
    map.addControl(new maplibregl.ScaleControl({}), 'bottom-right');
    map.on('style.load', setup);
    map.on('click', click);
    map.on('moveend', () => { if ($('inview').checked && !spot) drawList(); });
    for (const l of ['dots', 'spot-dot', 'pick']) { map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer')); map.on('mouseleave', l, () => (map.getCanvas().style.cursor = '')); }
  } catch { $('map').innerHTML = '<p class="empty">The map needs WebGL, which this browser has turned off. The list still works.</p>'; }
}
boot();
