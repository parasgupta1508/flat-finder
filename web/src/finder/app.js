// Dehradun Property Finder: filters and map layers on the left, map in the middle, matching homes on the right.
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import { formatINR } from '../filters.js';
import { HOME_KINDS, STATUS, casePlaces, casesNear, decodeLand, homeTitle, lookupCell, projectsNear, rateSearch, sizeLabel, warnings } from '../homes.js';
import { CHECKS, DEFAULTS, GROUPS, inUse, LOC, PREFS, PRIORITIES, SETTINGS, SORTS, SOURCES, grouped, ownFind, prepare, ring, search, shortlist, spots } from './logic.js';
import { NEAR, lifeAt, quality } from './life.js';
import { PURPOSES, USES, addRents, far, inside, kmApart, landIn, paintUses, shapes, squares, targets, useAt } from './plan.js';
import { ALL, LAYERS, addLayer, dropLayer, point, priceColor, setStrength } from './layers.js';

const $ = (id) => document.getElementById(id), BASE = 'data/';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inr = (v) => `₹${Math.round(v).toLocaleString('en-IN')}`, num = (v) => (v || 0).toLocaleString('en-IN'), pl = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const link = (u, t) => (/^https?:/.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(`dpf-${k}`)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(`dpf-${k}`, JSON.stringify(v)); } catch { /* private window */ } } };
const day = (d) => new Date(`${d}T12:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const toast = (t) => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => ($('toast').hidden = true), 3200); };

let D, gov, news, rates, map, items = [], byId = new Map(), list = [], ready = false, spot = null, tab = 'all', best = { pick: [], fit: 0 }, openId = null, pics = null, popup = null, areaAt = {};
let c = { ...DEFAULTS, ...store.get('filters4', {}), q: '' };
let on = store.get('layers2', []), base = store.get('base', 'map'), strength = store.get('strength', 65), sort = store.get('sort2', 'best'), group = store.get('group2', 'none');
const saved = new Set(store.get('saved', [])), hidden = new Set(store.get('hidden', [])), openGroups = new Map();
let mine = store.get('mine', []), prefs = { ...PREFS, ...store.get('prefs', {}) }, side = 'filters';
let life, sq = [], names = [], areas = [], found = 0, area = null, look = null, roads = null, purpose = store.get('purpose', 'any'), acres = store.get('acres', 50);
const places = store.get('areas', []), pins = store.get('pins', {});   // areas you saved, exact points you set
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
  $('purpose').value = purpose; $('purpose-tip').textContent = PURPOSES[purpose].tip;
  const short = { house: 'House', floor: 'Floor', farm: 'Farm', commercial: 'Shop' };
  buttons($('kinds'), Object.entries(HOME_KINDS).map(([k, t]) => [k, `<span title="${t}: ${num(n.kinds[k] || 0)}">${short[k] || t}</span>`]), (v) => c.kinds.includes(v), (v) => change({ kinds: flip(c.kinds, v) }));
  buttons($('bhk'), [1, 2, 3, 4, 5].map((v) => [v, v === 5 ? '5+' : v]), (v) => c.bhk.includes(v), (v) => change({ bhk: flip(c.bhk, v) }));
  $('bhk-row').hidden = c.kinds.length > 0 && !c.kinds.some((k) => ['house', 'flat', 'floor'].includes(k));
  $('unit').textContent = c.mode === 'buy' ? '₹ lakh' : '₹ thousand';
  for (const k of ['min', 'max']) if (document.activeElement !== $(k)) $(k).value = c[k] ? c[k] / per() : '';
  for (const k of ['minGaj', 'maxGaj', 'q']) if (document.activeElement !== $(k)) $(k).value = c[k] ?? '';
  $('plan').innerHTML = Object.entries({ ...USES, none: { name: 'No plan we can read here', color: '#b9b4a8' } }).map(([k, u]) => tick(`data-plan="${k}"`, c.plan.includes(k), u.name, '', n.plan[k] || 0, u.color)).join('');
  buttons($('near'), Object.entries(NEAR), (v) => c.near.includes(v), (v) => change({ near: flip(c.near, v) }));
  $('nearKm').value = c.nearKm; $('student').checked = c.student; $('newRoad').value = c.newRoad;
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
  says('s-plan', c.plan.map((k) => USES[k]?.name || 'No plan').join(', '), 'Any use');
  says('s-near', [c.near.length && `${c.near.length} within ${c.nearKm} km`, c.student && 'student area'].filter(Boolean).join(', '), 'Anything');
  says('s-loc', [c.km && `${c.km} km`, c.newRoad && `new road ${c.newRoad} km`, c.loc.length < all && `${c.loc.length} of ${all}`].filter(Boolean).join(', '), 'Any');
  says('s-seller', [c.by && $('by').selectedOptions[0].text, c.days && `${c.days} days`].filter(Boolean).join(', '), 'Any');
  says('s-src', (c.channelsOff.length || Object.keys(SOURCES).some((k) => !c.src.includes(k))) && 'Some hidden', 'All');
  says('s-setting', c.setting.map((k) => SETTINGS[k].name).join(', '), 'Any');
  const av = c.avoid.length + c.cases + c.odd;
  says('s-avoid', av && `${av} hidden`, 'None');
  const used = inUse(c, formatINR);
  $('applied').replaceChildren(...used.map(({ label, patch }) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', `Remove filter: ${label}`); b.onclick = () => change(patch); return b; }));
  $('applied').hidden = !used.length; $('reset').hidden = !used.length && purpose === 'any';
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
  for (const k of ['km', 'newRoad', 'nearKm']) $(k).onchange = (e) => change({ [k]: +e.target.value });
  $('student').onchange = (e) => change({ student: e.target.checked });
  $('plan').onchange = (e) => change({ plan: flip(c.plan, e.target.dataset.plan) });
  $('purpose').replaceChildren(...Object.entries(PURPOSES).map(([k, x]) => new Option(x.name, k)));
  $('purpose').onchange = (e) => setPurpose(e.target.value);
  $('acres').value = acres; $('acres').onchange = (e) => { store.set('acres', (acres = +e.target.value)); apply(); };
  $('size').onchange = (e) => setPrefs({ size: +e.target.value });
  $('prefs-reset').onclick = () => setPrefs(PREFS);
  let wait;
  $('q').oninput = (e) => { clearTimeout(wait); wait = setTimeout(() => change({ q: e.target.value.trim() }), 150); };
  $('by').onchange = (e) => change({ by: e.target.value });
  $('days').onchange = (e) => change({ days: +e.target.value });
  $('reset').onclick = () => { $('q').value = ''; purpose = 'any'; store.set('purpose', purpose); spot = null; closeDetail(); change({ ...DEFAULTS }); wholeCity(); };
  $('sort').replaceChildren(new Option('Best match first', 'best'), ...Object.entries(SORTS).map(([k, [n]]) => new Option(n, k)));
  $('sort').value = sort; $('group').value = group;
  $('sort').onchange = (e) => { store.set('sort2', (sort = e.target.value)); drawList(); };
  $('group').onchange = (e) => { store.set('group2', (group = e.target.value)); openGroups.clear(); drawList(); };
  $('inview').onchange = drawList;
  document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => pane(b.dataset.p)));
  $('rate-q').oninput = (e) => circle(e.target.value.trim());
  $('pin').querySelector('form').onsubmit = (e) => {
    if (e.submitter?.value === 'cancel') return;
    e.preventDefault(); const id = $('pin').dataset.id, h = byId.get(id), text = new FormData(e.target).get('at');
    if (e.submitter?.value === 'clear') { delete pins[id]; store.set('pins', pins); return location.reload(); }
    const { home, error } = ownFind({ url: 'https://example.com/x', kind: 'plot', at: text }, areaAt);
    if (error || !home?.lat) return void ($('pin-error').textContent = error || 'We could not read a point there. Paste two numbers such as 30.2385, 78.2089.');
    pins[id] = [home.lat, home.lng]; store.set('pins', pins); setPin(h); prepare(h, D, news?.cases, life); e.target.reset(); $('pin').close(); apply(); show(id);
  };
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
function setPrefs(p) { prefs = { ...prefs, ...p }; store.set('prefs', prefs); drawPrefs(); apply(); }
/** A purpose starts the filters afresh, but keeps what is only yours: price, search and hidden sites. */
function setPurpose(k) {
  purpose = k; store.set('purpose', k); const p = PURPOSES[k], { min, max, q, src, channelsOff } = c;
  c = { ...DEFAULTS, ...(c.mode === 'buy' ? { min, max } : {}), q, src, channelsOff, ...(p.filters || {}) };
  prefs = { ...prefs, weight: p.weight || PREFS.weight }; store.set('prefs', prefs); store.set('sort2', (sort = 'best')); $('sort').value = sort;
  spot = null; closeDetail(); if (k !== 'any') tab = 'targets'; drawPrefs(); apply(); k === 'any' ? wholeCity() : fitAreas();
}
const wholeCity = () => ready && map.flyTo({ center: [78.03, 30.32], zoom: 10.8, duration: 700 });
function fitAreas() { if (!ready || !areas.length) return; const b = new maplibregl.LngLatBounds(); areas.slice(0, 12).forEach((t) => t.squares.forEach((m) => b.extend([m.lng, m.lat]))); map.fitBounds(b, { padding: 60, maxZoom: 13, duration: 700 }); }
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
  return sort === 'best' ? l : [...l].sort(SORTS[sort][1]);
}
function drawList() {
  if (!D) return;
  const mode = tab, isBest = mode === 'all' && sort === 'best' && !spot;
  buttons($('tabs'), [['all', 'Properties'], ['targets', `Target areas${areas.length ? ` (${areas.length})` : ''}`], ['saved', `Saved ${saved.size + places.length || ''}`]], (v) => tab === v, (v) => { tab = v; spot = null; closeDetail(); drawList(); paint(); });
  $('tools').hidden = mode !== 'all'; $('group').hidden = sort === 'best'; $('rank').hidden = !isBest; $('inview-row').hidden = mode !== 'all' || sort === 'best' || !!spot;
  $('spot').hidden = !spot || mode !== 'all'; $('acres-row').hidden = mode !== 'targets' || !hasAreas();
  const el = $('list');
  if (isBest) {
    $('count').textContent = num(list.length); $('count-word').textContent = list.length === 1 ? 'property' : 'properties'; $('tab-n').textContent = num(list.length);
    $('best-note').textContent = 'The best ones, at most three per area and two per society. Homes with no price or no place are not ranked.';
    const more = document.createElement('div'); more.className = 'more'; more.innerHTML = `<button class="link">See all ${num(list.length)}, newest first</button>`; more.firstChild.onclick = () => { store.set('sort2', (sort = 'new')); $('sort').value = sort; drawList(); };
    return el.replaceChildren(...(best.pick.length ? [...best.pick.map((r, i) => card(r.h, r, i)), more] : list.length ? [note('None of these can be ranked, because their price or place is missing.'), more] : [note('Nothing matches these filters. Remove one above, or widen the price or size.')]));
  }
  if (tab === 'targets') return areaList(el);
  if (tab === 'saved') {
    const s = items.filter((h) => saved.has(h.id)), x = items.filter((h) => hidden.has(h.id));
    $('count').textContent = s.length + places.length; $('count-word').textContent = 'saved';
    el.replaceChildren(...places.map((x) => { const d = document.createElement('button'); d.className = 'card open'; d.innerHTML = `<div class="t"><b>${esc(x.name)}</b></div><small>Area you saved${x.note ? `: ${esc(x.note)}` : ''}</small>`; d.onclick = () => showArea(x); return d; }), ...s.map((h) => card(h)), ...(s.length + places.length ? [] : [note('Nothing saved yet. Press ♡ on a property, or save an area you clicked on the map.')]));
    if (x.length) { const d = document.createElement('details'); d.className = 'grp'; d.innerHTML = `<summary>Hidden by you<b>${x.length}</b></summary>`; d.append(...x.map((h) => card(h))); el.append(d); }
    return;
  }
  const l = visible();
  if (spot) { $('spot').innerHTML = `<span>${esc(spot.title)}</span><button class="link">Show all</button>`; $('spot').querySelector('button').onclick = () => { spot = null; drawList(); paint(); }; }
  $('count').textContent = num(l.length); $('count-word').textContent = l.length === 1 ? 'property' : 'properties'; $('tab-n').textContent = num(l.length);
  if (!l.length) return el.replaceChildren(note('Nothing matches these filters. Remove one above, or widen the price or size.'));
  const gs = grouped(l, spot || sort === 'best' ? 'none' : group), out = []; let under = '';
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
  store.set('filters4', { ...c, q: '' });
  const r = search(items, c, hidden);
  list = r.list;
  best = shortlist(list, prefs);
  areas = c.mode === 'buy' ? targets(sq, names, purpose, c, acres) : [];
  { const at = spots(list), all = [...at.dots, ...at.areas.filter((a) => a.r <= 2000)]; for (const t of areas) { t.ids = all.filter((x) => inside(t, x.lat, x.lng) || kmApart(t.lat, t.lng, x.lat, x.lng) <= 1.5).flatMap((x) => x.ids); t.cases = casesNear(news?.cases || [], t.lat, t.lng, 1.5).length; t.fit = Math.max(0, t.fit - Math.min(15, 5 * t.cases)); } }
  areas.sort((a, b) => b.fit - a.fit || b.acres - a.acres); found = areas.length; areas = areas.slice(0, 20);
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
// Esri's pictures around a point, laid so the point is in the middle. r: metres of doubt, drawn as a ring.
function shot(lat, lng, r) {
  const z = r > 1500 ? 12 : r > 400 ? 14 : r > 150 ? 15 : 17, n = 2 ** z, x = ((lng + 180) / 360) * n, y = ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n, out = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = Math.floor(x) + i, b = Math.floor(y) + j; out.push(`<img alt="" src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${b}/${a}" style="left:calc(50% + ${Math.round((a - x) * 256)}px);top:calc(50% + ${Math.round((b - y) * 256)}px)">`); }
  const px = Math.max(16, Math.min(176, (2 * r) / ((156543 * Math.cos((lat * Math.PI) / 180)) / n)));
  return `<div class="shot" role="img" aria-label="Satellite picture of the place">${out.join('')}<u style="width:${px}px;height:${px}px"></u>${link(`https://www.google.com/maps/@?api=1&map_action=map&center=${lat},${lng}&zoom=16&basemap=satellite`, 'Open in Google Maps')}<small>Imagery © Esri, Maxar</small></div>`;
}
const sides = (l, g, km) => `<h3>Living here</h3><div class="q">${quality(l, g, km).map((x) => `<span>${x.name}</span><div title="${x.score} of 100"><i style="width:${x.score}%"></i></div><small>${esc(x.facts.join(', ') || 'Nothing on the map')}</small>`).join('')}</div><p class="fine">Our estimate from map distances. OpenStreetMap misses some places. Nobody publishes water supply, power cuts, phone signal or night noise by street, so check those on a visit.</p>`;
const useBar = (use, unit) => { const e = Object.entries(use).sort((a, b) => b[1] - a[1]), all = e.reduce((s, [, v]) => s + v, 0); return `<div class="bar">${e.map(([k, v]) => `<i style="width:${(100 * v) / all}%;background:${USES[k].color}"></i>`).join('')}</div><div class="uses">${e.map(([k, v]) => `<span><i style="background:${USES[k].color}"></i>${USES[k].name} ${num(v)}${unit}</span>`).join('')}</div>`; };
const roadRows = (n) => [['Main road', n.road != null && far(n.road)], ['Road being built', n.building < 15000 && far(n.building)], ['Road waiting or disputed', n.planned < 15000 && far(n.planned)], ['High-voltage line', n.power != null && far(n.power)], ['Dump or quarry', n.waste < 10000 && far(n.waste)], ['Industry', n.industry < 10000 && far(n.industry)], ['Airport', n.airport != null && far(n.airport)]];
const placeRows = (l) => Object.keys(NEAR).filter((k) => l.near[k]).map((k) => [NEAR[k], `${far(l.near[k][0])}${l.near[k][1] ? ` <small>${esc(l.near[k][1])}</small>` : ''}`]);
const traffic = (lat, lng) => link(`https://www.google.com/maps/@?api=1&map_action=map&center=${lat},${lng}&zoom=15&layer=traffic`, 'Live traffic on Google Maps');
const doubt = (h) => (h.loc === 'building' ? 60 : h.loc === 'pin' ? 100 : h.wide || 700);

function show(id, fly = true) {
  const h = byId.get(id);
  if (!h) return;
  openId = id; area = null;
  const g = h.around, a = h.area?.split(', ')[0], m = a && D.plot_rates[a], cr = a && D.circle[a], land = ['plot', 'house', 'farm'].includes(h.kind), name = h.society || a, n = g?.near || {};
  const where = { building: `The map point is that of <b>${esc(h.society)}</b>. ${h.kind === 'plot' ? 'The plot inside it is not known: ask for the plot number.' : 'Ask for the block and flat number.'}`,
    pin: h.mypin ? 'You set this point yourself.' : 'This listing has its own point, given by the seller. It can be rough. Ask for a live location before you travel.',
    named: `It names <b>${esc(h.society)}</b>, but we have no point for it. The map shows the area’s centre. Search the name on Google Maps.`,
    area: h.wide ? `Only “${esc(a)}” is given. That is a long road or a whole town, so it could be anywhere inside a circle ${Math.round(h.wide / 500)} km wide.` : `Only the area is given. It could be anywhere around ${esc(a)}. Ask the seller for a map pin.`,
    none: h.clash ? `${esc(h.clash)}. We do not trust either.` : 'It names no place we know. Ask the seller before anything else.' }[h.loc];
  const g2 = h.society ? `${h.society}, ${a || ''}, Dehradun` : null, yt = h.src === 'yt' && /[?&]v=([\w-]{11})|youtu\.be\/([\w-]{11})/.exec(h.url || ''), vid = yt && (yt[1] || yt[2]);
  const more = h.lat && !h.wide && h.price ? items.filter((x) => x.id !== id && x.deal === h.deal && x.kind === h.kind && x.lat && !x.wide && x.price && !hidden.has(x.id) && x.price >= h.price * 0.75 && x.price <= h.price * 1.25 && kmApart(h.lat, h.lng, x.lat, x.lng) <= 3).sort((x, y) => (x.loc === 'area') - (y.loc === 'area') || (y.date || '').localeCompare(x.date || '')).slice(0, 4) : [];
  const facts = [['Price', `${priceText(h)}${h.calc ? ' <small>rate × size</small>' : ''}`], ['Size', esc(sizeLabel(h) || '')], ['Rate', h.rate && `${inr(h.rate)}/gaj`], ['Road', h.road_ft ? `${h.road_ft} ft` : h.road ? `${h.road} m` : ''], ['Facing', esc(h.facing || '')], ['Ownership', esc(h.own || '')], ['Furnishing', esc(h.furnished || '')], ['Status', esc(h.status || '')], ['Seller', esc(h.dealer || h.by || '')], ['Posted', h.date ? day(h.date) : 'No date']].filter((x) => x[1]);
  const vs = h.kind === 'plot' && h.rate && h.usual ? Math.round((h.rate / h.usual - 1) * 100) : null;
  $('detail').innerHTML = `<div class="row"><button class="link" id="back">← Back to the list</button><span class="acts" style="position:static"><button id="d-save" class="${saved.has(id) ? 'on' : ''}" title="Save" aria-label="Save">${saved.has(id) ? '♥' : '♡'}</button><button id="d-hide" title="Hide this property" aria-label="Hide this property">✕</button></span></div>
    <h2>${esc(homeTitle(h))}</h2><p class="fine">${esc([h.area, h.city, h.km != null && `${h.km} km from the city centre`].filter(Boolean).join(' · '))}</p>
    ${vid ? `<a class="shot" style="display:block" href="${esc(h.url)}" target="_blank" rel="noopener" aria-label="Watch the video"><img alt="Video picture" src="https://i.ytimg.com/vi/${vid}/hqdefault.jpg" style="width:100%;height:auto;top:50%;transform:translateY(-50%)"><small>Seller’s video on YouTube</small></a>` : ''}
    ${h.lat ? shot(h.lat, h.lng, doubt(h)) : ''}
    <div class="locbox" style="--c:${LOC[h.loc].color}"><b>${h.mypin ? 'Exact place, set by you' : LOC[h.loc].name}</b><br>${where} <button class="link" id="d-pin">${h.mypin ? 'Change the point' : 'Set the exact place'}</button></div>
    <div class="facts">${facts.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    <div class="btns">${link(h.url, h.src === 'yt' ? 'Watch the video' : `Open on ${SOURCES[h.src].name.replace(' (added by you)', '')}`)}${Object.entries(h.also || {}).map(([s, u]) => link(u, SOURCES[s].name)).join('')}${g2 ? link(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(g2)}`, 'Find by name on Google Maps') : ''}</div>
    ${h.title || h.text || h.note ? `<h3>${h.mine ? 'Your note' : 'In the seller’s words'}</h3><p>${esc(h.text || h.title || h.note)}</p>` : ''}
    ${h.ask.length || h.prob.length || h.cases ? `<h3>Check before you visit</h3><ul class="warn">${[...h.ask, ...h.prob.filter((k) => ['power', 'dirty', 'jam', 'rail'].includes(k)).map((k) => `${CHECKS[k].name}.`), ...(h.cases ? [`${pl(h.cases, 'illegal plotting case')} within 1.2 km. Check the plot in MDDA’s list.`] : [])].map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    ${pickOf(id) ? `<h3>Why it ranks ${best.pick.indexOf(pickOf(id)) + 1}, ${pickOf(id).score}% fit</h3>${whyList(pickOf(id))}` : ''}
    <h3>Price check</h3>${table([['Against the usual rate', vs != null && `${vs === 0 ? 'The same' : `${Math.abs(vs)}% ${vs > 0 ? 'above' : 'below'}`} <small>usual here ${inr(h.usual)} a gaj, from ${m[0]} different offers</small>`], [`Usual asking rate, ${esc(a)}`, vs == null && land && h.deal === 'buy' && m && `${inr(m[1])} a gaj <small>${m[0]} different offers. ${m[0] < 6 ? 'Too few to judge this price.' : 'This road or area is too long to judge one price by it.'}</small>`], ['Government circle rate', land && h.deal === 'buy' && cr && `${inr(cr[0])}${cr[1] !== cr[0] ? ` to ${inr(cr[1])}` : ''} a gaj`], ['Similar homes rent for', h.rent && `${inr(h.rent.month)} a month <small>${h.rent.n} homes within 2 km. That is ${h.rent.pct}% of the price a year, before costs.</small>`], ['Old price', h.was && `${formatINR(h.was)} <small>left in the page address</small>`], ['Same details posted', h.same > 1 && `${h.same} times`], ['RERA', h.rera && 'Mentioned. Check the number on UK RERA.']]) || ''}${vs == null && !m && !cr && !h.rent ? '<p class="fine">Too few similar homes here to compare.</p>' : ''}
    <h3>Master plan ${h.loc === 'pin' || h.loc === 'building' ? 'around it' : `around ${esc(a || 'it')}`}</h3>${g?.use ? `${useBar(g.use, '%')}<p class="fine">${g.plan === 2041 ? '2041 draft' : '2031 valley plan'}, within ${h.loc === 'pin' ? 100 : h.loc === 'building' ? 250 : 700} m. Ask for the land-use certificate of the exact plot.</p>` : `<p class="fine">${h.wide ? 'The place is too wide to judge.' : 'No plan we can read covers this place.'} Ask MDDA for the land-use certificate.</p>`}
    ${h.life ? sides(h.life, g, h.km) : ''}
    ${h.ev.length ? `<h3>Views</h3><ul>${h.ev.map((e) => `<li>${e.name}: ${[e.said && 'the seller says so', e.land && `the land suggests it, ${esc(e.why)}`].filter(Boolean).join('; ')}</li>`).join('')}</ul>` : ''}
    ${h.life ? `<details class="mini"><summary>Every distance</summary>${table([...placeRows(h.life), ['Traffic jam spot', `${far(h.life.jam[0])} <small>${esc(h.life.jam[1])}</small>`], ['Railway line', far(h.life.rail)], ...roadRows(n)])}<p class="fine">${h.loc === 'area' || h.loc === 'named' ? 'Measured from the area’s centre, not the property. ' : ''}${traffic(h.lat, h.lng)}</p></details>` : ''}
    ${g ? `<details class="mini"><summary>The land itself</summary>${table([['Height', `${num(g.elev)} m`], ['Nearest river', `about ${num(g.river)} m`], ['Low ground by a river', `${g.low}%`], ['Forest, park, military', `${g.green}%`], ['Steep, 15° or more', `${g.steep}%`]])}<p class="fine">Heights: Copernicus. Rivers and forest: OpenStreetMap.</p></details>` : ''}
    ${h.lat && !h.wide ? nearby(h.lat, h.lng) : ''}
    ${land && h.deal === 'buy' ? '<h3>Papers to see before paying</h3><ul><li>Land-use certificate and approved layout from MDDA</li><li>Khatauni in the seller’s name, and earlier sale deeds</li><li>No-dues and encumbrance record</li></ul><p class="fine">A common checklist. Have a local lawyer confirm it.</p>' : ''}
    ${more.length ? '<h3>Similar nearby</h3><div id="d-more"></div>' : ''}
    ${h.mine ? '<p><button class="link warn" id="d-del">Delete this entry</button></p>' : ''}`;
  $('d-more')?.replaceChildren(...more.map((x) => card(x)));
  openPanel();
  $('d-save').onclick = () => { toggle(saved, 'saved', id); show(id, false); };
  $('d-hide').onclick = () => { toggle(hidden, 'hidden', id); closeDetail(); };
  $('d-pin').onclick = () => { $('pin-error').textContent = ''; $('pin').dataset.id = id; $('pin-name').textContent = homeTitle(h); $('pin').showModal(); };
  if (h.mine) $('d-del').onclick = () => { mine = mine.filter((x) => x.id !== id); store.set('mine', mine); items = items.filter((x) => x.id !== id); byId.delete(id); closeDetail(); apply(); };
  mark(h);
  if (fly && h.lat) map?.flyTo({ center: [h.lng, h.lat], zoom: h.wide ? 11.6 : h.loc === 'area' || h.loc === 'named' ? 13.4 : 15.5, duration: 900 });
}
function openPanel() {
  document.body.classList.add('wide'); map?.resize();
  $('detail').hidden = false; $('detail').scrollTop = 0; $('back').onclick = closeDetail; $('back').focus({ preventScroll: true });
  if (innerWidth <= 860) pane('results');
}
/** A point you set for a listing beats every other location. */
function setPin(h) { const at = pins[h.id]; if (at) Object.assign(h, { lat: at[0], lng: at[1], loc: 'pin', mypin: 1, wide: undefined, clash: undefined, g: undefined, km: Math.round(kmApart(...at, 30.3165, 78.0322)) }); }

// ---------- areas ----------
const hasAreas = () => c.mode === 'buy' && (purpose !== 'any' || c.plan.some((k) => ['home', 'shop', 'work', 'farm'].includes(k)));
function areaList(el) {
  $('tab-n').textContent = num(list.length); $('count').textContent = areas.length; $('count-word').textContent = found > areas.length ? `best of ${found} areas` : areas.length === 1 ? 'target area' : 'target areas';
  const guide = () => { const d = document.createElement('details'); d.className = 'grp'; d.innerHTML = '<summary>Guide to 28 areas from your notes</summary><div></div>'; zoneList(d.lastChild); return d; };
  if (!hasAreas()) {
    $('count').textContent = 'Find'; $('count-word').textContent = 'target areas';
    const w = document.createElement('div'); w.className = 'main'; w.innerHTML = `<p>${c.mode === 'rent' ? 'Target areas work for buying. Switch the deal to Buy, then pick a purpose.' : 'Pick what the land or home is for. We then search every 500 m square of the valley, not only places with adverts.'}</p>${Object.entries(PURPOSES).filter(([k]) => k !== 'any').map(([k, p]) => `<button class="ghost" style="text-align:left" data-p="${k}"><b>${p.name}</b><br><small>${p.tip}</small></button>`).join('')}`;
    w.onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) setPurpose(b.dataset.p); };
    return el.replaceChildren(w, guide());
  }
  const top = areas.map((t, i) => {
    const d = document.createElement('button'); d.className = 'card open';
    d.innerHTML = `<div class="top" style="padding-right:0"><span class="rank">${i + 1}</span><b>${esc(t.name)}</b><span class="score">${t.fit}% fit</span></div><div class="tags"><span>${num(t.acres)} acres fit</span><span>${t.rate ? `about ${inr(t.rate)}/gaj` : 'no plot prices'}</span><span>${t.ids.length ? `${pl(t.ids.length, 'property').replace('propertys', 'properties')} near it` : 'nothing listed near it'}</span></div><p class="brief"><span class="y">${esc(t.good.slice(0, 3).join(' · ') || 'Meets the basic needs')}</span>${t.bad.length || t.cases ? `<span class="n">${esc([...(t.cases ? [`${pl(t.cases, 'illegal plotting case')} nearby`] : []), ...t.bad].slice(0, 2).join(' · '))}</span>` : ''}</p>`;
    d.onclick = () => showArea({ name: t.name, lat: t.lat, lng: t.lng, r: 1000 }, t);
    return d;
  });
  const p = document.createElement('p'); p.className = 'fine foot'; p.style.paddingBottom = '10px';
  p.textContent = `${PURPOSES[purpose].tip || ''} Places no plan covers, such as Thano, are left out where the plan matters. This is a first screen of map data, not advice to buy.`;
  el.replaceChildren(p, ...(top.length ? top : [note('No area has enough fitting land. Lower the acres, raise the budget, or remove a filter.')]), guide());
}
async function pixelsBoth() {
  pics ||= Promise.all(['a', 'b'].map((k) => pixels(`${BASE}gov/lookup-${k}.png`)));
  const g = await pics.catch(() => ((pics = null), []));
  if (g[0] && !look) look = { a: g[0].getImageData(0, 0, ...gov.lookup.size).data, b: g[1].getImageData(0, 0, ...gov.lookup.size).data };
  return look;
}
/** Everything about a piece of land: a target area, a saved area, or any spot you click. */
async function showArea(x, t = areas.find((y) => y.name === x.name && y.lat === x.lat)) {
  if (!gov || !(await pixelsBoth())) return toast('Could not load the land data.');
  const r = x.r || 500, L = landIn(look, gov.lookup, x.lat, x.lng, r);
  if (!L) return toast('This spot is outside our map.');
  openId = null; area = { ...x, r };
  const at = lookupCell(x.lng, x.lat, gov.lookup), i = (at[1] * gov.lookup.size[0] + at[0]) * 4, f = decodeLand(look.a.subarray(i, i + 3), look.b.subarray(i, i + 3)), here = useAt(f), w = warnings(f);
  const m = sq.reduce((b, q) => (!b || kmApart(q.lat, q.lng, x.lat, x.lng) < kmApart(b.lat, b.lng, x.lat, x.lng) ? q : b), null), near = m && kmApart(m.lat, m.lng, x.lat, x.lng) < 0.6 ? m : null, l = life && lifeAt(life, x.lat, x.lng), km = kmApart(x.lat, x.lng, 30.3165, 78.0322);
  const ids = t ? t.ids : list.filter((h) => h.lat && !h.wide && kmApart(h.lat, h.lng, x.lat, x.lng) * 1000 <= r).map((h) => h.id), was = places.findIndex((p) => p.lat === x.lat && p.lng === x.lng), q = `${x.lat.toFixed(6)},${x.lng.toFixed(6)}`;
  const zone = f.z41 ? `${gov.zones2041[f.z41]} <small>2041 draft</small>` : f.z31 ? `${gov.zones2031[f.z31]} <small>2031 plan${f.rough ? ', roughly placed sheet' : ''}</small>` : 'No plan we can read here';
  $('detail').innerHTML = `<div class="row"><button class="link" id="back">← Back to the list</button></div>
    <h2>${esc(x.name)}</h2><p class="fine">${t ? `Target area for “${PURPOSES[purpose].name.toLowerCase()}”. ${t.fit}% fit, ${num(t.acres)} acres that fit. The marked spot is its middle.` : `${km.toFixed(1)} km from the city centre. Click anywhere on the map to read another spot.`}</p>
    ${shot(x.lat, x.lng, r)}
    <div class="row"><div class="line"><label for="a-r">Look within</label><select id="a-r">${[250, 500, 1000, 2000].map((v) => `<option value="${v}" ${v === r ? 'selected' : ''}>${far(v === 1000 || v === 2000 ? v : v)}</option>`).join('')}</select></div><button class="solid" id="a-save">${was < 0 ? 'Save this area' : 'Remove from saved'}</button></div>
    ${was < 0 ? '' : `<label class="fine">Your note<input class="note" id="a-note" maxlength="200" value="${esc(places[was].note || '')}"></label>`}
    ${t ? `<h3>Why it is a target</h3>${whyList({ good: t.good, bad: [...(t.cases ? [`${pl(t.cases, 'illegal plotting case')} within 1.5 km`] : []), ...t.bad], unknown: t.rate ? [] : ['plot prices'] })}` : ''}
    <h3>Land within ${far(r)}: ${num(L.acres)} acres</h3>${L.covered ? useBar(L.use, ' ac') : '<p class="fine">No plan we can read covers this land. Ask MDDA which plan applies.</p>'}
    ${table([['Free of river, forest and steep ground', `${num(L.safe)} acres`], ['Low ground by a river', `${L.low}%`], ['Forest, park, military', `${L.green}%`], ['Steep, 15° or more', `${L.steep}%`], ['Height', L.elev[0] === L.elev[1] ? `${num(L.elev[0])} m` : `${num(L.elev[0])} to ${num(L.elev[1])} m`], ['Plots ask about', near?.rate ? `${inr(near.rate)} a gaj <small>${near.plots} different offers within 2 km</small>` : 'Too few priced plots']])}
    <p class="fine">Acres are land, not free plots. Much of it may already be built on.</p>
    <h3>Properties ${t ? 'within 1.5 km' : 'here'} (${ids.length})</h3><div id="a-homes"></div>${ids.length ? '<button class="ghost" id="a-only">Show only these</button>' : `<p class="fine">None that match your filters.</p>`}
    ${l ? sides(l, near, km) : ''}
    <h3>Exactly at the marked spot</h3>${table([['Land use', zone], ['Height and slope', `${num(f.elev)} m, ${f.slope < 3 ? 'almost flat' : `about ${f.slope}°`}`], ['Nearest river', f.far ? 'More than 5 km' : `About ${num(f.river)} m`]])}${w.length ? `<ul class="warn">${w.map((y) => `<li>${esc(y)}</li>`).join('')}</ul>` : ''}
    ${near && l ? `<details class="mini"><summary>Every distance</summary>${table([...placeRows(l), ['Traffic jam spot', `${far(l.jam[0])} <small>${esc(l.jam[1])}</small>`], ['Railway line', far(l.rail)], ...roadRows(near)])}</details>` : ''}
    ${nearby(x.lat, x.lng)}
    <div class="btns">${link(`https://www.google.com/maps/search/?api=1&query=${q}`, 'Google Maps')}${traffic(x.lat, x.lng)}${link(`https://earth.google.com/web/@${q},${f.elev}a,900d,35y,0h,55t,0r`, 'Google Earth in 3D')}</div>
    <p class="fine">A first check from map data. Plan edges can be 60 m or more off. Confirm with MDDA and the revenue record.</p>`;
  $('a-homes').replaceChildren(...ids.slice(0, 4).map((k) => card(byId.get(k))));
  openPanel();
  if ($('a-only')) $('a-only').onclick = () => { spot = { ids: new Set(ids), title: `${pl(ids.length, 'property').replace('propertys', 'properties')} in ${x.name}` }; tab = 'all'; closeDetail(); drawList(); paint(); };
  $('a-r').onchange = (e) => showArea({ ...x, r: +e.target.value }, null);
  $('a-save').onclick = () => { was < 0 ? places.push({ name: x.name, lat: x.lat, lng: x.lng, r }) : places.splice(was, 1); store.set('areas', places); showArea({ ...x, r }, t); drawList(); paint(); };
  if ($('a-note')) $('a-note').oninput = (e) => { places[was].note = e.target.value; store.set('areas', places); };
  mark();
  if (t) map?.flyTo({ center: [x.lng, x.lat], zoom: 13, duration: 900 });
}
function closeDetail() { $('detail').hidden = true; openId = null; area = null; document.body.classList.remove('wide'); map?.resize(); mark(null); }

function zoneList(el) {
  let g = '';
  el.innerHTML = `<p class="fine foot">From your own notes. Heights and prices are re-measured, because the notes’ heights were 200 to 450 m too low in the valley. Its scores, flood and legal claims are not used.</p>` + D.zones.map((z, i) => {
    const head = z.group !== g ? `<div class="big">${esc((g = z.group))}</div>` : '';
    return `${head}<div class="zone"><div class="row"><button class="link" data-z="${i}"><b>${esc(z.name)}</b></button><span>${z.seen.length > 1 ? `${inr(z.seen[2])}/gaj` : ''}</span></div><small>${[z.g && `${num(z.g.elev)} m high`, z.seen.length > 1 ? `most ask ${inr(z.seen[1])} to ${inr(z.seen[3])}, ${pl(z.seen[0], 'plot')}` : 'too few priced plots', `your notes: ${esc(z.notes.price)}`, z.g && z.g.low > 15 && `${z.g.low}% low ground by a river`, z.g && z.g.green > 15 && `${z.g.green}% forest or restricted`, z.g && z.g.steep > 30 && 'steep'].filter(Boolean).join(' · ')}</small></div>`;
  }).join('');
  el.onclick = (e) => { const b = e.target.closest('[data-z]'); if (!b) return; const z = D.zones[b.dataset.z]; map.flyTo({ center: [z.at[1], z.at[0]], zoom: 13, duration: 900 }); showArea({ name: z.name, lat: z.at[0], lng: z.at[1], r: 1000 }, null); };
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
  projects: () => [...(roads?.features || []).map((f) => ({ ...f, properties: { ...f.properties, maybe: ['waiting', 'planned', 'disputed'].includes(f.properties.status) } })), ...(news?.projects || []).filter((p) => p.at && p.status !== 'dropped').map((p) => point(p.at[1], p.at[0], { id: p.id, label: p.name }))],
  jam: () => (life?.jams || []).flatMap((j) => [...(j.line ? [{ type: 'Feature', properties: { label: j.name }, geometry: { type: 'LineString', coordinates: j.line } }] : []), point(j.at[1], j.at[0], { label: j.name })]),
  rail: () => (life?.rail || []).map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })),
  life: (k) => (life?.places[k] || []).map(([lat, lng, label]) => point(lng, lat, { label, k })),
  student: () => [['university', 2], ['institute', 1], ['hostel', 1]].flatMap(([k, w]) => (life?.places[k] || []).map(([lat, lng]) => point(lng, lat, { w }))),
  cases: () => casePlaces(news?.cases || []).map((x) => point(x.lng, x.lat, { area: x.area, n: x.list.length, label: String(x.list.length) })),
  prices: () => { const at = {}; for (const h of items) if (h.lat && !h.wide && h.loc === 'area') at[h.area?.split(', ')[0]] ||= [h.lng, h.lat]; return Object.entries(D.plot_rates).filter(([a, r]) => at[a] && r[0] >= 5).map(([a, [n, m]]) => point(...at[a], { area: a, n, label: `₹${Math.round(m / 1000)}k\n${a}`, color: priceColor(m) })); },
  zones: () => D.zones.map((z, i) => point(z.at[1], z.at[0], { i, label: z.name.split(' / ')[0], color: '#2f4f7c' })),
};
const ctx = () => ({ base: BASE, gov, strength: strength / 100, data: layerData });
function drawLayers() {
  buttons($('base'), [['map', 'Map'], ['sat', 'Satellite'], ['dark', 'Dark']], (v) => base === v, (v) => { store.set('base', (base = v)); ready = false; map.setStyle(styleOf(v), { diff: false }); drawLayers(); });
  const opened = new Set([...$('layers').querySelectorAll('details[open]')].map((d) => d.dataset.g)), first = !$('layers').childElementCount;
  $('layers').innerHTML = LAYERS.map(([g, ls]) => { const k = ls.filter((l) => on.includes(l.id)).length; return `<details data-g="${g}" ${(first ? k : opened.has(g)) ? 'open' : ''}><summary>${g}<em class="${k ? 'set' : ''}">${k ? `${k} of ${ls.length} on` : ls.length}</em></summary><div class="in">${ls.map((l) => `<label class="tick"><input type="checkbox" data-l="${l.id}" ${on.includes(l.id) ? 'checked' : ''}><i class="sw ${l.line ? 'ln' : l.dot ? 'dt' : ''}" style="background:${l.color}"></i><span>${l.name}<small>${link(l.src[1], l.src[0])}${on.includes(l.id) && l.note ? `. ${l.note}` : ''}</small></span></label>${on.includes(l.id) && l.key ? `<div class="key">${l.key.map(([k, t]) => `<span><i style="background:${k}"></i>${t}</span>`).join('')}</div>` : ''}`).join('')}</div></details>`; }).join('');
  drawSide(); drawQuick();
}
const QUICK = [['Master plan', ['plan2041']], ['New roads', ['projects']], ['Power lines', ['power']], ['Traffic jams', ['jam']], ['Forest, army', ['forest', 'protected', 'reserved']], ['Rivers, floods', ['river', 'flood']], ['Student areas', ['student']], ['Illegal plotting', ['cases']]];
function setLayers(ids, yes) { for (const id of ids) { if (on.includes(id) === yes) continue; on = flip(on, id); const l = ALL.find((x) => x.id === id); if (ready) yes ? putLayer(l) : dropLayer(map, l); } store.set('layers2', on); drawLayers(); }
function drawQuick() { buttons($('quick'), QUICK.map(([n, ids]) => [ids, `<i style="--c:${ALL.find((x) => x.id === ids[0]).color}"></i>${n}`]), (ids) => ids.every((x) => on.includes(x)), (ids) => setLayers(ids, !ids.every((x) => on.includes(x)))); }
function bindLayers() {
  $('layers-off').onclick = () => setLayers([...on], false);
  $('strength').value = strength;
  $('strength').oninput = (e) => { store.set('strength', (strength = +e.target.value)); if (ready) ALL.filter((l) => on.includes(l.id)).forEach((l) => setStrength(map, l, strength / 100)); };
  $('layers').onchange = (e) => {
    const id = e.target.dataset.l, l = ALL.find((x) => x.id === id);
    on = flip(on, id); store.set('layers2', on); drawLayers();
    $('layers').querySelector(`[data-l="${id}"]`)?.focus({ preventScroll: true });
    if (ready) on.includes(id) ? putLayer(l) : dropLayer(map, l);
  };
}
function putLayer(l) { if ((l.pic && !gov) || (['projects', 'cases'].includes(l.id) && !news) || ((l.life || ['jam', 'rail', 'student'].includes(l.id)) && !life)) return toast(`Could not load ${l.name.toLowerCase()}.`); addLayer(map, l, ctx()); }

// ---------- map ----------
const styleOf = (b) => (b === 'sat' ? { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: { sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18, attribution: 'Imagery © Esri, Maxar' } }, layers: [{ id: 'sat', type: 'raster', source: 'sat' }] } : `https://tiles.openfreemap.org/styles/${b === 'dark' ? 'dark' : 'positron'}`);
const empty = { type: 'FeatureCollection', features: [] };
function setup() {
  const src = (id) => map.addSource(id, { type: 'geojson', data: empty });
  ['targets', 'target-edge', 'target-n', 'sel', 'mine'].forEach(src);
  map.addSource('homes', { type: 'geojson', data: empty, cluster: true, clusterRadius: 46, clusterMaxZoom: 12, clusterProperties: { sum: ['+', ['get', 'n']] } });
  const INK = '#23272b', GO = '#b8430f', num = (k) => ['step', ['get', k], 11, 10, 14, 100, 18, 500, 23];
  map.addLayer({ id: 'target-fill', type: 'fill', source: 'targets', paint: { 'fill-color': GO, 'fill-opacity': 0.17, 'fill-antialias': false } });
  map.addLayer({ id: 'target-line', type: 'line', source: 'target-edge', paint: { 'line-color': GO, 'line-width': 1.6 } });
  map.addLayer({ id: 'sel-area', type: 'fill', source: 'sel', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': GO, 'fill-opacity': 0.1 } });
  map.addLayer({ id: 'sel-line', type: 'line', source: 'sel', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': GO, 'line-width': 2.4, 'line-dasharray': [3, 2] } });
  map.addLayer({ id: 'cluster', type: 'circle', source: 'homes', filter: ['has', 'point_count'], paint: { 'circle-radius': num('sum'), 'circle-color': INK, 'circle-opacity': 0.82, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
  map.addLayer({ id: 'cluster-n', type: 'symbol', source: 'homes', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'sum'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
  map.addLayer({ id: 'spot', type: 'circle', source: 'homes', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': ['case', ['>', ['get', 'n'], 1], num('n'), 7], 'circle-color': ['case', ['get', 'exact'], INK, '#fff'], 'circle-stroke-color': ['case', ['get', 'exact'], '#fff', INK], 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'spot-n', type: 'symbol', source: 'homes', filter: ['all', ['!', ['has', 'point_count']], ['>', ['get', 'n'], 1]], layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': ['case', ['get', 'exact'], '#fff', INK] } });
  map.addLayer({ id: 'spot-name', type: 'symbol', source: 'homes', minzoom: 12.8, filter: ['!', ['has', 'point_count']], layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-offset': [0, 1.5], 'text-anchor': 'top' }, paint: { 'text-color': INK, 'text-halo-color': '#fff', 'text-halo-width': 1.6 } });
  map.addLayer({ id: 'target-n', type: 'symbol', source: 'target-n', layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'symbol-sort-key': ['get', 'i'], 'text-padding': 6 }, paint: { 'text-color': '#8f3209', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
  map.addLayer({ id: 'mine', type: 'symbol', source: 'mine', layout: { 'text-field': ['concat', '♥ ', ['get', 'label']], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': GO, 'text-halo-color': '#fff', 'text-halo-width': 2.2 } });
  map.addLayer({ id: 'sel', type: 'circle', source: 'sel', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 14, 'circle-color': 'transparent', 'circle-stroke-color': GO, 'circle-stroke-width': 4 } });
  ready = true;
  ALL.filter((l) => on.includes(l.id)).sort((a, b) => (b.pic || 0) - (a.pic || 0)).forEach(putLayer);
  paint();
}
function paint() {
  if (!ready) return;
  const l = spot ? list.filter((h) => spot.ids.has(h.id)) : list, s = spots(l), fc = (features) => ({ type: 'FeatureCollection', features }), one = (a, exact) => { const h = a.ids.length === 1 && byId.get(a.ids[0]); return point(a.lng, a.lat, { key: a.key, n: a.ids.length, exact, label: `${a.name || ''}${h && h.price ? `\n${priceText(h)}` : ''}` }); };
  const far = tab === 'targets';   // on the areas tab the areas come first, and homes step back
  map.getSource('homes').setData(fc([...s.areas.map((a) => one(a, false)), ...s.dots.map((d) => one(d, true))]));
  for (const k of ['cluster', 'spot']) { map.setPaintProperty(k, 'circle-opacity', far ? 0.25 : k === 'cluster' ? 0.82 : 1); map.setPaintProperty(k, 'circle-stroke-opacity', far ? 0.3 : 1); }
  for (const k of ['cluster-n', 'spot-n', 'spot-name']) map.setLayoutProperty(k, 'visibility', far ? 'none' : 'visible');
  const show = areas, sh = show.map(shapes);
  map.getSource('targets').setData(fc(show.map((t, i) => ({ type: 'Feature', properties: { i }, geometry: { type: 'MultiPolygon', coordinates: sh[i].box } }))));
  map.getSource('target-edge').setData(fc(show.map((t, i) => ({ type: 'Feature', properties: { i }, geometry: { type: 'MultiLineString', coordinates: sh[i].edge } }))));
  map.getSource('target-n').setData(fc(show.map((t, i) => point(t.lng, t.lat, { i, label: `${i + 1}. ${t.name}` }))));
  map.setLayoutProperty('target-n', 'visibility', far ? 'visible' : 'none'); map.setPaintProperty('target-fill', 'fill-opacity', far ? 0.24 : 0.1); map.setPaintProperty('target-line', 'line-opacity', far ? 1 : 0.45);
  map.getSource('mine').setData(fc(places.map((x) => point(x.lng, x.lat, { label: x.name }))));
  $('legend').innerHTML = `<span><i style="background:var(--ink);opacity:.8;width:16px;height:16px"></i>Large, with a number: a group, zoom in</span><span><i style="background:var(--ink)"></i>Exact place known</span><span><i class="o"></i>Only the area known</span>${areas.length ? '<span><i class="t"></i>Target area</span>' : ''}${c.plan.map((k) => USES[k] && `<span><i style="border-radius:3px;background:${USES[k].color}"></i>Plan: ${USES[k].name.toLowerCase()}</span>`).filter(Boolean).join('')}`;
  paintPlan();
}
// the chosen land uses, painted from the plan grid
let painted = '';
async function paintPlan() {
  const uses = c.plan.filter((k) => USES[k]), want = uses.join();
  if (want === painted && (!want || map.getSource('planmask'))) return;
  painted = want;
  if (!want) { if (map.getLayer('planmask')) map.removeLayer('planmask'); if (map.getSource('planmask')) map.removeSource('planmask'); return; }
  if (!gov || !(await pixelsBoth()) || painted !== want || !ready) return;
  const [W, H] = gov.lookup.size, k = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = k.getContext('2d'), im = g.createImageData(W, H), [s, w, n, e] = gov.lookup.bbox;
  paintUses(look, im.data, uses); g.putImageData(im, 0, 0);
  if (map.getLayer('planmask')) map.removeLayer('planmask'); if (map.getSource('planmask')) map.removeSource('planmask');
  map.addSource('planmask', { type: 'image', url: k.toDataURL(), coordinates: [[w, n], [e, n], [e, s], [w, s]] });
  map.addLayer({ id: 'planmask', type: 'raster', source: 'planmask', paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.75, 15, 0.35], 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, 'target-fill');
}
function mark(h) {
  const x = h || byId.get(openId); if (!ready) return;
  const round = (a, b, r) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring(a, b, r)] } });
  map.getSource('sel').setData(!x?.lat ? (area ? round(area.lat, area.lng, area.r) : empty) : x.loc === 'building' || x.loc === 'pin' ? point(x.lng, x.lat, {}) : round(x.lat, x.lng, x.wide || 700));
}

const pop = (at, html) => { popup?.remove(); popup = new maplibregl.Popup({ maxWidth: '320px' }).setLngLat(at).setHTML(html).addTo(map); };
function click(e) {
  if (!ready) return;
  const near = [[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], hit = (ids, at = near) => { const l = ids.filter((i) => map.getLayer(i)); return l.length ? map.queryRenderedFeatures(at, { layers: l })[0]?.properties : null; };
  const pick = (p) => {
    const s = spots(spot ? list.filter((h) => spot.ids.has(h.id)) : list), a = s[p.exact ? 'dots' : 'areas'].find((x) => x.key === p.key);
    if (!a) return;
    if (a.ids.length === 1) return show(a.ids[0], false);
    tab = 'all'; closeDetail();
    spot = { ids: new Set(a.ids), title: `${pl(a.ids.length, 'property').replace('propertys', 'properties')} ${p.exact ? 'at' : 'somewhere around'} ${a.name}` };
    drawList(); paint(); if (innerWidth <= 860) pane('results');
  };
  let p;
  const top = tab !== 'targets';
  if (top && (p = hit(['cluster']))) return void map.getSource('homes').getClusterExpansionZoom(p.cluster_id).then((zoom) => map.easeTo({ center: e.lngLat, zoom: Math.min(14, zoom + 0.3) }));
  if (top && (p = hit(['spot']))) return pick(p);
  if ((p = hit(['mine']))) { const x = places.find((y) => y.name === p.label); if (x) return showArea(x); }
  if ((p = hit(['L-projects-dot', 'L-projects', 'L-projects-maybe']))) { const x = news.projects.find((y) => y.id === p.id); return pop(e.lngLat, x ? `${projectBody(x)}${p.how ? `<p class="fine">On the map: ${esc(p.how)}</p>` : ''}` : `<b>${esc(p.name)}</b><p>${esc(p.how)}</p>`); }
  if ((p = hit(['L-jam', 'L-jam-dot']))) return pop(e.lngLat, `<b>Reported traffic jam: ${esc(p.label)}</b><p>Named by the Dehradun traffic police chief in 2026.</p><p class="fine">${traffic(e.lngLat.lat, e.lngLat.lng)}</p>`);
  if ((p = hit(['L-power', 'L-substation-dot', 'L-power-dot']))) return pop(e.lngLat, `<b>${esc(p.name || 'High-voltage line')}</b><p>No building is allowed too close to these lines, and the distance grows with voltage. Ask PTCUL for the clear width.</p><p class="fine">OpenStreetMap</p>`);
  if ((p = hit(['L-cases']))) { const l = news.cases.filter((x) => x.area === p.area); return pop(e.lngLat, `<b>${pl(l.length, 'illegal plotting case')} in ${esc(p.area)}</b><ul>${l.slice(0, 12).map((x) => `<li>${esc(x.address || 'No address')} <small>${esc(x.case)}</small></li>`).join('')}</ul><p class="fine">${link('https://mddaonline.in/index.php/illegal-unauthorized-plotting/', 'MDDA lists')}. Some may be settled.</p>`); }
  if ((p = hit(ALL.filter((l) => l.life || l.extra).map((l) => `L-${l.id}-dot`)))) return pop(e.lngLat, `<b>${esc(p.label || p.name || NEAR[p.k] || 'Place')}</b><p class="fine">OpenStreetMap</p>`);
  if (!top && (p = hit(['target-fill']))) { const t = areas[p.i]; if (t) return showArea({ name: t.name, lat: t.lat, lng: t.lng, r: 1000 }, t); }
  const { lat, lng } = e.lngLat, n = names.reduce((b, x) => (!b || kmApart(lat, lng, x[1], x[2]) < kmApart(lat, lng, b[1], b[2]) ? x : b), null);
  showArea({ name: n && kmApart(lat, lng, n[1], n[2]) < 3 ? `Near ${n[0]}` : 'This spot', lat, lng, r: area?.r || 500 }, null);
}
const pixels = async (url) => { const im = new Image(); im.src = url; await im.decode(); const k = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }), g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return g; };

function addItems(rows) { for (const h of rows) { setPin(h); prepare(h, D, news?.cases, life); items.push(h); byId.set(h.id, h); } }
async function boot() {
  const get = (f) => fetch(BASE + f).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
  bindFilters(); bindLayers();
  try { let grid; [D, gov, news, life, grid, roads] = await Promise.all([get('dehradun-finder.json'), ...['gov', 'news', 'life', 'grid'].map((k) => get(`gov/${k}.json`).catch(() => null)), get('gov/upcoming.geojson').catch(() => null)]); if (grid) { sq = squares(grid, life); names = grid.names; } }
  catch { $('count').textContent = ''; $('count-word').textContent = 'Could not load'; return $('list').replaceChildren(note('The property list did not load. Reload the page to try again.')); }
  addItems(D.items); addItems(mine); addRents(items);
  for (const h of items) if (h.loc === 'area' && h.lat) areaAt[h.area.split(', ')[0]] ||= { lat: h.lat, lng: h.lng, ...(h.wide ? { wide: h.wide } : {}), ...(h.g ? { g: h.g } : {}) };
  $('area-list').replaceChildren(...Object.keys(areaAt).sort().map((a) => new Option(a)));
  $('about').innerHTML = `${num(D.items.length)} properties, collected up to ${day(D.made)}. YouTube videos from ${day(D.youtube[0])}. We keep no phone numbers: open the listing to reach the seller. ~ means rate × size.`;
  drawLayers(); drawNews(); drawPrefs(); apply();
  try {
    map = new maplibregl.Map({ container: 'map', style: styleOf(base), center: [78.03, 30.33], zoom: 10.7, attributionControl: { compact: true } });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.GeolocateControl({}), 'top-right');
    map.addControl(new maplibregl.ScaleControl({}), 'bottom-right');
    map.on('style.load', setup);
    map.on('click', click);
    map.on('moveend', () => { if ($('inview').checked && !spot) drawList(); });
    for (const l of ['cluster', 'spot', 'target-fill', 'mine']) { map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer')); map.on('mouseleave', l, () => (map.getCanvas().style.cursor = '')); }
  } catch { $('map').innerHTML = '<p class="empty">The map needs WebGL, which this browser has turned off. The list still works.</p>'; }
}
boot();
