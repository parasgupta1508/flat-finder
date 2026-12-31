// Dehradun Property Finder: filters and map layers on the left, map in the middle, matching homes on the right.
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import { formatINR } from '../filters.js';
import { HOME_KINDS, STATUS, casePlaces, casesNear, decodeLand, homeTitle, lookupCell, projectsNear, rateSearch, sizeLabel, warnings } from '../homes.js';
import { TOWNS, CHECKS, DEFAULTS, GROUPS, inUse, LOC, PREFS, PRIORITIES, SETTINGS, SORTS, SOURCES, grouped, ownFind, prepare, ring, search, shortlist, spots, cleanFind, APPROVAL, approvalOf, cameBy, FROM, suggest } from './logic.js';
import { NEAR, lifeAt, quality } from './life.js';
import { BUYERS, gradeColor, rate, ratesBook, reachOf, redFlags, unitRate } from './rating.js';
import { ENTRY, HOW, FACETS, NO_FACETS, TYPE, buildSocieties, cleanContacts, firmRows, passes, picked, sortDealers } from './society.js';
import { PURPOSES, USES, addRents, far, inside, kmApart, landIn, paintUses, shapes, squares, targets, useAt, NO, YES } from './plan.js';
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
let on = store.get('layers3', ['soc']).filter((k) => ALL.some((l) => l.id === k)), base = store.get('base', 'map'), strength = store.get('strength', 65), sort = store.get('sort2', 'best'), group = store.get('group2', 'none');
const saved = new Set(store.get('saved', [])), hidden = new Set(store.get('hidden', [])), openGroups = new Map();
let mine = store.get('mine', []), prefs = { ...PREFS, ...store.get('prefs', {}) };
if (!store.get('prefs-rated', 0)) { prefs.weight = { rating: PREFS.weight.rating, ...prefs.weight }; store.set('prefs-rated', 1); store.set('prefs', prefs); }   // choices saved before the overall rating was one of them
const phone = () => innerWidth <= 860, PANELS_OK = ['filters', 'soc', 'dealers', 'land', 'infra', 'around', 'facts'];
let left = phone() ? '' : (PANELS_OK.includes(store.get('left2', '')) ? store.get('left2', '') : ''), right = phone() ? false : store.get('right', true), lastLeft = left || 'filters', opened = false;   // which panel is open, and whether a property opened the right one
let landOn = store.get('land', false), infraKind = 'all', infraOpen = null, homesOn = store.get('homes', true), appr = null, index = [], socs = [], socOf = new Map(), sf = { ...NO_FACETS }, socAll = false, dealers = [], dealKind = 'sell', dealAll = false, book = null, reach = null, usualRates = null, three = false, findKind = '';
let life, sq = [], names = [], areas = [], found = 0, area = null, look = null, roads = null, purpose = store.get('purpose', 'any'), buyer = BUYERS[store.get('buyer', 'all')] ? store.get('buyer', 'all') : 'all', acres = store.get('acres', 50);
const places = store.get('areas', []), pins = store.get('pins', {});   // areas you saved, exact points you set
for (const k in prefs.weight) prefs.weight[k] = Math.min(2, prefs.weight[k]);
const per = () => (c.mode === 'buy' ? 1e5 : 1e3);   // prices are typed in lakh, rents in thousands

// ---------- left: filters ----------
const flip = (a, v) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);
function buttons(el, opts, isOn, click) {
  el.replaceChildren(...opts.map(([v, label]) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = label; b.className = isOn(v) ? 'on' : ''; b.setAttribute('aria-pressed', isOn(v)); b.onclick = () => click(v); return b; }));
}
const tick = (attr, checked, name, small, n, color, cls = '') => `<label class="tick ${cls}"><input type="checkbox" ${attr} ${checked ? 'checked' : ''}>${color ? `<i class="sw dt" style="background:${color}"></i>` : ''}<span>${name}${small ? `<small>${small}</small>` : ''}</span>${n != null ? `<b class="n">${num(n)}</b>` : ''}</label>`;
const change = (p) => { c = { ...c, ...p }; spot = null; if (p.appr) { const o = p.appr.filter((k) => !APPROVAL[k].claim); sf = { ...sf, ok: o }; refreshSoc(); } apply(); };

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
  const at0 = document.activeElement?.dataset?.plan;
  $('plan').innerHTML = Object.entries({ ...USES, none: { name: 'No plan we can read', color: '#b9b4a8' } }).map(([k, u]) => { const ac = k !== 'none' && acresOf(k); return `<button class="pick ${c.plan.includes(k) ? 'on' : ''}" data-plan="${k}" aria-pressed="${c.plan.includes(k)}"><i style="background:${u.color}"></i><b>${u.name}</b><span>${num(n.plan[k] || 0)} listed</span><small>${MEANS[k]}${ac ? ` About ${num(ac)} acres.` : ''}</small></button>`; }).join('');
  if (at0) $('plan').querySelector(`[data-plan="${at0}"]`)?.focus({ preventScroll: true });
  $('land-on').checked = landOn;
  document.querySelectorAll('[data-want]').forEach((el) => buttons(el, [['', 'Anything'], ['home', 'A home'], ['shop', 'A shop'], ['farm', 'A farm'], ['work', 'Industry']], (v) => (v ? c.plan.length === 1 && c.plan[0] === v : !c.plan.length), (v) => { store.set('land', (landOn = !!v)); change({ plan: v ? [v] : [] }); }));
  document.querySelectorAll('[data-want-tip]').forEach((el) => (el.innerHTML = yesNo() ? `<span class="ok">Green</span>: the government plan allows it. <b style="color:#b5513f">Red</b>: it does not. No colour: no plan we can read. The list shows only properties on green land.` : 'Pick one. The map turns green where the government plan allows it, and red where it does not.'));
  { const nc = (k) => socs.filter((x) => x[k]).length; $('appr').innerHTML = Object.entries(APPROVAL).map(([k, a]) => tick(`data-appr="${k}"`, c.appr.includes(k), a.name, a.claim ? 'Not checked. No official record found by name' : `${num(nc(k))} colonies on the official list`, n.appr[k] || 0)).join('') + '<p class="fine" style="text-align:right">Right: properties you can see now</p>'; }
  buttons($('from'), [['', 'All'], ...Object.entries(FROM).map(([k, t]) => [k, `${t} <small>${num(n.from[k] || 0)}</small>`])], (v) => c.from === v, (v) => change({ from: v }));
  const qb = (k, text, on2) => { $(`qb-${k}`).innerHTML = `${esc(text)}${on2 ? `<span class="x" data-clear="${k}" aria-hidden="true">✕</span>` : ''}`; $(`qb-${k}`).parentElement.classList.toggle('set', !!on2); }, u = c.mode === 'buy' ? 'L' : 'k', kd = c.kinds.map((k) => short[k] || HOME_KINDS[k]), pr = (a, b, z) => (a && b ? `${a}–${b}${z}` : a ? `${a}${z}+` : b ? `up to ${b}${z}` : '');
  qb('type', `${c.mode === 'rent' ? 'Rent' : 'Buy'}${kd.length ? `: ${kd.slice(0, 2).join(', ')}${kd.length > 2 ? ` +${kd.length - 2}` : ''}` : ''}${c.bhk.length ? ` ${[...c.bhk].sort().join(',')} BHK` : ''}`, kd.length || c.bhk.length || c.mode === 'rent');
  { const t = [pr(c.min && c.min / per(), c.max && c.max / per(), u), pr(c.minGaj, c.maxGaj, ' gaj')].filter(Boolean); qb('price', t.length ? t.join(', ') : 'Price, size', t.length); }
  qb('appr', c.appr.length === 1 ? APPROVAL[c.appr[0]].short : c.appr.length ? `Approved (${c.appr.length})` : 'Approved', c.appr.length);
  { const part = c.channelsOff.length || Object.keys(SOURCES).some((k) => !c.src.includes(k)); qb('src', c.from ? FROM[c.from] : part ? 'From: some' : 'From', c.from || part); }
  qb('land', c.plan.length === 1 && USES[c.plan[0]] ? `Land: ${USES[c.plan[0]].name.toLowerCase()}` : c.plan.length ? `Land use (${c.plan.length})` : 'Land use', c.plan.length);
  buttons($('near'), Object.entries(NEAR), (v) => c.near.includes(v), (v) => change({ near: flip(c.near, v) }));
  $('nearKm').value = c.nearKm; $('student').checked = c.student; $('newRoad').value = c.newRoad;
  $('town').value = c.town; $('km').value = c.km; $('by').value = c.by; $('days').value = c.days; $('days-note').hidden = !c.days; $('said').checked = c.said;

  $('loc').innerHTML = Object.entries(LOC).map(([k, l]) => tick(`data-loc="${k}"`, c.loc.includes(k), l.name, l.tip, n.loc[k] || 0, l.color)).join('');
  const box = $('src').querySelector('.channels'), at = box?.scrollTop, chOpen = $('src').querySelector('details')?.open;
  $('src').innerHTML = Object.entries(GROUPS).map(([g, name]) => {
    const ks = Object.keys(SOURCES).filter((k) => SOURCES[k].group === g && (k !== 'fb' && k !== 'ig' && k !== 'my' ? true : mine.some((m) => m.src === k)));
    if (!ks.length) return '';
    return tick(`data-group="${g}"`, ks.every((k) => c.src.includes(k)), name, '', null, null, 'gh') + ks.map((k) => tick(`data-src="${k}"`, c.src.includes(k), SOURCES[k].name, '', n.src[k] || 0, SOURCES[k].color, 'sub')).join('')
      + (g === 'social' ? `<details class="mini sub" ${chOpen ? 'open' : ''}><summary>Choose channels (${D.channels.length})</summary><div class="row"><button class="link" data-ch="all">Show all</button><button class="link" data-ch="none">Hide all</button></div><div class="channels">${D.channels.map(([d, , f]) => tick(`data-channel="${esc(d)}"`, !c.channelsOff.includes(d), `${esc(d)} <button type="button" class="only" data-only="${esc(d)}">only this</button>`, f >= 1000 ? `${f >= 1e5 ? `${(f / 1e5).toFixed(1)} lakh` : `${num(Math.round(f / 100) / 10)} thousand`} followers` : '', n.channel[d] || 0)).join('')}</div></details>` : '');
  }).join('');
  if (at) $('src').querySelector('.channels').scrollTop = at;
  for (const i of $('src').querySelectorAll('[data-group]')) { const ks = Object.keys(SOURCES).filter((k) => SOURCES[k].group === i.dataset.group), some = ks.some((k) => c.src.includes(k)); i.indeterminate = some && !i.checked; }

  buttons($('setting'), Object.entries(SETTINGS).map(([k, s]) => [k, `${s.name}<small>${num(n.setting[k])}</small>`]), (v) => c.setting.includes(v), (v) => change({ setting: flip(c.setting, v) }));
  $('avoid').innerHTML = Object.entries(CHECKS).map(([k, x]) => tick(`data-avoid="${k}"`, c.avoid.includes(k), x.name, `Source: ${x.src}`)).join('') + tick('data-flag="cases"', c.cases, 'Illegal plotting case within 1.2 km', 'Source: MDDA lists') + tick('data-flag="odd"', c.odd, 'Price looks like a typing mistake', 'Source: our check');

  const all = Object.keys(LOC).length;
  const says = (id, t, off) => { $(id).textContent = t || off; $(id).className = t ? 'set' : ''; };
  says('s-near', [c.near.length && `${c.near.length} within ${c.nearKm} km`, c.student && 'student area'].filter(Boolean).join(', '), 'Anything');
  says('s-loc', [c.town && TOWNS[c.town].name, c.km && `${c.km} km`, c.newRoad && `new road ${c.newRoad} km`, c.loc.length < all && `${c.loc.length} of ${all}`].filter(Boolean).join(', '), 'Any');
  says('s-seller', [c.by && $('by').selectedOptions[0].text, c.days && `${c.days} days`].filter(Boolean).join(', '), 'Any');
  // says('s-src', (c.channelsOff.length || Object.keys(SOURCES).some((k) => !c.src.includes(k))) && 'Some hidden', 'All');
  says('s-setting', c.setting.map((k) => SETTINGS[k].name).join(', '), 'Any');
  const av = c.avoid.length + c.cases + c.odd;
  says('s-avoid', av && `${av} hidden`, 'None');
  const used = inUse(c, formatINR);
  { const extra = c.near.length + c.student + !!c.km + !!c.newRoad + (c.loc.length < all) + c.setting.length + av + !!c.by + !!c.days; $('qb-more').textContent = extra ? `More filters (${extra})` : 'More filters'; $('qb-more').parentElement.classList.toggle('set', extra > 0); }
  $('applied').replaceChildren(...used.map(({ label, patch }) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', `Remove filter: ${label}`); b.onclick = () => change(patch); return b; }));
  $('applied').hidden = !used.length; $('active').hidden = !used.length && purpose === 'any' && !socFiltered(); document.querySelectorAll('[data-done]').forEach((b) => (b.textContent = `Show ${pl(list.length, 'property').replace('propertys', 'properties')}`)); $('act-n').textContent = used.length ? `${num(list.length)} match` : '';
  drawSide(used.length);
  const term = [c.q || TOWNS[c.town || 'dehradun'].name, c.kinds.length === 1 ? HOME_KINDS[c.kinds[0]] : 'property', 'for sale'].join(' ');
  $('outside').innerHTML = [['99acres', '99acres.com'], ['Housing.com', 'housing.com'], ['OLX', 'olx.in'], ['Facebook', 'facebook.com'], ['Instagram', 'instagram.com']].map(([t, s]) => `<a target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(`site:${s} ${term} ${c.q ? 'Dehradun' : ''}`)}">${t}</a>`).join('');
}
const acresOf = (k) => Math.round(sq.reduce((t, m) => t + (m[k] || 0), 0) * 0.6178 / 100) * 100;   // a square of 500 m is 61.78 acres
const MEANS = { home: 'You can plan a house here.', shop: 'Shops and offices.', work: 'Factories and warehouses.', public: 'Schools, hospitals, offices. Not for house plots.', farm: 'No housing colony without a land-use change.', open: 'Parks, rivers and open land. No building.', none: 'Thano, the hills and other gaps. Ask MDDA.' };
const yesNo = () => landOn && c.plan.some((k) => USES[k]);
const PANELS = { filters: 'More filters', soc: 'Societies and colonies', dealers: 'Dealers and agents', land: 'What the land plan allows', infra: 'Upcoming: roads, malls, colleges', around: 'Map layers', facts: 'Land rates and notices' };
/** The map always stays. One panel opens on the left, the list on the right; on a phone only one of them at a time. */
function layout() {
  const b = document.body.classList; b.toggle('no-left', !left); b.toggle('no-right', !right);
  if (left) { lastLeft = left; $('left-title').textContent = PANELS[left]; }
  document.querySelectorAll('#left [data-side]').forEach((x) => (x.hidden = x.dataset.side !== left));
  document.querySelectorAll('#rail [data-open]').forEach((x) => { x.classList.toggle('on', x.dataset.open === left); x.setAttribute('aria-expanded', x.dataset.open === left); });
  $('fold-left').textContent = left ? '‹' : '›'; $('fold-right').textContent = right ? '›' : '‹';
  if (!phone()) { store.set('left2', left); store.set('right', right); }
}
function openLeft(k) {
  closePops(); left = k; if (k && phone()) { right = false; opened = false; }
  if (k === 'land' && !landOn) setLand(true);
  if (k === 'infra' && D) { setLayers(['projects'], true); drawInfra(); if (ready && !infraOpen && map.getZoom() > 12.5) wholeCity(); }
  if (k === 'soc' && D) { if (!on.includes('soc')) setLayers(['soc'], true); drawSocs(); }
  if (k === 'dealers' && D) drawDealers();
  if (k !== 'infra' && infraKind !== 'all') { infraKind = 'all'; infraMap(); }
  if (ready && D) paint();
  if (k === 'facts' && D) circle($('rate-q').value.trim());
  layout();
}
function openRight(yes) { right = yes; if (yes && phone()) left = ''; layout(); }
// ---------- the bar on the map ----------
function closePops() { document.querySelectorAll('.pop').forEach((p) => (p.hidden = true)); document.querySelectorAll('.qb').forEach((b) => b.setAttribute('aria-expanded', 'false')); $('hits').hidden = true; $('q').setAttribute('aria-expanded', 'false'); }
function setHomes(yes) { store.set('homes', (homesOn = yes)); if (ready) paint(); drawHomes(); }
function drawHomes() { $('homes-on').textContent = homesOn ? 'Hide properties' : 'Show properties'; $('homes-on').classList.toggle('off', !homesOn); $('homes-on').setAttribute('aria-pressed', !homesOn); }
const KIND = { area: 'Area', society: 'Society', road: 'Upcoming', dealer: 'Dealer' }, KINDS4 = [['', 'All'], ['area', 'Areas'], ['society', 'Societies'], ['dealer', 'Dealers'], ['road', 'Upcoming']];
function buildIndex() {
  const m = {}; for (const h of items) { const k = h.area?.split(', ')[0]; if (k) m[k] = (m[k] || 0) + 1; }
  index = [...Object.entries(m).map(([t, n]) => ({ t, k: 'area', n })), ...socs.filter((s) => !/^layout in/i.test(s.name)).flatMap((s) => [s, ...(s.also || []).map((name) => ({ ...s, name }))]).map((s) => ({ t: s.name, k: 'society', n: s.ids.length, id: s.id, tag: s.mdda || s.rera })), ...(news?.projects || []).filter((p) => p.status !== 'dropped').map((p) => ({ t: p.name, k: 'road', n: 0, id: p.id })), ...allFirms().map((d) => ({ t: d.name, k: 'dealer', n: d.n }))];
}
let hits = [], hitAt = -1;
function drawHits() {
  const q = $('q').value.trim(), pool = findKind ? index.filter((x) => x.k === findKind) : index; hits = q.length > 1 ? suggest(pool, q, 10) : [...pool].filter((x) => findKind || x.k === 'area').sort((a, b) => b.n - a.n || a.t.localeCompare(b.t)).slice(0, findKind ? 30 : 7); hitAt = -1;
  $('hits').hidden = document.activeElement !== $('q'); $('q').setAttribute('aria-expanded', !$('hits').hidden);
  $('hits').innerHTML = `<div class="kinds">${KINDS4.map(([k, t]) => `<button type="button" data-k="${k}" class="${findKind === k ? 'on' : ''}">${t}</button>`).join('')}</div>` + hits.map((x, i) => `<button type="button" role="option" data-i="${i}"><span>${esc(x.t)}</span><small>${x.tag ? '<span class="ok">approved</span> ' : ''}${KIND[x.k]}${x.n ? ` · ${num(x.n)}` : ''}</small></button>`).join('') + (q ? `<button type="button" role="option" data-i="-1"><span>Every advert with “${esc(q)}”</span><small></small></button>` : '');
}
function takeHit(i) {
  const x = hits[i]; closePops(); $('q').blur();
  if (!x) { change({ q: $('q').value.trim() }); return openRight(true); }
  if (x.k !== 'area') { $('q').value = ''; change({ q: '' }); return x.k === 'road' ? openProject(x.id) : x.k === 'dealer' ? openDealer(x.t) : openSoc(x.id); }
  $('q').value = x.t; spot = null; change({ q: x.t });
  const p = areaAt[x.t]; if (p?.lat && ready) map.flyTo({ center: [p.lng, p.lat], zoom: p.wide ? 11.5 : 13, duration: 900 });
  openRight(true);
}
function bindBar() {
  const all = Object.keys(SOURCES), CLEAR = { type: { mode: 'buy', kinds: [], bhk: [] }, price: { min: null, max: null, minGaj: null, maxGaj: null }, appr: { appr: [] }, src: { from: '', src: all, channelsOff: [] }, land: { plan: [] } };
  const clear = (k) => { if (k === 'land') store.set('land', (landOn = false)); change(CLEAR[k]); };
  document.querySelectorAll('.done [data-clear]').forEach((b) => (b.onclick = () => clear(b.dataset.clear)));
  document.querySelectorAll('[data-done]').forEach((b) => (b.onclick = () => { closePops(); openRight(true); }));
  $('three').onclick = () => set3d(!three);
  document.querySelectorAll('[data-pop]').forEach((b) => (b.onclick = (e) => {
    if (e.target.dataset.clear) { closePops(); return clear(e.target.dataset.clear); }
    const p = document.querySelector(`.pop[data-body="${b.dataset.pop}"]`), was = !p.hidden; closePops(); if (was) return;
    p.hidden = false; b.setAttribute('aria-expanded', 'true');
    const S = $('stage').getBoundingClientRect(), B = b.getBoundingClientRect(); p.style.top = `${B.bottom - S.top + 7}px`;
    if (!phone()) { p.style.left = `${Math.max(12, Math.min(B.left - S.left, S.width - 342))}px`; }
  }));
  document.querySelectorAll('#stage [data-open]').forEach((b) => (b.onclick = () => openLeft(b.classList.contains('qb') && left === b.dataset.open ? '' : b.dataset.open)));
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.pop,.qb,#find')) closePops(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); });
  $('appr').onchange = (e) => { const a = flip(c.appr, e.target.dataset.appr); if (a.some((k) => !APPROVAL[k].claim)) setLayers(['soc'], true); change({ appr: a }); };
  $('homes-on').onclick = () => setHomes(!homesOn); drawHomes();
  $('q').onfocus = drawHits;
  $('q').onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); return takeHit(hitAt); }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault(); hitAt = Math.max(-1, Math.min(hits.length - 1, hitAt + (e.key === 'ArrowDown' ? 1 : -1))); $('hits').querySelectorAll('button').forEach((b, i) => b.classList.toggle('at', i === hitAt));
  };
  $('hits').onpointerdown = (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); if (b.dataset.k != null) { findKind = b.dataset.k; return drawHits(); } takeHit(+b.dataset.i); };
  $('soc-q').oninput = () => setSf({ q: $('soc-q').value.trim() }); $('soc-chip').onclick = clearSf; $('detail').addEventListener('click', (e) => { const b = e.target.closest('[data-firm],[data-firmp]'); if (!b || b.onclick) return; const f = allFirms()[b.dataset.firm ?? b.dataset.firmp]; if (b.dataset.firmp) showIds(f.hs, f.name); else openDealer(f.name); }); $('deal-q').oninput = () => { dealAll = false; drawDealers(); };
}
// ---------- societies ----------
const RERA = 'https://uttarakhandrera.uk.gov.in/viewRegisteredProjects', MDDAL = 'https://mddaonline.in/index.php/approved-layouts/', MDDAM = 'https://mddaonline.in/index.php/approved-maps/', props = (n) => pl(n, 'property').replace('propertys', 'properties');
const officialText = (r) => [r.rera && `RERA ${r.rera}`, r.mdda && (r.mdda === 'plans' ? 'called an approved layout in MDDA’s lists of passed house plans' : `MDDA layout ${r.mdda}`), r.note].filter(Boolean).join(' · ');
const rateTag = (r) => (r?.score == null ? '' : `<span class="rate" style="--c:${gradeColor(r.score)}" title="Overall, out of 10. Open it to see each rating">${r.score.toFixed(1)}</span>`);
const socTags = (s) => [[s.rera && 'RERA', s.mdda && 'MDDA'].filter(Boolean).join(' and '), TYPE[s.type], ENTRY[s.entry][0], s.acres ? `${s.acres} acres` : s.a && s.how !== 'size' ? `about ${s.a} acres` : ''].filter(Boolean);
const shownSocs = () => socs.filter((s) => passes(s, sf)), socFiltered = () => !!sf.q || picked(sf).length > 0;
const societies = (n) => `${num(n)} ${n === 1 ? 'society' : 'societies'}`;
function setSf(p) { sf = { ...sf, ...p }; socAll = false; if (!on.includes('soc')) setLayers(['soc'], true); refreshSoc(); }
function clearSf() { $('soc-q').value = ''; setSf({ ...NO_FACETS }); }
function fitSocs() { const l = shownSocs().filter((s) => s.lat); if (!ready || !l.length) return; const b = new maplibregl.LngLatBounds(); l.forEach((s) => b.extend([s.lng, s.lat])); if (phone()) $('left-close').click(); map.fitBounds(b, { padding: 70, maxZoom: 15.5, duration: 800 }); }
function drawSocs() {
  if (!socs.length) { $('soc-list').textContent = 'Could not load.'; return; }
  $('soc-kind').innerHTML = Object.entries(FACETS).map(([g, [t, o]]) => `<div class="facet"><b>${t}</b><div class="chips">${Object.entries(o).map(([k, [n, f]]) => { const c2 = socs.filter((s) => passes(s, sf, g === 'with' ? null : g) && f(s)).length, y = sf[g].includes(k); return `<button data-f="${g}|${k}" class="${y ? 'on' : ''}" aria-pressed="${y}" ${!c2 && !y ? 'disabled' : ''}>${n} <small>${c2}</small></button>`; }).join('')}</div></div>`).join('');
  $('soc-kind').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; const [g, k] = b.dataset.f.split('|'); setSf({ [g]: flip(sf[g], k) }); };
  const l = shownSocs().sort((a, b) => (sf.q ? (b.name.toLowerCase().startsWith(sf.q.toLowerCase()) - a.name.toLowerCase().startsWith(sf.q.toLowerCase())) : 0) || b.ids.length - a.ids.length || (socScore(b)?.score ?? -1) - (socScore(a)?.score ?? -1)), n = socAll ? l.length : 40, ads = [...new Set(l.flatMap((s) => s.ids))], off = l.filter((s) => !s.lat).length;
  $('ap-made').textContent = appr ? day(appr.made) : '';
  $('soc-list').innerHTML = `<div class="pad sum"><p><b>${socFiltered() ? `${num(l.length)} of ${societies(socs.length)}` : societies(l.length)}</b>${off ? `, ${off} with no known place` : ''}. The coloured number is our score out of 10 for: ${BUYERS[buyer].name.toLowerCase()}.</p>${socFiltered() && l.length ? `<div class="btns"><button class="solid" id="soc-fit">Show on map</button>${ads.length ? `<button class="ghost" id="soc-ads">Only their ${props(ads.length)}</button>` : ''}<button class="link" id="soc-clear">Clear</button></div>` : ''}</div>` + l.slice(0, n).map((s) => { const t = socTags(s), ok = s.rera || s.mdda; return `<button class="srow" data-id="${esc(s.id)}"><b>${esc(s.name)}</b>${rateTag(socScore(s)) || '<span></span>'}<small>${ok ? `<span class="ok">${t[0]}</span>` : ''}${esc([...(ok ? t.slice(1) : t), s.area].filter(Boolean).map((x, i) => (i || ok ? ` · ${x}` : x)).join(''))}</small><small>${s.ids.length ? `${s.ids.length} for sale or rent` : ''}</small></button>`; }).join('') + (l.length > n ? `<p class="pad"><button class="ghost" id="soc-more">Show all ${l.length}</button></p>` : '') + (l.length ? '' : '<p class="fine foot">No society passes all of these. Take one tick away, or <button class="link" id="soc-none">clear all</button>. The lists are not complete: ask the seller for the approval number.</p>');
  if ($('soc-fit')) { $('soc-fit').onclick = fitSocs; $('soc-clear').onclick = clearSf; if ($('soc-ads')) $('soc-ads').onclick = () => { const t = [...picked(sf).map((x) => x[2]), sf.q && `“${sf.q}”`].filter(Boolean).join(', '); showIds(ads.map((i) => byId.get(i)).filter(Boolean), `Societies: ${t}`); }; }
  if ($('soc-more')) $('soc-more').onclick = () => { socAll = true; drawSocs(); };
  $('soc-list').onclick = (e) => { if (e.target.id === 'soc-none') return clearSf(); const b = e.target.closest('[data-id]'); if (b) openSoc(b.dataset.id); };
}
function refreshSoc() { if (left === 'soc') drawSocs(); socChip(); if (ready && map.getSource('L-soc')) map.getSource('L-soc').setData({ type: 'FeatureCollection', features: layerData.soc() }); socZoom(); }
// with every society shown, the small dots wait until you zoom in; a chosen kind shows from far away
/** Says on the map which societies are drawn. */
function socChip() { const y = socFiltered() && on.includes('soc'); $('soc-chip').hidden = !y; if (y) { $('soc-chip').textContent = `${societies(shownSocs().length)}: ${[...picked(sf).map((x) => x[2]), sf.q && `“${sf.q}”`].filter(Boolean).join(' + ')}`; $('active').hidden = false; } else if (!$('applied').childElementCount && purpose === 'any') $('active').hidden = true; }
function socZoom() { if (ready) for (const k of ['L-soc-dot', 'L-soc-n']) if (map.getLayer(k)) map.setLayerZoomRange(k, socFiltered() ? 0 : 12, 24);
  if (ready && map.getLayer('L-soc-far')) { const y = socFiltered(); map.setLayoutProperty('L-soc-far', 'visibility', y ? 'visible' : 'none'); map.setLayerZoomRange('L-soc-name', y && shownSocs().length <= 30 ? 10.5 : 13, 24); for (const k of ['L-soc-dot', 'L-soc-far', 'L-soc-n', 'L-soc-name']) map.moveLayer(k, y ? undefined : 'cluster'); }
  if (ready && D) paint(); }
function openSoc(id) {
  const s = socOf.get(id); if (!s) return;
  if (!passes(s, sf)) clearSf();
  if (!on.includes('soc')) setLayers(['soc'], true);
  if (phone()) left = '';
  if (!s.lat) { closeDetail(); area = null; $('detail').innerHTML = `<div class="row"><button class="link" id="back">← Back to the list</button></div><h2>${esc(s.name)}</h2>${socBox(s)}<p class="fine">${HOW.none}</p>`; openPanel(); return socActs(s); }
  if (ready) map.flyTo({ center: [s.lng, s.lat], zoom: s.how === 'village' ? 13.5 : (s.a || 5) > 25 ? 14.8 : 16, duration: 900 });
  showArea({ name: s.name, lat: s.lat, lng: s.lng, r: s.how === 'village' ? 1000 : 250, soc: s.id }, null);
}
const socBox = (s) => `<div class="tags">${s.rera || s.mdda ? `<span class="ok">${[s.rera && 'RERA', s.mdda && 'MDDA'].filter(Boolean).join(' and ')} list</span>` : ''}${s.area ? `<span>${esc(s.area)}</span>` : ''}</div>
  ${table([['Type', TYPE[s.type]], ['Closed or open', ENTRY[s.entry][1]], ['Size', s.acres ? `${s.acres} acres, as ${s.by_mdda ? 'MDDA' : 'the seller or list'} states` : s.a ? `about ${s.a} acres, measured on our outline` : ''], ['Builder', s.by && esc(s.by)], ['Status', s.status && esc(s.status)], ['Also called', s.also?.length && esc(s.also.join(', '))], ['House plans', s.plans && `MDDA passed plans for at least ${s.plans} plots here since 2013. ${link(MDDAM, 'Lists')}${s.mdda ? '' : '<br>A good sign, but no proof that the colony is approved.'}`], ...s.aps.map((r) => [r.rera && r.mdda ? 'RERA and MDDA' : r.rera ? 'RERA' : 'MDDA', `${esc(officialText(r))} ${r.rera ? link(RERA, 'Check') : link(r.mdda === 'plans' ? MDDAM : MDDAL, 'Check')}${r.flag ? `<br><span class="warn">Note on the list: ${esc(r.flag)}</span>` : ''}`])])}
  <p class="fine">${s.lat ? HOW[s.how] : ''}${s.aps.length ? ' An approval covers only the named phase and land-parcel numbers. Ask for them.' : ' Not found on the RERA or MDDA lists by name. Ask for its approval number.'}</p>
  <div class="btns">${s.ids.length ? `<button class="solid" id="s-homes">See ${props(s.ids.length)} in it</button>` : ''}${s.url ? link(s.url, 'Magicbricks page') : ''}${link(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.name} ${s.area || ''} ${s.dist || 'Dehradun'}`)}`, 'Find on Google Maps')}</div>`;
function socActs(s) { if ($('s-homes')) $('s-homes').onclick = () => showIds(s.ids.map((i) => byId.get(i)).filter(Boolean), s.name); }

// ---------- the score ----------
let squareAt = null;
/** The 500 m square a point stands in. */
function squareOf(lat, lng) { if (!squareAt) { squareAt = new Map(); for (const q of sq) { const k = `${Math.round(q.lat * 100)},${Math.round(q.lng * 100)}`; (squareAt.get(k) || squareAt.set(k, []).get(k)).push(q); } } let b = null, d = 0.6; const y = Math.round(lat * 100), x = Math.round(lng * 100); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of squareAt.get(`${y + i},${x + j}`) || []) { const e = kmApart(lat, lng, q.lat, q.lng); if (e < d) { d = e; b = q; } } return b; }
const upcomingNear = (lat, lng, km = 2) => (news?.projects || []).filter((p) => p.id !== 'freeze' && ['building', 'waiting', 'disputed', 'planned'].includes(p.status)).map((p) => ({ id: p.id, name: p.name, status: p.status, km: Math.min(kmTo(linesOf(p.id), p.at, lat, lng), p.at ? kmApart(lat, lng, ...p.at) : 1e9) })).filter((p) => p.km <= km).sort((a, b) => a.km - b.km);
/** Projects within 3 km, remembered per 100 m so 6,000 homes stay quick. */
const growth = new Map(), growthAt = (lat, lng) => { if (!news) return null; const k = `${lat.toFixed(3)},${lng.toFixed(3)}`; if (!growth.has(k)) growth.set(k, upcomingNear(lat, lng, 3)); return growth.get(k); };
function spotHealth(lat, lng, more = {}) {
  const q = squareOf(lat, lng), use = q && q.known > 20 ? Object.fromEntries(['home', 'shop', 'work', 'farm'].map((k) => [k, q[k]])) : null;
  return rate({ kind: 'plot', deal: 'buy', spot: true, use, ...(q ? { low: q.low, green: q.green, steep: q.steep, hills: q.hills, river: q.river, near: q } : {}), life: life && lifeAt(life, lat, lng), km: kmApart(lat, lng, 30.3165, 78.0322), cases: casesNear(news?.cases || [], lat, lng, 1.2).length, upcoming: growthAt(lat, lng), reach: reachOf(reach, lat, lng), ...more }, buyer);
}
const socScore = (s) => (s.hc !== undefined ? s.hc : (s.hc = s.lat && s.how !== 'none' ? spotHealth(s.lat, s.lng, { official: !!(s.rera || s.mdda) }) : null));
/** What the ratings of an advert rest on. With only a long road or a whole town given, nothing about the place itself is judged. */
function homeInput(h) {
  const g = (!h.wide && h.around) || {}, t = ratesOf(h), somewhere = h.lat && !h.wide;
  return { ...g, kind: h.kind, deal: h.deal, life: somewhere ? h.life : null, km: h.km, cases: h.cases, official: !!h.ap?.length, flag: h.ap?.find((r) => r.flag)?.flag, claim: !!h.appr?.length && !h.ap?.length, gap: t.gap, gapFrom: t.from, rent: h.rent || null, upcoming: somewhere ? growthAt(h.lat, h.lng) : null, reach: somewhere ? reachOf(reach, h.lat, h.lng) : null, said: h.says?.includes('hills'), south: !!h.dist };
}
const ratesOf = (h) => (h.rt ||= usualRates ? usualRates(h) : { rows: [], gap: null, from: 0 });
const flagsOf = (h) => (h.fl ||= redFlags(h.wide ? { ...h, around: null } : h, { projects: h.lat && !h.wide ? growthAt(h.lat, h.lng) || [] : [], gap: ratesOf(h).gap, today: D.made }));
function rateHome(h) { delete h.rt; delete h.fl; h.hc = rate(homeInput(h), buyer); }
/** Change who the score is for: every score on the page follows. */
function setBuyer(k) {
  buyer = k; store.set('buyer', k); $('buyer').value = k; $('buyer-why').textContent = BUYERS[k].why;
  for (const h of items) rateHome(h); for (const x of socs) delete x.hc;
  if (boxed) for (const el of document.querySelectorAll('.hc-wrap')) el.innerHTML = hcInner(boxed);
  refreshSoc(); best = shortlist(list, prefs); drawList();
}
let boxed = null;
const meter = (p) => `<div class="meter ${p.score == null ? 'none' : ''}" style="--c:${p.score == null ? '#8a8a8a' : gradeColor(p.score)};--w:${(p.score || 0) * 10}%"><span>${p.name}</span><i></i><b>${p.score == null ? '?' : p.score.toFixed(1)}</b><small>${esc(p.facts.join(' · '))}</small></div>`;
function ratingBox(x, what) { boxed = { x, what }; return `<div class="hc-wrap">${hcInner(boxed)}</div>`; }
function hcInner({ x, what }) {
  const r = rate(x, buyer), c1 = r.score == null ? '#8a8a8a' : gradeColor(r.score);
  return `<div class="hc" style="--c:${c1}"><div class="big-rate">${r.score == null ? '?' : r.score.toFixed(1)}</div><div><b>${r.grade}</b> <small>${r.known} of ${r.of} ratings known</small><label class="for">Overall for <select data-buyer aria-label="Who the overall rating is for">${Object.entries(BUYERS).map(([k, v]) => { const t = rate(x, k); return `<option value="${k}" ${k === buyer ? 'selected' : ''}>${v.name}${t.score == null ? '' : `: ${t.score.toFixed(1)}`}</option>`; }).join('')}</select></label></div></div>
    ${r.parts.map(meter).join('')}<p class="fine">${r.pulled ? `${r.pulled} is weak, and that pulls the overall down. ` : ''}${what} ${BUYERS[buyer].why} Our own estimate from the official lists, land plans, OpenStreetMap, heights and news. It is not a valuation.</p>`;
}

// ---------- dealers ----------
const callBtns = (p) => (p ? `<a href="tel:+91${esc(p)}">Call ${esc(p.slice(0, 5))} ${esc(p.slice(5))}</a><a href="https://wa.me/91${esc(p)}" target="_blank" rel="noopener">WhatsApp</a>` : '');
const FROM_WHERE = { mb: 'Magicbricks is a property website. Owners and agents post there, and it shows the number after you sign in.', sy: 'Square Yards is a broker’s own website. You reach their agent, not the owner.', rei: 'RealEstateIndia is a property website. Send an enquiry there to get the number.', yt: 'A dealer’s video on YouTube.', fb: 'A Facebook post you added.', ig: 'An Instagram post you added.', my: 'You added this one yourself.' };
const needBook = () => (book ? '' : '<p class="fine">Phone numbers are not on the public page. Load your contacts file once and they stay in this browser.</p><button class="ghost" data-book>Load my contacts file</button>');
function contactBox(h) {
  const w = whoOf(h), v = h.src === 'yt' && book?.video[h.id], main = book?.phones[h.dealer] || [], also = [[h.src, h.url], ...Object.entries(h.also || {})].filter(([, u]) => u);
  return `<h3>Who to call</h3><div class="dl big"><div>${w.firm ? `<button class="nm" data-firm="${w.firm.i}">${esc(w.name)} <small>${w.role}</small></button>` : `<span class="who1">${w.name ? `${esc(w.name)} <small>${w.role}</small>` : w.role}</span>`}${phoneBtns(w.phone, w.name || w.role)}</div></div>
    ${also.length ? `<p class="fine">${also.length > 1 ? 'Listed at' : 'Listed on'} ${also.map(([k, u]) => link(u, k === 'yt' ? 'YouTube' : SOURCES[k].name.replace(' (added by you)', ''))).join(', ')}. ${also.length > 1 ? 'The sellers there may differ: compare their price.' : ''} ${w.phone ? '' : FROM_WHERE[h.src]}</p>` : ''}${v && w.phone === v && !main.includes(v) ? '<p class="fine">This number was seen in this video only, so it may be the owner’s.</p>' : ''}${h.src === 'yt' && !w.phone ? (book ? '<p class="fine">No number in the video text. Watch the video or write a comment there.</p>' : needBook()) : ''}`;
}
/** Who sells around a point: dealers with adverts there, then agents registered there. */
const firmsNear = (lat, lng, km) => allFirms().map((f) => ({ f, hs: f.hs.filter((h) => h.lat && !h.wide && kmApart(h.lat, h.lng, lat, lng) <= km) })).filter((x) => x.hs.length).sort((a, b) => !!b.f.phones.length - !!a.f.phones.length || b.hs.length - a.hs.length).slice(0, 8);
function dealersBox(lat, lng, km = 2.5) {
  const l = firmsNear(lat, lng, km);
  return `<h3>Dealers and builders within ${km} km</h3>${l.length ? `<div class="near-firms">${l.map(({ f, hs }) => firmRow(f, hs.length)).join('')}</div>${needBook()}` : '<p class="fine">Nobody in our list has a property this close.</p>'}`;
}
function dealerActs(el, lat, lng, km = 2.5) {
  el.querySelectorAll('[data-firmp]').forEach((b) => (b.onclick = () => { const x = firmsNear(lat, lng, km).find((y) => y.f.i === +b.dataset.firmp); showIds(x.hs, `${x.f.name} around here`); }));
  el.querySelectorAll('.near-firms [data-firm]').forEach((b) => (b.onclick = () => openDealer(allFirms()[b.dataset.firm].name)));
}
const WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.6-1.2A9 9 0 1 0 12 3z"/><path d="M9 8.2c-.7.6-.8 1.7.2 3.2s2.6 2.8 4 3.3c1 .3 1.9-.1 2.2-1l-1.9-1.2-1 .8c-1-.5-1.8-1.300-2.2-2.2l.8-.9z"/></svg>';
const TEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h3l1.5 4.5L8.500 9a12 12 0 0 0 6.5 6.5l1.5-2L21 15v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z"/></svg>';
const ICON = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, PLAY = ICON('<path d="M4 6h16v12H4z"/><path d="M10 9.5v5l4-2.5z"/>'), GLOBE = ICON('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>');
const KINDNAME = { dealer: 'Dealer', agent: 'Agent', builder: 'Builder' };
const ext = (u, svg, t) => (/^https?:/.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${svg}${t}</a>` : '');
// Two tight lines, the same everywhere: name and properties, then number, WhatsApp and channel or website. The name opens the rest.
const firmRow = (f, n, note = '', open = false) => { const p = f.phones[0]; return `<div class="dl"><div><button class="nm" data-firm="${f.i}" aria-expanded="${open}" title="${esc(f.name)}">${esc(f.name)}</button>${n ? `<button class="pr" data-firmp="${f.i}">${n} ${n === 1 ? 'property' : 'properties'}</button>` : `<small>${KINDNAME[f.kinds[0]] || ''}${f.proj.length ? ` · ${f.proj.length} project${f.proj.length > 1 ? 's' : ''}` : ''}</small>`}</div><div>${p ? `<a class="tel" href="tel:+91${esc(p)}" aria-label="Call ${esc(f.name)}">${TEL}${esc(p.slice(0, 5))} ${esc(p.slice(5))}</a><a class="wa" href="https://wa.me/91${esc(p)}" target="_blank" rel="noopener" aria-label="WhatsApp ${esc(f.name)}">${WA}<span>WhatsApp</span></a>` : ''}${f.ch ? ext(f.ch, PLAY, 'Channel') : f.web ? ext(f.web, GLOBE, 'Website') : f.page ? ext(f.page, GLOBE, 'Contact') : !p ? (f.hs[0]?.url ? ext(f.hs[0].url, GLOBE, 'Via a listing') : '<small>No contact published</small>') : ''}${note ? `<small class="km">${note}</small>` : ''}</div>${open ? firmMore(f) : ''}</div>`; };
function firmMore(f) {
  const rows = [['Type', f.kinds.map((k) => KINDNAME[k]).filter(Boolean).join(', ')], ['Works in', f.areas.slice(0, 6).map(([a, k]) => `${a} (${k})`).join(', ') || f.place], ['Projects', f.proj.join(', ')], ['Also', f.also.join(', ')], ['Office', f.addr], ['RERA', f.reg && `${f.reg}${f.year && f.year < new Date().getFullYear() - 4 ? '. A registration lasts five years: ask if it was renewed' : ''}`], ['Number from', f.phones[0] && f.via?.[0]], ['Other number', f.phones[1]], ['Latest', f.date && day(f.date)]].filter(([, v]) => v);
  return `<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><div>${f.ch && f.web ? ext(f.web, GLOBE, 'Website') : ''}${(f.ch || f.web) && f.page ? ext(f.page, GLOBE, 'RealEstateIndia page') : ''}${f.addr ? ext(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${f.name} ${f.addr}`)}`, '', 'Find office') : ''}</div>`;
}
let dealSort = 'n', dealArea = '', dealMe = null, dealOpen = null, firms = [], firmKey = null;   // where you are is kept in memory only
function allFirms() { const k = [book, dealers, items, items.length].map((x) => x); if (!firmKey || k.some((x, i) => x !== firmKey[i])) { firmKey = k; firms = firmRows(book, dealers.filter((d) => !book?.news.includes(d.name)), items); } return firms; }
/** The agent or builder who listed a property on a website, when the site names them. */
let firmBy = new Map(), firmFor = null;
const sellerOf = (h) => {
  const l = allFirms(); if (l !== firmFor) { firmFor = l; firmBy = new Map(); for (const f of l) for (const id of f.ids) { const o = firmBy.get(id); if (!o || (o.kinds.includes('builder') && !f.kinds.includes('builder'))) firmBy.set(id, f); } }
  return h.src === 'yt' ? null : firmBy.get(h.id);
};
const ROLE = { owner: 'Owner', builder: 'Builder', agent: 'Agent', dealer: 'Dealer' };
/** Who to call about an advert: the name, what they are, and a 10 digit number if anybody published one. */
function whoOf(h) {
  const f = sellerOf(h), own = h.phone && wa(h.phone).slice(2), n = own || (f ? f.phones[0] : book?.video[h.id] || book?.phones[h.dealer]?.[0]) || '';
  return { name: h.dealer || f?.name || '', role: ROLE[h.by] || (f && KINDNAME[f.kinds[0]]) || 'Seller', phone: n, firm: f };
}
const phoneBtns = (p, name) => (p ? `<a class="tel" href="tel:+91${esc(p)}" aria-label="Call ${esc(name)}">${TEL}${esc(p.slice(0, 5))} ${esc(p.slice(5))}</a><a class="wa" href="https://wa.me/91${esc(p)}" target="_blank" rel="noopener" aria-label="WhatsApp ${esc(name)}">${WA}<span>WhatsApp</span></a>` : '');
function wireFirms(el, redraw) {
  el.querySelectorAll('[data-firmp]').forEach((b) => (b.onclick = () => { const f = allFirms()[b.dataset.firmp]; showIds(f.hs, f.name); }));
  el.querySelectorAll('[data-firm]').forEach((b) => (b.onclick = () => { dealOpen = dealOpen === +b.dataset.firm ? null : +b.dataset.firm; redraw(); }));
}
const dealAt = () => (dealSort === 'me' ? dealMe : dealSort === 'area' && areaAt[dealArea] ? [areaAt[dealArea].lat, areaAt[dealArea].lng] : null);
function pickDealSort(v) {
  dealAll = false;
  if (v !== 'me') { dealSort = v; return drawDealers(); }
  const no = (t) => { toast(t); drawDealers(); };
  if (!navigator.geolocation) return no('This browser cannot give a location. Choose “Near an area”.');
  toast('Finding your location…');
  navigator.geolocation.getCurrentPosition(({ coords: p }) => { dealMe = [p.latitude, p.longitude]; dealSort = 'me'; $('toast').hidden = true; drawDealers(); },
    (e) => no(e.code === 1 ? 'Location is blocked. Allow it for this site, or choose “Near an area”.' : 'Could not find you. Choose “Near an area”.'), { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
}
function drawDealers() {
  const q = $('deal-q').value.trim().toLowerCase(), F = allFirms(), has = F.filter((f) => f.n || f.proj.length), base = dealKind === 'sell' ? has : F;
  buttons($('deal-kind'), [['sell', `With properties <small>${num(has.length)}</small>`], ['all', `All <small>${num(F.length)}</small>`]], (v) => dealKind === v, (v) => { dealKind = v; dealAll = false; drawDealers(); });
  $('deal-load').innerHTML = needBook();
  $('deal-sort').innerHTML = [['n', 'Most properties'], ['me', 'Near me'], ['area', 'Near an area'], ['new', 'Latest property'], ['az', 'Name, A to Z']].map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  $('deal-sort').value = dealSort; $('deal-sort').onchange = (e) => pickDealSort(e.target.value);
  $('deal-area').hidden = dealSort !== 'area';
  if (dealSort === 'area') {
    const names = Object.entries(areaAt).filter(([, a]) => a.lat && !a.wide).map(([k]) => k).sort((a, b) => a.localeCompare(b));
    $('deal-area').innerHTML = '<option value="">Choose an area</option>' + names.map((a) => `<option>${esc(a)}</option>`).join('');
    $('deal-area').value = dealArea; $('deal-area').onchange = (e) => { dealArea = e.target.value; dealAll = false; drawDealers(); };
  }
  const at = dealAt(), rows = base.filter((f) => q.split(/\s+/).every((w) => f.text.includes(w))).map((f) => ({ ...f, here: q ? f.areas.filter(([a]) => a.toLowerCase().includes(q)).reduce((s, [, k]) => s + k, 0) : 0 }));
  const l = sortDealers(rows, dealSort, at), n = dealAll ? l.length : 60, away = (d) => (!at || d.km == null ? '' : d.km < 1 ? '&lt;1 km' : `${Math.round(d.km)} km`);
  $('deal-sort').title = at ? 'Distance is to the closest property, or to the office when there is none' : '';
  $('deal-list').className = at ? 'pad-list near-km' : 'pad-list';
  $('deal-list').innerHTML = l.slice(0, n).map((f) => firmRow(f, f.n, away(f), dealOpen === f.i)).join('') + (l.length > n ? `<p class="pad"><button class="ghost" id="deal-more">Show all ${num(l.length)}</button></p>` : '') + (l.length ? '' : '<p class="fine foot">Nobody matches.</p>');
  if ($('deal-more')) $('deal-more').onclick = () => { dealAll = true; drawDealers(); };
  wireFirms($('deal-list'), drawDealers);
}
function openDealer(name) { const f = allFirms().find((x) => x.name === name); dealKind = f?.n || f?.proj.length ? 'sell' : 'all'; dealOpen = f?.i ?? null; $('deal-q').value = name; openLeft('dealers'); if (!phone() && f?.n) showIds(f.hs, name); }
function setBook(b) { book = b; if (ready && on.includes('agents')) { dropLayer(map, ALL.find((l) => l.id === 'agents')); putLayer(ALL.find((l) => l.id === 'agents')); } if (left === 'dealers') drawDealers(); if (openId) show(openId, false); else if (area && !$('detail').hidden) showArea(area, null); }

// ---------- 3D ----------
function set3d(yes) { three = yes; $('three').classList.toggle('on', yes); $('three').setAttribute('aria-pressed', yes); if (!ready) return; put3d(); map.easeTo({ pitch: yes ? 62 : 0, bearing: yes ? map.getBearing() || -18 : 0, duration: 900 }); if (yes && map.getZoom() < 13.5) toast('Hills now stand up. Zoom in to see buildings.'); }
/** Raised hills hide the streets close up, so they stand only while you look from far. */
function hills() { if (!three || !ready) return; const want = map.getZoom() < 12.8; if (want !== !!map.getTerrain()) map.setTerrain(want ? { source: 'dem3d', exaggeration: 1.5 } : null); }
function put3d() {
  if (!three) { if (map.getLayer('bld3d')) map.removeLayer('bld3d'); map.setTerrain(null); return; }
  if (!map.getSource('dem3d')) map.addSource('dem3d', { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 13, attribution: 'Terrain Tiles: Mapzen, AWS' });
  hills();
  if (!map.getSource('osm3d')) map.addSource('osm3d', { type: 'vector', url: 'https://tiles.openfreemap.org/planet' });
  if (!map.getLayer('bld3d')) map.addLayer({ id: 'bld3d', type: 'fill-extrusion', source: 'osm3d', 'source-layer': 'building', minzoom: 13, paint: { 'fill-extrusion-color': '#cfc8bb', 'fill-extrusion-height': ['max', 5, ['coalesce', ['get', 'render_height'], 6]], 'fill-extrusion-opacity': 0.85 } }, 'cluster');
}
/** Lists exactly these adverts, whatever the filters say, so the count on the button is what opens. */
function showIds(hs, name) { spot = { ids: new Set(hs.map((h) => h.id)), title: name, all: hs }; tab = 'all'; closeDetail(); apply(); openRight(true); }

function setLand(yes) { store.set('land', (landOn = yes)); $('land-on').checked = yes; if (ready) paint(); }
function drawSide(used = inUse(c).length) { document.querySelector('#rail [data-open=filters] span').textContent = used ? `Filters (${used})` : 'Filters'; }
function bindFilters() {
  $('loc').onchange = (e) => change({ loc: flip(c.loc, e.target.dataset.loc) });
  $('src').onchange = ({ target: { dataset: d, checked } }) => {
    if (d.group) { const ks = Object.keys(SOURCES).filter((k) => SOURCES[k].group === d.group); change({ src: checked ? [...new Set([...c.src, ...ks])] : c.src.filter((k) => !ks.includes(k)) }); }
    if (d.src) change({ src: flip(c.src, d.src) });
    if (d.channel != null) change({ channelsOff: flip(c.channelsOff, d.channel) });
  };
  $('src').onclick = (e) => { const d = e.target.dataset; if (d.only) { e.preventDefault(); change({ src: ['yt'], channelsOff: D.channels.map(([x]) => x).filter((x) => x !== d.only) }); } if (d.ch) change({ channelsOff: d.ch === 'all' ? [] : D.channels.map(([x]) => x) }); };
  $('avoid').onchange = ({ target: { dataset: d, checked } }) => change(d.avoid ? { avoid: flip(c.avoid, d.avoid) } : { [d.flag]: checked });
  $('said').onchange = (e) => change({ said: e.target.checked });
  for (const k of ['min', 'max', 'minGaj', 'maxGaj']) $(k).oninput = (e) => change({ [k]: Math.round(+e.target.value * (k.length > 3 ? 1 : per())) || null });
  $('prefs').onchange = (e) => setPrefs({ weight: { ...prefs.weight, [e.target.dataset.w]: +e.target.value } });
  for (const k of ['km', 'newRoad', 'nearKm']) $(k).onchange = (e) => change({ [k]: +e.target.value });
  $('town').innerHTML = '<option value="">All towns</option>' + Object.entries(TOWNS).map(([k, t]) => `<option value="${k}">${t.name}</option>`).join('');
  $('town').onchange = (e) => { const t = TOWNS[e.target.value]; change({ town: e.target.value }); if (ready) map.flyTo({ center: t?.at || [78.05, 30.2], zoom: t?.zoom || 9.6, duration: 900 }); };
  $('student').onchange = (e) => change({ student: e.target.checked });
  bindBar();
  document.addEventListener('click', (e) => { if (e.target.closest('[data-book]')) $('load-file').click(); });
  $('plan').onclick = (e) => { const b = e.target.closest('[data-plan]'); if (!b) return; if (USES[b.dataset.plan]) store.set('land', (landOn = true)); change({ plan: flip(c.plan, b.dataset.plan) }); };
  $('land-on').onchange = (e) => setLand(e.target.checked);
  document.querySelectorAll('#rail [data-open]').forEach((b) => (b.onclick = () => openLeft(left === b.dataset.open ? '' : b.dataset.open)));
  $('left-close').onclick = () => openLeft('');
  $('fold-left').onclick = () => openLeft(left ? '' : lastLeft);
  $('fold-right').onclick = () => openRight(!right);
  $('open-list').onclick = () => openRight(true);
  addEventListener('resize', layout);
  $('purpose').replaceChildren(...Object.entries(PURPOSES).map(([k, x]) => new Option(x.name, k)));
  $('purpose').onchange = (e) => setPurpose(e.target.value);
  $('acres').value = acres; $('acres').onchange = (e) => { store.set('acres', (acres = +e.target.value)); apply(); };
  $('size').onchange = (e) => setPrefs({ size: +e.target.value });
  $('prefs-reset').onclick = () => setPrefs(PREFS);
  let wait;
  $('q').oninput = (e) => { clearTimeout(wait); wait = setTimeout(() => change({ q: e.target.value.trim() }), 150); drawHits(); };
  $('by').onchange = (e) => change({ by: e.target.value });
  $('days').onchange = (e) => change({ days: +e.target.value });
  $('reset').onclick = () => { $('q').value = ''; $('soc-q').value = ''; sf = { ...NO_FACETS }; purpose = 'any'; store.set('purpose', purpose); spot = null; closeDetail(); change({ ...DEFAULTS }); wholeCity(); };
  $('buyer').replaceChildren(...Object.entries(BUYERS).map(([k, v]) => new Option(v.name, k))); $('buyer').value = buyer; $('buyer-why').textContent = BUYERS[buyer].why; $('buyer').onchange = (e) => { store.set('sort2', (sort = e.target.value === 'all' ? 'best' : 'rated')); $('sort').value = sort; setBuyer(e.target.value); };
  $('detail').addEventListener('change', (e) => { if (e.target.matches('[data-buyer]')) setBuyer(e.target.value); });
  $('sort').replaceChildren(new Option('Best match first', 'best'), ...Object.entries(SORTS).map(([k, [n]]) => new Option(n, k)));
  $('sort').value = sort; $('group').value = group;
  $('sort').onchange = (e) => { store.set('sort2', (sort = e.target.value)); drawList(); };
  $('group').onchange = (e) => { store.set('group2', (group = e.target.value)); openGroups.clear(); drawList(); };
  $('inview').onchange = drawList;
  $('rate-q').oninput = (e) => circle(e.target.value.trim());
  $('pin').querySelector('form').onsubmit = (e) => {
    if (e.submitter?.value === 'cancel') return;
    e.preventDefault(); const id = $('pin').dataset.id, h = byId.get(id), text = new FormData(e.target).get('at');
    if (e.submitter?.value === 'clear') { delete pins[id]; store.set('pins', pins); return location.reload(); }
    const { home, error } = ownFind({ kind: 'plot', at: text }, areaAt);
    if (error || !home?.lat) return void ($('pin-error').textContent = error || 'We could not read a point there. Paste two numbers such as 30.2385, 78.2089.');
    pins[id] = [home.lat, home.lng]; store.set('pins', pins); setPin(h); ground(h); prepare(h, D, news?.cases, life); e.target.reset(); $('pin').close(); apply(); show(id);
  };
  document.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => openOwn()));
  $('own-me').onclick = myPlace;
  $('own-centre').onclick = () => { if (!map) return; const { lat, lng } = map.getCenter(); setOwn(lat, lng, null, map.getZoom() < 14 ? 'Middle of the map. Zoom in on the plot first for a better point.' : 'Middle of the map.'); };
  $('own').querySelector('form').onsubmit = (e) => {
    if (e.submitter?.value === 'cancel') return;
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)), old = $('own').dataset.edit, { home, error } = ownFind({ ...f, acc: +$('own').dataset.acc || null }, areaAt);
    if (error || (!home.lat && !home.url && !f.area)) return void ($('own-error').textContent = error || 'Add a location, an area or a link, so that you can find it again.');
    if (old) { home.id = old; home.date = byId.get(old).date; items = items.filter((x) => x.id !== old); }
    mine = [...mine.filter((x) => x.id !== home.id), home]; store.set('mine', mine); e.target.reset(); $('own').close();
    addItems([{ ...home }]); if (!c.kinds.includes(home.kind) && c.kinds.length) c.kinds = [...c.kinds, home.kind];
    if (!c.src.includes(home.src)) c.src = [...c.src, home.src];
    apply(); show(home.id); toast('Saved in this browser.');
  };
  $('load-file').onchange = async (e) => {
    try {
      const d = JSON.parse(await e.target.files[0].text()), b = cleanContacts(d); if (b) { store.set('contacts', b); setBook(b); return toast('Contacts loaded. They stay in this browser only.'); } if (d.kind !== 'dpf' || !Array.isArray(d.mine)) throw 0;
      const has = new Set(mine.map((x) => x.id)), add = d.mine.map(cleanFind).filter((x) => x && !has.has(x.id)), spots = (d.areas || []).map((x) => ({ ...x, lat: +x.lat, lng: +x.lng, r: +x.r || 1, name: String(x.name || 'Saved area').slice(0, 80) })).filter((x) => x.lat && x.lng && !places.some((y) => y.lat === x.lat && y.lng === x.lng));
      mine = [...mine, ...add]; store.set('mine', mine); addItems(add.map((x) => ({ ...x }))); places.push(...spots); store.set('areas', places);
      for (const id of d.saved || []) if (byId.has(id)) saved.add(id); store.set('saved', [...saved]); apply(); toast(`Added ${pl(add.length, 'find')} and ${pl(spots.length, 'area')}.`);
    } catch { toast('That file is not one saved from this page.'); }
    e.target.value = '';
  };
}
// ---------- your own finds ----------
const nearestArea = (lat, lng) => { const all = [...Object.entries(areaAt).filter(([, a]) => !a.wide).map(([k, a]) => [k, a.lat, a.lng])], n = all.reduce((b, x) => (!b || kmApart(lat, lng, x[1], x[2]) < kmApart(lat, lng, b[1], b[2]) ? x : b), null); return n && kmApart(lat, lng, n[1], n[2]) < 3 ? n[0] : ''; };
function setOwn(lat, lng, acc, text) {
  const f = $('own').querySelector('form'), a = nearestArea(lat, lng);
  f.at.value = `${lat.toFixed(6)}, ${lng.toFixed(6)}`; $('own').dataset.acc = acc || '';
  if (a && (!f.area.value || f.area.dataset.auto === f.area.value)) f.area.value = f.area.dataset.auto = a;
  $('own-place').textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}${a ? `, near ${a}` : ''}`; $('own-acc').textContent = text;
}
function myPlace() {
  if (!navigator.geolocation) return void ($('own-acc').textContent = 'This browser cannot give a location.');
  $('own-place').textContent = 'Finding your location…'; $('own-acc').textContent = '';
  navigator.geolocation.getCurrentPosition(({ coords: p }) => setOwn(p.latitude, p.longitude, Math.round(p.accuracy), p.accuracy > 100 ? `Only known to within ${far(p.accuracy)}. Go outdoors and press “Use my location” again.` : `Right to within about ${Math.max(5, Math.round(p.accuracy))} m.`),
    (e) => { $('own-place').textContent = 'No location yet'; $('own-acc').textContent = e.code === 1 ? 'Location is blocked. Allow it for this site in the browser, or use the middle of the map.' : 'Could not find you. Try again outdoors, or use the middle of the map.'; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
}
function openOwn(h) {
  const d = $('own'), f = d.querySelector('form'); f.reset(); f.area.dataset.auto = ''; $('own-error').textContent = ''; d.dataset.edit = h?.id || ''; d.dataset.acc = h?.acc || '';
  $('own-title').textContent = h ? 'Change your entry' : 'Add a property'; $('own-place').textContent = 'No location yet'; $('own-acc').textContent = '';
  if (h) { f.kind.value = h.kind; f.area.value = h.area || ''; f.size.value = h.plot ? Math.round((h.plot / 9) * 100) / 100 : ''; f.rate.value = h.calc || !h.price ? h.rate || '' : ''; f.lakh.value = h.price && !h.calc ? h.price / 1e5 : ''; f.who.value = ['owner', 'builder'].includes(h.by) ? h.by : 'agent'; f.name.value = h.dealer || ''; f.phone.value = h.phone || ''; f.note.value = h.note || ''; f.url.value = h.url || ''; if (h.loc === 'pin') setOwn(h.lat, h.lng, h.acc, 'The point you saved.'); }
  d.showModal();
  if (!h && matchMedia('(pointer:coarse)').matches) myPlace();
}
function saveFile() {
  const text = JSON.stringify({ kind: 'dpf', made: new Date().toISOString().slice(0, 10), mine, areas: places, saved: [...saved] }), name = 'my-dehradun-finds.json', file = new File([text], name, { type: 'application/json' });
  if (phone() && navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file] }).catch(() => {});
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function setPrefs(p) { prefs = { ...prefs, ...p }; store.set('prefs', prefs); drawPrefs(); apply(); }
/** A purpose starts the filters afresh, but keeps what is only yours: price, search and hidden sites. */
function setPurpose(k) {
  const b = { live: 'family', roads: 'invest', rent: 'rent', retreat: 'weekend' }[k]; if (b) setBuyer(b);
  purpose = k; store.set('purpose', k); const p = PURPOSES[k], { min, max, q, src, channelsOff } = c;
  c = { ...DEFAULTS, ...(c.mode === 'buy' ? { min, max } : {}), q, src, channelsOff, ...(p.filters || {}) };
  prefs = { ...prefs, weight: p.weight || PREFS.weight }; store.set('prefs', prefs); store.set('sort2', (sort = 'best')); $('sort').value = sort;
  if (c.plan.length) store.set('land', (landOn = true));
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
const pane = (p) => (p === 'results' ? openRight(true) : phone() && (openLeft(''), openRight(false)));

// ---------- right: matching properties ----------
const priceText = (h) => (h.price ? `${h.calc ? '~' : ''}${formatINR(h.price)}${h.deal === 'rent' ? ' a month' : ''}` : h.rate ? `${inr(h.rate)} a gaj` : 'Price not given');
const apTag = (h) => { const o = (h.appr || []).filter((k) => !APPROVAL[k].claim), s2 = (h.appr || []).filter((k) => APPROVAL[k].claim && !o.includes(k === 'saysR' ? 'rera' : 'mdda')); return `${o.length ? `<span class="ok" title="Names a colony on the official list">${o.map((k) => k.toUpperCase()).join(' and ')} list</span>` : ''}${s2.length ? `<span class="claim" title="The seller’s claim, not checked">Seller says ${s2.map((k) => (k === 'saysR' ? 'RERA' : 'MDDA')).join(' and ')}</span>` : ''}`; };
const evTags = (h) => h.ev.filter((e) => e.said || c.setting.includes(e.k)).map((e) => `<span class="ev ${e.said ? '' : 'guess'}" title="${esc(e.said ? 'The seller says so' : `The land suggests it: ${e.why}`)}">${e.name}${e.said ? '' : '?'}</span>`).join('');
const whyList = (r) => `<ul class="why">${r.good.map((t) => `<li class="y">${esc(t)}</li>`).join('')}${r.bad.map((t) => `<li class="n">${esc(t)}</li>`).join('')}${r.unknown.length ? `<li class="u">Not checked: ${esc(r.unknown.join(', ').toLowerCase())}</li>` : ''}</ul>`;
const whyLine = (r) => `<p class="brief">${r.good.length ? `<span class="y">${esc(r.good.join(' · '))}</span>` : ''}${r.bad.length ? `<span class="n">${esc(r.bad.join(' · '))}</span>` : ''}</p>`;
const typeText = (h) => `${h.bhk ? `${h.bhk}${h.bhk === 5 ? '+' : ''} BHK ` : ''}${{ house: h.bhk ? 'house' : 'House', plot: 'Plot', flat: h.bhk ? 'flat' : 'Flat', floor: h.bhk ? 'floor' : 'Builder floor', farm: 'Farm land', commercial: 'Commercial' }[h.kind]}`;
const rateText = (h) => { const u = unitRate(h); return u ? `${inr(u.v)}/${u.unit}` : ''; };
const shortDay = (d) => new Date(`${d}T12:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(d.slice(0, 4) === D.made.slice(0, 4) ? {} : { year: '2-digit' }) });
const flagChip = (f) => `<span class="fl ${f.lvl > 1 ? 'red' : ''}" title="${esc(f.why)}">${esc(f.t)}</span>`;
const PLACE = { building: 'The society is on the map', pin: 'The seller’s own map pin', named: 'Only its name is known, not its point', area: 'Only the area is known', none: 'No place we know' };
function card(h, r, i) {
  r = r?.good ? r : null;
  const el = document.createElement('div'), w = whoOf(h), fl = flagsOf(h), a = h.area?.split(', ')[0], name = w.name || w.role;
  el.className = 'card prop';
  el.innerHTML = `<button class="open"><span class="l1">${r ? `<i class="rank">${i + 1}</i>` : ''}<b>${typeText(h)}</b><span class="price">${h.price || !h.rate ? priceText(h) : 'Price not given'}</span>${rateTag(h.hc)}</span>
    <span class="l2">${[rateText(h), esc(sizeLabel(h) || '')].filter(Boolean).map((t) => `<span>${t}</span>`).join('') || '<span>Size not given</span>'}${h.date ? `<time>${shortDay(h.date)}</time>` : '<time>No date</time>'}</span>
    <span class="l2 at" title="${PLACE[h.loc]}"><i class="loc ${h.loc === 'building' || h.loc === 'pin' ? '' : 'vague'}" style="--c:${LOC[h.loc].color}"></i><span>${esc([h.society, a !== h.society && a, h.town !== 'dehradun' && TOWNS[h.town]?.name !== a && TOWNS[h.town]?.name].filter(Boolean).join(', ') || 'Place not given')}</span></span>
    <span class="fls">${apTag(h)}${fl.slice(0, 3).map(flagChip).join('')}${fl.length > 3 ? `<span class="fl">+${fl.length - 3}</span>` : ''}${evTags(c.setting.length ? h : { ev: [] })}</span>${r ? whyLine(r) : ''}</button>
    <div class="dl"><div><span class="who1" title="${esc(name)}">${w.name ? `${esc(w.name)} <small>${w.role}</small>` : w.role}</span>${phoneBtns(w.phone, name) || (h.url ? link(h.url, `${h.src === 'yt' ? 'Ask on' : 'Contact on'} ${SOURCES[h.src].name.replace(/ (dealers|\(added by you\))/, '')}`) : '<small>No number</small>')}</div></div>
    <div class="acts"><button data-a="save" class="${saved.has(h.id) ? 'on' : ''}" title="Save" aria-label="Save" aria-pressed="${saved.has(h.id)}">${saved.has(h.id) ? '♥' : '♡'}</button><button data-a="hide" title="${hidden.has(h.id) ? 'Bring back' : 'Hide this property'}" aria-label="${hidden.has(h.id) ? 'Bring back' : 'Hide this property'}">${hidden.has(h.id) ? '↺' : '✕'}</button></div>`;
  el.querySelector('.open').onclick = () => show(h.id);
  el.onmouseenter = () => mark(h);
  el.querySelector('.acts').onclick = (e) => { const a2 = e.target.dataset.a; if (a2) toggle(a2 === 'save' ? saved : hidden, a2 === 'save' ? 'saved' : 'hidden', h.id); };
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
  buttons($('tabs'), [['all', 'Properties'], ...(hasAreas() || tab === 'targets' ? [['targets', `Suggested areas${areas.length ? ` (${areas.length})` : ''}`]] : []), ['saved', `Saved ${saved.size + places.length + mine.length || ''}`]], (v) => tab === v, (v) => { tab = v; const a = spot?.all; spot = null; closeDetail(); if (a) return apply(); drawList(); paint(); });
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
    const own = items.filter((h) => h.mine), s = items.filter((h) => saved.has(h.id) && !h.mine), x = items.filter((h) => hidden.has(h.id));
    $('count').textContent = s.length + places.length + own.length; $('count-word').textContent = 'saved or added by you';
    const big = (t) => { const d = document.createElement('div'); d.className = 'big'; d.textContent = t; return d; }, file = document.createElement('div'); file.className = 'main'; file.innerHTML = '<p class="fine">What you add and save stays in this browser only. To move it to your computer or another phone, save a file here and load it there.</p><div class="row"><button class="ghost" data-f="save">Save to a file</button><button class="ghost" data-f="load">Load a file</button></div>';
    file.onclick = (e) => { const f = e.target.dataset.f; if (f === 'save') saveFile(); if (f === 'load') $('load-file').click(); };
    el.replaceChildren(...(own.length ? [big('Added by you'), ...own.map((h) => card(h)), ...(s.length + places.length ? [big('Saved')] : [])] : []), ...places.map((x) => { const d = document.createElement('button'); d.className = 'card open'; d.innerHTML = `<div class="t"><b>${esc(x.name)}</b></div><small>Area you saved${x.note ? `: ${esc(x.note)}` : ''}</small>`; d.onclick = () => showArea(x); return d; }), ...s.map((h) => card(h)), ...(s.length + places.length + own.length ? [] : [note('Nothing saved yet. Press ♡ on a property, or press Add to keep one you found yourself.')]), file);
    if (x.length) { const d = document.createElement('details'); d.className = 'grp'; d.innerHTML = `<summary>Hidden by you<b>${x.length}</b></summary>`; d.append(...x.map((h) => card(h))); el.append(d); }
    return;
  }
  const l = visible();
  if (spot) { $('spot').innerHTML = `<span>${esc(spot.title)}</span><button class="link">Show all</button>`; $('spot').querySelector('button').onclick = () => { const a = spot.all; spot = null; if (a) return apply(); drawList(); paint(); }; }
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
  list = spot?.all ? spot.all.filter((h) => !hidden.has(h.id)) : r.list;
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
  const g = h.around, a = h.area?.split(', ')[0], cr = a && D.circle[a], land = ['plot', 'house', 'farm'].includes(h.kind), name = h.society || a, n = g?.near || {};
  const where = { building: `The map point is that of <b>${esc(h.society)}</b>. ${h.kind === 'plot' ? 'The plot inside it is not known: ask for the plot number.' : 'Ask for the block and flat number.'}`,
    pin: h.mypin ? 'You set this point yourself.' : h.mine ? `You recorded this point${h.acc ? `, right to within about ${h.acc < 100 ? `${Math.max(5, h.acc)} m` : far(h.acc)}` : ''}.` : 'This listing has its own point, given by the seller. It can be rough. Ask for a live location before you travel.',
    named: `It names <b>${esc(h.society)}</b>, but we have no point for it. The map shows the area’s centre. Search the name on Google Maps.`,
    area: h.intown ? `It names “${esc(a)}” in ${esc(h.intown)}, but we have no point for that place. The circle is the whole town. Ask the seller for a map pin.` : h.wide ? `Only “${esc(a)}” is given. That is a long road or a whole town, so it could be anywhere inside a circle ${Math.round(h.wide / 500)} km wide.` : `Only the area is given. It could be anywhere around ${esc(a)}. Ask the seller for a map pin.`,
    none: h.clash ? `${esc(h.clash)}. We do not trust either.` : 'It names no place we know. Ask the seller before anything else.' }[h.loc];
  const g2 = h.society ? `${h.society}, ${a || ''}, ${TOWNS[h.town]?.name || 'Dehradun'}` : null, yt = h.src === 'yt' && /[?&]v=([\w-]{11})|youtu\.be\/([\w-]{11})/.exec(h.url || ''), vid = yt && (yt[1] || yt[2]);
  const more = h.lat && !h.wide && h.price ? items.filter((x) => x.id !== id && x.deal === h.deal && x.kind === h.kind && x.lat && !x.wide && x.price && !hidden.has(x.id) && x.price >= h.price * 0.75 && x.price <= h.price * 1.25 && kmApart(h.lat, h.lng, x.lat, x.lng) <= 3).sort((x, y) => (x.loc === 'area') - (y.loc === 'area') || (y.date || '').localeCompare(x.date || '')).slice(0, 4) : [];
  const T = ratesOf(h), R = reachOf(reach, h.lat, h.lng), fl = flagsOf(h), u = unitRate(h), vague = h.loc !== 'building' && h.loc !== 'pin', dash = '<i>Not given</i>';
  const facts = [['Price', `${priceText(h)}${h.calc ? ' <small>rate × size</small>' : ''}`], ['Rate', rateText(h) || dash], ['Size', esc(sizeLabel(h) || '') || dash], ['Road', h.road_ft ? `${h.road_ft} ft` : h.road ? `${h.road} m` : dash], ['Facing', esc(h.facing || '') || dash], ['Ownership', esc(h.own || '') || dash], ...(['plot', 'farm'].includes(h.kind) ? [] : [['Furnishing', esc(h.furnished || '') || dash], ['Status', esc(h.status || '') || dash]]), ['Posted', h.date ? day(h.date) : 'No date']];
  const fold = (t, body, open = false) => (body ? `<details class="mini"${open ? ' open' : ''}><summary>${t}</summary>${body}</details>` : '');
  const kms = R && !h.wide ? reach.places.map(([k, name2]) => [name2, R.km[k]]).filter(([, v]) => v != null) : [];
  const usualRow = (r) => `<tr class="${r.key === T.key ? 'me' : ''}"><td>${r.name}</td><td>${r.unit === 'a month' ? `${formatINR(r.mid)} a month` : `${inr(r.mid)}/${r.unit.slice(2)}`}<small>${r.unit === 'a month' ? `${formatINR(r.lo)} to ${formatINR(r.hi)}` : `${inr(r.lo)} to ${inr(r.hi)}`} · ${r.n} adverts</small></td></tr>`;
  const said = h.title || h.text || h.note, checks = [...h.ask, ...h.prob.filter((k) => ['power', 'dirty', 'jam', 'rail'].includes(k)).map((k) => `${CHECKS[k].name}.`)];
  $('detail').innerHTML = `<div class="row"><button class="link" id="back">← Back to the list</button><span class="acts" style="position:static"><button id="d-save" class="${saved.has(id) ? 'on' : ''}" title="Save" aria-label="Save">${saved.has(id) ? '♥' : '♡'}</button><button id="d-hide" title="Hide this property" aria-label="Hide this property">✕</button></span></div>
    <h2>${esc(homeTitle(h))}</h2><p class="fine">${esc([h.area, h.city].filter(Boolean).join(' · '))}</p>
    <div class="facts">${facts.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    ${contactBox(h)}
    <div class="btns">${vid ? link(h.url, 'Watch the video') : h.url ? link(h.url, h.src === 'my' ? 'Open the link' : 'Open the advert') : ''}${h.lat && !h.wide ? link(`https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}`, 'Directions') : ''}${g2 ? link(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(g2)}`, 'Find on Google Maps') : ''}${h.soc && socOf.get(h.soc) ? '<button class="ghost" id="d-soc">See the society</button>' : ''}</div>

    <h3>Red flags</h3>${fl.length ? `<ul class="flags">${fl.map((f) => `<li>${flagChip(f)}<span>${esc(f.why)}</span></li>`).join('')}</ul>${h.cases ? `<p class="fine">${link('https://mddaonline.in/index.php/illegal-unauthorized-plotting/', 'MDDA’s list of illegal plotting')}</p>` : ''}` : '<p class="fine">None that we can see. Still check the papers.</p>'}

    <h3>Ratings, out of 10</h3>${ratingBox(homeInput(h), h.wide || !h.lat ? 'The place is not known, so only the advert itself is rated.' : vague ? 'Only the area is known, so the place is rated by the land around the middle of the area.' : 'Rated for this place.')}${h.dist ? '<p class="fine">Our land plan, flood and height data cover only the Dehradun side, not Haridwar district. Check the land with <a target="_blank" rel="noopener" href="https://www.onlinehrda.com/">HRDA</a> before you pay.</p>' : ''}

    <h3>Usual rates ${esc(T.label || 'here')}</h3>${T.rows.length || cr ? `<table class="usual">${T.rows.map(usualRow).join('')}${land && h.deal === 'buy' && cr ? `<tr><td>Government circle rate</td><td>${inr(cr[0])}${cr[1] !== cr[0] ? ` to ${inr(cr[1])}` : ''}/gaj</td></tr>` : ''}</table>` : '<p class="fine">Too few adverts here to say.</p>'}
    <p class="fine">${u ? `This one asks ${inr(u.v)}/${u.unit}${T.gap == null ? '' : `, ${T.gap === 0 ? 'the usual rate' : `<b>${Math.abs(T.gap)}% ${T.gap > 0 ? 'above' : 'below'}</b> the usual rate`}`}. ` : ''}${T.long ? 'This road or town is very long, so do not judge one price by it. ' : ''}Asking rates from adverts, not sale prices. The range is the middle half.</p>
    ${table([['Similar homes rent for', h.rent && `${inr(h.rent.month)} a month <small>${h.rent.n} homes within 2 km. That is ${h.rent.pct}% of the price a year, before costs.</small>`], ['Old price', h.was && `${formatINR(h.was)} <small>left in the page address</small>`], ['Same details posted', h.same > 1 && `${h.same} times`], ['RERA', h.rera && 'Mentioned. Check the number on UK RERA.']])}

    <h3>Distances</h3>${kms.length ? `<div class="kms">${kms.map(([n2, v]) => `<div><span>${esc(n2)}</span><b>${v < 10 ? v.toFixed(1) : Math.round(v)} km</b></div>`).join('')}</div><p class="fine">${R.line ? 'Straight lines, the road is longer.' : 'By road.'} * is the Kirsali point on Sahastradhara Road, as the chowk is not on OpenStreetMap.${vague ? ` From the middle of ${esc(a || 'the area')}, not the exact property.` : ''} ${traffic(h.lat, h.lng)}</p>` : `<p class="fine">${h.wide ? `Only “${esc(a)}” is given, too wide an area to measure from.` : 'The place is not known.'} Ask the seller for the exact spot.</p>`}

    <h3>Location</h3><div class="locbox" style="--c:${LOC[h.loc].color}"><b>${LOC[h.loc].name}</b><p>${where}</p>${h.mine ? '' : `<button class="link" id="d-pin">${h.mypin ? 'Change your pin' : 'I know the exact place'}</button>`}</div>
    <h3>Approval</h3>${h.ap?.length ? h.ap.map((r) => `<p><span class="ok">${esc(r.name)}</span> is on the official list: ${esc(officialText(r))}. ${r.rera ? link(RERA, 'RERA list') : ''} ${r.mdda ? link(MDDAL, 'MDDA list') : ''}</p>`).join('') + '<p class="fine">Matched by name. Ask for the number, and check that this phase and plot are in it.</p>' : `<p>${h.appr?.length ? `The seller says ${h.appr.map((k) => (k === 'saysR' ? 'RERA registered' : 'MDDA approved')).join(' and ')}. We found no matching colony on the official lists.` : 'No approval named in the advert, and no colony name we could match.'} Ask for the approval number and check it on the ${link(RERA, 'RERA list')} and ${link(MDDAL, 'MDDA list')}.</p>`}

    ${fold(`Check before you visit (${checks.length})`, checks.length ? `<ul class="warn">${checks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '')}
    ${fold(h.mine ? 'Your note' : 'In the seller’s words', said ? `<p>${esc(h.text || h.title || h.note)}</p>` : '')}
    ${pickOf(id) ? fold(`Why it ranks ${best.pick.indexOf(pickOf(id)) + 1}, ${pickOf(id).score}% fit`, whyList(pickOf(id))) : ''}
    ${fold(`Land plan ${vague ? `around ${esc(a || 'it')}` : 'around it'}`, g?.use ? `${useBar(g.use, '%')}<p class="fine">${g.plan === 2041 ? '2041 draft' : g.plan ? '2031 valley plan' : 'Read from the 500 m square around it, not the point itself. Within'}${g.plan ? ', within' : ' about'} ${h.loc === 'pin' ? 100 : h.loc === 'building' ? 250 : 700} m. Ask for the land-use certificate of the exact plot.</p>` : `<p class="fine">${h.wide ? 'The place is too wide to judge.' : 'No plan we can read covers this place.'} Ask MDDA for the land-use certificate.</p>`)}
    ${fold('Living here, and views', `${h.life ? sides(h.life, g, h.km) : ''}${h.ev.length ? `<ul>${h.ev.map((e) => `<li>${e.name}: ${[e.said && 'the seller says so', e.land && `the land suggests it, ${esc(e.why)}`].filter(Boolean).join('; ')}</li>`).join('')}</ul>` : ''}`)}
    ${h.life ? fold('Schools, hospitals, roads and more', `${table([...placeRows(h.life), ['Traffic jam spot', `${far(h.life.jam[0])} <small>${esc(h.life.jam[1])}</small>`], ['Railway line', far(h.life.rail)], ...roadRows(n)])}<p class="fine">Straight lines. ${vague ? 'Measured from the area’s centre, not the property.' : ''}</p>`) : ''}
    ${g ? fold('The land itself', `${table([['Height', `${num(g.elev)} m`], ['Nearest river', `about ${num(g.river)} m`], ['Low ground by a river', `${g.low}%`], ['Forest, park, military', `${g.green}%`], ['Steep, 15° or more', `${g.steep}%`]])}<p class="fine">Heights: Copernicus. Rivers and forest: OpenStreetMap.</p>`) : ''}
    ${h.lat && !h.wide ? fold('Government projects and cases near', nearby(h.lat, h.lng)) : ''}
    ${land && h.deal === 'buy' ? fold('Papers to see before paying', '<ul><li>Land-use certificate and approved layout from MDDA</li><li>Khatauni in the seller’s name, and earlier sale deeds</li><li>No-dues and encumbrance record</li></ul><p class="fine">A common checklist. Have a local lawyer confirm it.</p>') : ''}
    ${more.length ? '<h3>Similar nearby</h3><div id="d-more"></div>' : ''}
    ${h.mine ? '<p class="row"><button class="ghost" id="d-edit">Change this entry</button><button class="link warn" id="d-del">Delete it</button></p>' : ''}`;
  $('d-more')?.replaceChildren(...more.map((x) => card(x)));
  openPanel();
  $('d-save').onclick = () => { toggle(saved, 'saved', id); show(id, false); };
  $('d-hide').onclick = () => { toggle(hidden, 'hidden', id); closeDetail(); };
  if ($('d-pin')) $('d-pin').onclick = () => { $('pin-error').textContent = ''; $('pin').dataset.id = id; $('pin-name').textContent = homeTitle(h); $('pin').showModal(); };
  if (h.mine) $('d-edit').onclick = () => openOwn(h);
  if ($('d-soc')) $('d-soc').onclick = () => openSoc(h.soc);
  if (h.mine) $('d-del').onclick = () => { mine = mine.filter((x) => x.id !== id); store.set('mine', mine); items = items.filter((x) => x.id !== id); byId.delete(id); closeDetail(); apply(); };
  mark(h);
  if (fly && h.lat) map?.flyTo({ center: [h.lng, h.lat], zoom: h.wide ? 11.6 : h.loc === 'area' || h.loc === 'named' ? 13.4 : 15.5, duration: 900 });
}
const wa = (t) => { const d = t.replace(/\D/g, '').replace(/^0+/, ''); return d.length === 10 ? `91${d}` : d.length === 12 && d.startsWith('91') ? d : ''; };
function openPanel() {
  document.body.classList.add('wide'); if (!right) { opened = true; openRight(true); } map?.resize();
  $('detail').hidden = false; $('detail').scrollTop = 0; $('back').onclick = closeDetail; $('back').focus({ preventScroll: true });
}
/** A point you set for a listing beats every other location. */
function setPin(h) { const at = pins[h.id]; if (at) Object.assign(h, { lat: at[0], lng: at[1], loc: 'pin', mypin: 1, wide: undefined, clash: undefined, g: undefined, km: Math.round(kmApart(...at, 30.3165, 78.0322)) }); }

// ---------- areas ----------
const hasAreas = () => c.mode === 'buy' && (purpose !== 'any' || c.plan.some((k) => ['home', 'shop', 'work', 'farm'].includes(k)));
function areaList(el) {
  $('tab-n').textContent = num(list.length); $('count').textContent = areas.length; $('count-word').textContent = found > areas.length ? `best of ${found} areas` : areas.length === 1 ? 'suggested area' : 'suggested areas';
  const guide = () => { const d = document.createElement('details'); d.className = 'grp'; d.innerHTML = '<summary>Guide to 28 areas from your notes</summary><div></div>'; zoneList(d.lastChild); return d; };
  if (!hasAreas()) {
    $('count').textContent = 'Find'; $('count-word').textContent = 'suggested areas';
    const w = document.createElement('div'); w.className = 'main'; w.innerHTML = `<p>${c.mode === 'rent' ? 'Suggested areas work for buying. Switch the deal to Buy, then pick a purpose.' : 'Pick what the land or home is for. We then search every 500 m square of the valley, not only places with adverts.'}</p>${Object.entries(PURPOSES).filter(([k]) => k !== 'any').map(([k, p]) => `<button class="ghost" style="text-align:left" data-p="${k}"><b>${p.name}</b><br><small>${p.tip}</small></button>`).join('')}`;
    w.onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) setPurpose(b.dataset.p); };
    return el.replaceChildren(w, guide());
  }
  const why = document.createElement('p'); why.className = 'fine pad'; why.textContent = 'Who decides? This tool, not the government and not a seller. It checks every 500 m square of the valley against what you chose, and lists the places that fit best.';
  const top = areas.map((t, i) => {
    const d = document.createElement('button'); d.className = 'card open';
    d.innerHTML = `<div class="top" style="padding-right:0"><span class="rank">${i + 1}</span><b>${esc(t.name)}</b><span class="score">${t.fit}% fit</span></div><div class="tags"><span>${num(t.acres)} acres fit</span><span>${t.rate ? `about ${inr(t.rate)}/gaj` : 'no plot prices'}</span><span>${t.ids.length ? `${pl(t.ids.length, 'property').replace('propertys', 'properties')} near it` : 'nothing listed near it'}</span></div><p class="brief"><span class="y">${esc(t.good.slice(0, 3).join(' · ') || 'Meets the basic needs')}</span>${t.bad.length || t.cases ? `<span class="n">${esc([...(t.cases ? [`${pl(t.cases, 'illegal plotting case')} nearby`] : []), ...t.bad].slice(0, 2).join(' · '))}</span>` : ''}</p>`;
    d.onclick = () => showArea({ name: t.name, lat: t.lat, lng: t.lng, r: 1000 }, t);
    return d;
  });
  const p = document.createElement('p'); p.className = 'fine foot'; p.style.paddingBottom = '10px';
  p.textContent = `${PURPOSES[purpose].tip || ''} Places no plan covers, such as Thano, are left out where the plan matters. This is a first screen of map data, not advice to buy.`;
  el.replaceChildren(why, p, ...(top.length ? top : [note('No area has enough fitting land. Lower the acres, raise the budget, or remove a filter.')]), guide());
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
  const so = x.soc && socOf.get(x.soc), here2 = L.covered > 40 ? Object.fromEntries(Object.entries(L.use).map(([k, v]) => [k, (100 * v) / Math.max(1, L.acres)])) : null, stop = !f.far && f.river < 30 ? 'The marked spot is on or beside a river' : f.wood || f.protected || f.reserved ? 'The marked spot is in forest, park or military land' : '';
  const hc = ({ kind: 'plot', deal: 'buy', spot: true, over: near?.over, elev: L.elev[1], reach: reachOf(reach, x.lat, x.lng), here, use: here2, low: L.low, green: L.green, steep: L.steep, hills: near?.hills, river: f.far ? 6000 : f.river, near: near || {}, onRiver: stop, life: l, km, cases: casesNear(news?.cases || [], x.lat, x.lng, 1.2).length, official: !!(so && (so.rera || so.mdda)), upcoming: growthAt(x.lat, x.lng) });
  const socNear = so ? [] : socs.filter((s) => s.lat && s.how !== 'village' && kmApart(s.lat, s.lng, x.lat, x.lng) < 1).sort((a, b) => kmApart(a.lat, a.lng, x.lat, x.lng) - kmApart(b.lat, b.lng, x.lat, x.lng)).slice(0, 5);
  $('detail').innerHTML = `<div class="row"><button class="link" id="back">← Back to the list</button></div>
    <h2>${esc(x.name)}</h2>${so ? socBox(so) : ''}<div class="verdict" style="--c:${here ? (here === 'home' ? YES : USES[here].color) : '#b9b4a8'}">${here ? `Plan at this exact spot: ${USES[here].name.toLowerCase()}` : 'No plan we can read at this spot'}<small>${MEANS[here || 'none']}</small></div><p class="fine">${t ? `Suggested area for “${PURPOSES[purpose].name.toLowerCase()}”. ${t.fit}% fit, ${num(t.acres)} acres that fit. The marked spot is its middle.` : `${km.toFixed(1)} km from the city centre. Click anywhere on the map to read another spot.`}</p>
    <h3>Ratings of this place</h3>${ratingBox(hc, '')}
    ${shot(x.lat, x.lng, r)}
    <div class="row"><div class="line"><label for="a-r">Look within</label><select id="a-r">${[250, 500, 1000, 2000].map((v) => `<option value="${v}" ${v === r ? 'selected' : ''}>${far(v === 1000 || v === 2000 ? v : v)}</option>`).join('')}</select></div><button class="solid" id="a-save">${was < 0 ? 'Save this area' : 'Remove from saved'}</button></div>
    ${was < 0 ? '' : `<label class="fine">Your note<input class="note" id="a-note" maxlength="200" value="${esc(places[was].note || '')}"></label>`}
    ${t ? `<h3>Why this tool suggests it</h3>${whyList({ good: t.good, bad: [...(t.cases ? [`${pl(t.cases, 'illegal plotting case')} within 1.5 km`] : []), ...t.bad], unknown: t.rate ? [] : ['plot prices'] })}` : ''}
    <h3>Land within ${far(r)}: ${num(L.acres)} acres</h3>${L.covered ? useBar(L.use, ' ac') : '<p class="fine">No plan we can read covers this land. Ask MDDA which plan applies.</p>'}
    ${table([['Free of river, forest and steep ground', `${num(L.safe)} acres`], ['Low ground by a river', `${L.low}%`], ['Forest, park, military', `${L.green}%`], ['Steep, 15° or more', `${L.steep}%`], ['Height', L.elev[0] === L.elev[1] ? `${num(L.elev[0])} m` : `${num(L.elev[0])} to ${num(L.elev[1])} m`], ['Plots ask about', near?.rate ? `${inr(near.rate)} a gaj <small>${near.plots} different offers within 2 km</small>` : 'Too few priced plots']])}
    <p class="fine">Acres are land, not free plots. Much of it may already be built on.</p>
    <h3>Properties ${t ? 'within 1.5 km' : 'here'} (${ids.length})</h3><div id="a-homes"></div>${ids.length ? '<button class="ghost" id="a-only">Show only these</button>' : `<p class="fine">None that match your filters.</p>`}
    ${dealersBox(x.lat, x.lng)}
    ${socNear.length ? `<h3>Societies within 1 km</h3><div class="chips">${socNear.map((s) => `<button data-soc="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</div>` : ''}
    <h3>Exactly at the marked spot</h3>${table([['Land use', zone], ['Height and slope', `${num(f.elev)} m, ${f.slope < 3 ? 'almost flat' : `about ${f.slope}°`}`], ['Nearest river', f.far ? 'More than 5 km' : `About ${num(f.river)} m`]])}${w.length ? `<ul class="warn">${w.map((y) => `<li>${esc(y)}</li>`).join('')}</ul>` : ''}
    ${near && l ? `<details class="mini"><summary>Every distance</summary>${table([...placeRows(l), ['Traffic jam spot', `${far(l.jam[0])} <small>${esc(l.jam[1])}</small>`], ['Railway line', far(l.rail)], ...roadRows(near)])}</details>` : ''}
    ${nearby(x.lat, x.lng)}
    <div class="btns">${link(`https://www.google.com/maps/search/?api=1&query=${q}`, 'Google Maps')}${traffic(x.lat, x.lng)}${link(`https://earth.google.com/web/@${q},${f.elev}a,900d,35y,0h,55t,0r`, 'Google Earth in 3D')}</div>
    <p class="fine">A first check from map data. Plan edges can be 60 m or more off. Confirm with MDDA and the revenue record.</p>`;
  if (so) socActs(so); dealerActs($('detail'), x.lat, x.lng); $('detail').querySelectorAll('[data-soc]').forEach((b) => (b.onclick = () => openSoc(b.dataset.soc)));
  $('a-homes').replaceChildren(...ids.slice(0, 4).map((k) => card(byId.get(k))));
  openPanel();
  if ($('a-only')) $('a-only').onclick = () => { spot = { ids: new Set(ids), title: `${pl(ids.length, 'property').replace('propertys', 'properties')} in ${x.name}` }; tab = 'all'; closeDetail(); drawList(); paint(); };
  $('a-r').onchange = (e) => showArea({ ...x, r: +e.target.value }, null);
  $('a-save').onclick = () => { was < 0 ? places.push({ name: x.name, lat: x.lat, lng: x.lng, r }) : places.splice(was, 1); store.set('areas', places); showArea({ ...x, r }, t); drawList(); paint(); };
  if ($('a-note')) $('a-note').oninput = (e) => { places[was].note = e.target.value; store.set('areas', places); };
  mark();
  if (t) map?.flyTo({ center: [x.lng, x.lat], zoom: 13, duration: 900 });
}
function closeDetail() { $('detail').hidden = true; openId = null; area = null; document.body.classList.remove('wide'); if (opened) { opened = false; openRight(false); } map?.resize(); mark(null); }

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
  const t = q.toLowerCase(), ours = Object.entries(D.plot_rates).filter(([a, [n]]) => n >= 3 && a.toLowerCase().includes(t)).sort((a, b) => b[1][0] - a[1][0]).slice(0, 14).sort((a, b) => a[1][1] - b[1][1]), hits = q && rates ? rateSearch(rates.rows, q) : [];
  const cr = (a) => (D.circle[a] ? `${inr(D.circle[a][0])}${D.circle[a][1] !== D.circle[a][0] ? ` to ${inr(D.circle[a][1])}` : ''}` : '–');
  $('rates').innerHTML = `${ours.length ? `<table class="plain rate-t"><tr><th>${q ? 'Area' : 'Busiest areas, cheapest first'}</th><th>Asking, a gaj</th><th>Government</th></tr>${ours.map(([a, [n, m]]) => `<tr><td data-area="${esc(a)}">${esc(a)} <small>${n}</small></td><td>${inr(m)}</td><td>${cr(a)}</td></tr>`).join('')}</table><p class="fine">The small number is how many different offers it rests on. Press an area to see its properties.</p>` : ''}${hits.length ? `<h3>Government list</h3><table class="plain"><tr><th>Place</th><th>Land, a gaj</th></tr>${hits.slice(0, 12).map((r) => `<tr><td>${esc(r[1])}</td><td>${inr(r[6] * 0.836)}</td></tr>`).join('')}</table>${hits.length > 12 ? `<p class="fine">${hits.length - 12} more. Type more letters.</p>` : ''}` : ''}${!ours.length && !hits.length ? '<p class="fine">No match. Try a shorter spelling.</p>' : ''}`;
  $('rates').onclick = (e) => { const a = e.target.closest('[data-area]')?.dataset.area; if (!a) return; change({ q: a }); const p = areaAt[a]; if (p && ready) map.flyTo({ center: [p.lng, p.lat], zoom: 13, duration: 900 }); openRight(true); };
}
const srcs = (s) => s.map(([n, u]) => link(u, n)).join(' · ');
function drawNews() {
  if (!news) { $('notices').textContent = 'Could not load.'; return; }
  $('notices').innerHTML = news.notices.map((n) => `<div class="zone" style="padding-inline:0"><b>${esc(n.title)}</b><p>${esc(n.text)}</p><p class="fine">${day(n.date)}. ${srcs(n.src)}</p></div>`).join('');
}

// ---------- left: upcoming roads and projects ----------
const STAGES = [['Being built', ['building'], '#1b8a5a', ''], ['Waiting', ['waiting', 'disputed'], '#d9820a', 'for approval, land or a dispute'], ['Proposed only', ['planned'], '#7a4fc9', 'may move or never happen'], ['Shops registered with RERA', ['registered'], '#0b6e99', 'progress not known'], ['Open now', ['open'], '#5f6366', ''], ['Said, but not true', ['dropped'], '#9a9a9a', '']];
const INFRA = { all: 'All', road: 'Roads', transit: 'Rail, bus, air', mall: 'Malls, shops', study: 'Colleges, science', health: 'Hospitals', town: 'Towns, jobs, water' };
const kindOf = (p) => (['town', 'jobs', 'water'].includes(p.kind) ? 'town' : p.kind);
/** Kilometres from a point to the line of a project, or to its pin. */
function kmTo(lines, at, lat, lng) {
  if (!lines.length) return at ? kmApart(lat, lng, ...at) : 1e9;
  const kx = 111.3 * Math.cos((lat * Math.PI) / 180), ky = 110.9; let best = 1e9;
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const x1 = (l[i - 1][0] - lng) * kx, y1 = (l[i - 1][1] - lat) * ky, dx = (l[i][0] - l[i - 1][0]) * kx, dy = (l[i][1] - l[i - 1][1]) * ky, t = Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x1 + t * dx, y1 + t * dy));
  }
  return best;
}
const linesOf = (id) => (roads?.features || []).filter((f) => f.properties.id === id).map((f) => f.geometry.coordinates);
const homesBy = (p, km = 2) => { const l = linesOf(p.id); return list.filter((h) => h.lat && !h.wide && kmTo(l, p.at, h.lat, h.lng) <= km); };
/** The map shows only the kind picked in the panel. */
function infraMap() { if (ready && map.getSource('L-projects')) map.getSource('L-projects').setData({ type: 'FeatureCollection', features: layerData.projects() }); }
function drawInfra() {
  if (!news) { $('infra').textContent = 'Could not load.'; return; }
  buttons($('infra-kind'), Object.entries(INFRA), (v) => infraKind === v, (v) => { infraKind = v; infraMap(); drawInfra(); });
  $('infra').innerHTML = STAGES.map(([name, st, color, more]) => {
    const l = news.projects.filter((p) => st.includes(p.status) && (infraKind === 'all' || kindOf(p) === infraKind));
    return l.length ? `<div class="stage ${['Waiting', 'Proposed only'].includes(name) ? 'dash' : ''}" style="--c:${color}"><i></i>${name}<small>${more}</small></div>${l.map((p) => { const f = roads?.features.find((x) => x.properties.id === p.id); return `<details class="proj" data-id="${p.id}" ${infraOpen === p.id ? 'open' : ''}><summary><b>${esc(p.name)}</b>${f ? ` <small>${Math.round(f.properties.km)} km</small>` : p.at ? '' : ' <small>no public route</small>'}</summary><div class="in">${p.status === 'disputed' ? '<p class="warn">Disputed</p>' : ''}<p>${esc(p.text)}</p><p><b>For a buyer:</b> ${esc(p.buyer)}</p><div class="act"></div><p class="fine">As of ${day(p.asof)}. ${srcs(p.src)}${f ? `<br>Line: ${esc(f.properties.how)}` : ''}</p></div></details>`; }).join('')}` : '';
  }).join('');
  $('infra').querySelectorAll('.proj').forEach((d) => { d.ontoggle = () => { if (!d.open) { if (infraOpen === d.dataset.id) infraOpen = null; return; } infraOpen = d.dataset.id; $('infra').querySelectorAll('.proj[open]').forEach((x) => x !== d && (x.open = false)); goProject(d); }; if (d.open) goProject(d, false); });
}
function goProject(d, fly = true) {
  const p = news.projects.find((x) => x.id === d.dataset.id), l = linesOf(p.id).flat(), hs = l.length || p.at ? homesBy(p) : [], act = d.querySelector('.act');
  if (l.length || p.at) { act.innerHTML = hs.length ? `<button class="ghost">Show the ${pl(hs.length, 'property').replace('propertys', 'properties')} within 2 km</button>` : '<p class="fine">No property within 2 km matches your filters.</p>'; if (hs.length) act.firstChild.onclick = () => { spot = { ids: new Set(hs.map((h) => h.id)), title: `Within 2 km of ${p.name}` }; tab = 'all'; closeDetail(); drawList(); paint(); openRight(true); }; }
  if (!fly || !ready) return;
  if (l.length) { const b = new maplibregl.LngLatBounds(); l.forEach((x) => b.extend(x)); map.fitBounds(b, { padding: 50, maxZoom: 14, duration: 800 }); } else if (p.at) map.flyTo({ center: [p.at[1], p.at[0]], zoom: 13, duration: 800 });
}
function openProject(id) { infraOpen = id; infraKind = 'all'; infraMap(); if (left !== 'infra') openLeft('infra'); else drawInfra(); $('infra').querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }

// ---------- left: map layers ----------
const layerData = {
  projects: () => [...(roads?.features || []).filter((f) => infraKind === 'all' || kindOf(f.properties) === infraKind).map((f) => ({ ...f, properties: { ...f.properties, maybe: ['waiting', 'planned', 'disputed'].includes(f.properties.status) } })), ...(news?.projects || []).filter((p) => p.at && p.status !== 'dropped' && (infraKind === 'all' || kindOf(p) === infraKind)).map((p) => point(p.at[1], p.at[0], { id: p.id, label: p.name, status: p.status }))],
  jam: () => (life?.jams || []).flatMap((j) => [...(j.line ? [{ type: 'Feature', properties: { label: j.name }, geometry: { type: 'LineString', coordinates: j.line } }] : []), point(j.at[1], j.at[0], { label: j.name })]),
  rail: () => (life?.rail || []).map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })),
  life: (k) => (life?.places[k] || []).map(([lat, lng, label]) => point(lng, lat, { label, k })),
  student: () => [['university', 2], ['institute', 1], ['hostel', 1]].flatMap(([k, w]) => (life?.places[k] || []).map(([lat, lng]) => point(lng, lat, { w }))),
  soc: () => {
    const poly = (s, ring2) => ({ type: 'Feature', properties: { id: s.id, ok: !!(s.rera || s.mdda), guess: s.how === 'size' }, geometry: { type: 'Polygon', coordinates: [ring2] } }), out = [], at = {};
    for (const s of shownSocs()) {
      if (!s.lat) continue;
      if (s.how === 'village') { (at[`${s.lat},${s.lng}`] ||= []).push(s); continue; }
      const own = s.ring || (s.acres && s.acres < 200 ? ring(s.lat, s.lng, Math.sqrt((s.acres * 4046.86) / Math.PI)) : null); if (own) out.push(s.ring ? poly(s, own) : poly({ ...s, how: 'size' }, own));
      out.push(point(s.lng, s.lat, { id: s.id, n: 1, has: !!own, ok: !!(s.rera || s.mdda), label: s.name }));
    }
    for (const l of Object.values(at)) out.push(point(l[0].lng, l[0].lat, { id: l[0].id, ids: l.map((s) => s.id).join('|'), n: l.length, has: false, ok: l.some((s) => s.rera || s.mdda), label: l.length > 1 ? `${l.length} colonies in ${l[0].area || 'this village'}` : l[0].name }));
    return out;
  },
  agents: () => { const at = {}; for (const o of book?.offices || []) if (o.lat) (at[`${o.lat},${o.lng}`] ||= []).push(o); return Object.entries(at).map(([k, l]) => point(l[0].lng, l[0].lat, { k, n: l.length, label: String(l.length) })); },
  cases: () => casePlaces(news?.cases || []).map((x) => point(x.lng, x.lat, { area: x.area, n: x.list.length, label: String(x.list.length) })),
  prices: () => { const at = {}; for (const h of items) if (h.lat && !h.wide && h.loc === 'area') at[h.area?.split(', ')[0]] ||= [h.lng, h.lat]; return Object.entries(D.plot_rates).filter(([a, r]) => at[a] && r[0] >= 5).map(([a, [n, m]]) => point(...at[a], { area: a, n, label: `₹${Math.round(m / 1000)}k\n${a}`, color: priceColor(m) })); },
  zones: () => D.zones.map((z, i) => point(z.at[1], z.at[0], { i, label: z.name.split(' / ')[0], color: '#2f4f7c' })),
};
const ctx = () => ({ base: BASE, gov, strength: strength / 100, data: layerData });
function drawBase() { buttons($('base'), [['map', 'Map'], ['sat', 'Satellite'], ['dark', 'Dark']], (v) => base === v, (v) => { if (v === base) return; store.set('base', (base = v)); drawBase(); if (map) { ready = false; painted = ''; map.setStyle(styleOf(v), { diff: false }); } }); }
function drawLayers() {

  drawBase();
  const row = (l) => `<label class="tick"><input type="checkbox" data-l="${l.id}" ${on.includes(l.id) ? 'checked' : ''}><i class="sw ${l.line ? 'ln' : l.dot ? 'dt' : ''}" style="background:${l.color}"></i><span>${l.name}<small>Source: ${link(l.src[1], l.src[0])}${on.includes(l.id) && l.note ? `. ${l.note}` : ''}</small></span></label>${on.includes(l.id) && l.key ? `<div class="key">${l.key.map(([k, t]) => `<span><i style="background:${k}"></i>${t}</span>`).join('')}</div>` : ''}`;
  $('layers').innerHTML = [1, 0, 2, 5, 3, 4, 6, 7].map((i) => LAYERS[i]).filter(Boolean).map(([g, ls]) => `<h3>${g}</h3>${ls.map(row).join('')}`).join('');
  $('layers-off').hidden = !on.length;
  document.querySelectorAll('.switch [data-l]').forEach((i) => (i.checked = on.includes(i.dataset.l)));
  document.querySelector('#rail [data-open=around] span').textContent = on.length ? `Layers (${on.length})` : 'Layers';
  drawSide(); drawLegend();
}
function drawLegend() {
  const rows = on.map((id) => [ALL.find((l) => l.id === id)?.name, [id]]).filter(([n]) => n);
  const uses = landOn ? (c.plan.length ? c.plan : Object.keys(USES)).filter((k) => USES[k]) : [];
  const folded = store.get('keyFold', true);
  $('legend').innerHTML = `<button class="k" data-key aria-expanded="${!folded}">Map key ${folded ? '▸' : '▾'}</button>` + (folded ? '' : `${homesOn ? '<span class="base"><i style="background:var(--ink)"></i>Filled: exact place</span><span class="base"><i class="o"></i>Ring: only the area is known</span><span class="base"><i style="background:#c4302b"></i>From YouTube</span><span class="base"><i style="background:var(--go)"></i>Added by you</span>' : ''}${areas.length ? '<span class="base"><i class="t"></i>Suggested area, picked by this tool</span>' : ''}${on.includes('soc') ? '<span class="base"><i style="border-radius:3px;background:#1b7a4b"></i>Area of an approved colony</span><span class="base"><i style="border-radius:3px;background:#4a6b9a"></i>Area of another society</span><span class="base"><i class="o" style="border-color:#1b7a4b"></i>Green number: approved colonies in that village</span>' : ''}${yesNo() ? `<span><i style="border-radius:3px;background:${YES}"></i>Plan allows: ${uses.map((k) => USES[k].name.toLowerCase().replace(' allowed', '')).join(', ')}</span><span><i style="border-radius:3px;background:${NO}"></i>Plan does not</span>` : uses.map((k) => `<span><i style="border-radius:3px;background:${USES[k].color}"></i>${USES[k].name}</span>`).join('')}${uses.length ? '<button data-off="land">Land plan</button>' : ''}${on.includes('projects') ? STAGES.slice(0, 3).map(([n, , col], i) => `<span><i style="border-radius:0;height:0;width:16px;background:none;border-top:4px ${i ? 'dashed' : 'solid'} ${col}"></i>${n}</span>`).join('') : ''}${rows.map(([n, ids]) => `<button data-off="${ids}"><i style="background:${ALL.find((l) => l.id === ids[0]).color}"></i>${n}</button>`).join('')}`);
  $('legend').onclick = (e) => { if (e.target.closest('[data-key]')) { store.set('keyFold', !folded); return drawLegend(); } const x = e.target.closest('[data-off]')?.dataset.off; if (x) x === 'land' ? setLand(false) : setLayers(x.split(','), false); };
}
function setLayers(ids, yes) { for (const id of ids) { if (on.includes(id) === yes) continue; on = flip(on, id); const l = ALL.find((x) => x.id === id); if (ready) yes ? putLayer(l) : dropLayer(map, l); } store.set('layers3', on); drawLayers(); }
function bindLayers() {
  $('strength').value = strength;
  $('strength').oninput = (e) => { store.set('strength', (strength = +e.target.value)); if (ready) ALL.filter((l) => on.includes(l.id)).forEach((l) => setStrength(map, l, strength / 100)); };
  $('layers-off').onclick = () => setLayers([...on], false);
  $('layers').onchange = (e) => { const id = e.target.dataset.l; setLayers([id], e.target.checked); document.querySelector(`#layers [data-l="${id}"]`)?.focus({ preventScroll: true }); };

  document.querySelectorAll('.switch [data-l]').forEach((i) => (i.onchange = () => setLayers([i.dataset.l], i.checked)));
}
function putLayer(l) { if ((l.pic && !gov) || (['projects', 'cases'].includes(l.id) && !news) || ((l.life || ['jam', 'rail', 'student'].includes(l.id)) && !life)) return toast(`Could not load ${l.name.toLowerCase()}.`); addLayer(map, l, ctx()); if (l.id === 'soc') socZoom(); }

// ---------- map ----------
const styleOf = (b) => (b === 'sat' ? { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: { sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18, attribution: 'Imagery © Esri, Maxar' } }, layers: [{ id: 'sat', type: 'raster', source: 'sat' }] } : `https://tiles.openfreemap.org/styles/${b === 'dark' ? 'dark' : 'positron'}`);
const empty = { type: 'FeatureCollection', features: [] };
function setup() {
  const src = (id) => map.addSource(id, { type: 'geojson', data: empty });
  ['targets', 'target-edge', 'target-n', 'sel', 'mine'].forEach(src);
  map.addSource('homes', { type: 'geojson', data: empty, cluster: true, clusterRadius: 46, clusterMaxZoom: 12, clusterProperties: { sum: ['+', ['get', 'n']] } });
  const INK = '#23272b', BY = ['match', ['get', 'by'], 'yt', '#c4302b', 'mine', '#b8430f', '#23272b'], GO = '#b8430f', num = (k) => ['step', ['get', k], 11, 10, 14, 100, 18, 500, 23];
  map.addLayer({ id: 'target-fill', type: 'fill', source: 'targets', paint: { 'fill-color': GO, 'fill-opacity': 0.17, 'fill-antialias': false } });
  map.addLayer({ id: 'target-line', type: 'line', source: 'target-edge', paint: { 'line-color': GO, 'line-width': 1.6 } });
  map.addLayer({ id: 'sel-area', type: 'fill', source: 'sel', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': GO, 'fill-opacity': 0.1 } });
  map.addLayer({ id: 'sel-line', type: 'line', source: 'sel', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': GO, 'line-width': 2.4, 'line-dasharray': [3, 2] } });
  map.addLayer({ id: 'cluster', type: 'circle', source: 'homes', filter: ['has', 'point_count'], paint: { 'circle-radius': num('sum'), 'circle-color': INK, 'circle-opacity': 0.82, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
  map.addLayer({ id: 'cluster-n', type: 'symbol', source: 'homes', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'sum'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
  map.addLayer({ id: 'spot', type: 'circle', source: 'homes', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': ['case', ['>', ['get', 'n'], 1], num('n'), 7], 'circle-color': ['case', ['get', 'exact'], BY, '#fff'], 'circle-stroke-color': ['case', ['get', 'exact'], '#fff', BY], 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'spot-n', type: 'symbol', source: 'homes', filter: ['all', ['!', ['has', 'point_count']], ['>', ['get', 'n'], 1]], layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': ['case', ['get', 'exact'], '#fff', INK] } });
  map.addLayer({ id: 'spot-name', type: 'symbol', source: 'homes', minzoom: 12.8, filter: ['!', ['has', 'point_count']], layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-offset': [0, 1.5], 'text-anchor': 'top' }, paint: { 'text-color': INK, 'text-halo-color': '#fff', 'text-halo-width': 1.6 } });
  map.addLayer({ id: 'target-n', type: 'symbol', source: 'target-n', layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'symbol-sort-key': ['get', 'i'], 'text-padding': 6 }, paint: { 'text-color': '#8f3209', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
  map.addLayer({ id: 'mine', type: 'symbol', source: 'mine', layout: { 'text-field': ['concat', '♥ ', ['get', 'label']], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': GO, 'text-halo-color': '#fff', 'text-halo-width': 2.2 } });
  map.addLayer({ id: 'sel', type: 'circle', source: 'sel', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 14, 'circle-color': 'transparent', 'circle-stroke-color': GO, 'circle-stroke-width': 4 } });
  ready = true; if (three) put3d();
  ALL.filter((l) => on.includes(l.id)).sort((a, b) => (b.pic || 0) - (a.pic || 0)).forEach(putLayer);
  paint();
}
function paint() {
  if (!ready) return;
  const l = spot ? list.filter((h) => spot.ids.has(h.id)) : list, s = spots(l), fc = (features) => ({ type: 'FeatureCollection', features }), one = (a, exact) => { const h = a.ids.length === 1 && byId.get(a.ids[0]); return point(a.lng, a.lat, { key: a.key, n: a.ids.length, exact, by: a.ids.reduce((k, id) => { const b = cameBy(byId.get(id)); return k == null || k === b ? b : 'portal'; }, null), label: `${a.name || ''}${h && h.price ? `\n${priceText(h)}` : ''}` }); };
  const far = tab === 'targets' || left === 'infra' || (socFiltered() && on.includes('soc'));   // on the areas tab the areas come first, and homes step back
  map.getSource('homes').setData(fc([...s.areas.map((a) => one(a, false)), ...s.dots.map((d) => one(d, true))]));
  for (const k of ['cluster', 'spot']) { map.setPaintProperty(k, 'circle-opacity', far ? 0.25 : k === 'cluster' ? 0.82 : 1); map.setPaintProperty(k, 'circle-stroke-opacity', far ? 0.3 : 1); }
  for (const k of ['cluster-n', 'spot-n', 'spot-name', 'cluster', 'spot']) map.setLayoutProperty(k, 'visibility', !homesOn || (far && k !== 'cluster' && k !== 'spot') ? 'none' : 'visible');
  const show = areas, sh = show.map(shapes);
  map.getSource('targets').setData(fc(show.map((t, i) => ({ type: 'Feature', properties: { i }, geometry: { type: 'MultiPolygon', coordinates: sh[i].box } }))));
  map.getSource('target-edge').setData(fc(show.map((t, i) => ({ type: 'Feature', properties: { i }, geometry: { type: 'MultiLineString', coordinates: sh[i].edge } }))));
  map.getSource('target-n').setData(fc(show.map((t, i) => point(t.lng, t.lat, { i, label: `${i + 1}. ${t.name}` }))));
  map.setLayoutProperty('target-n', 'visibility', tab === 'targets' ? 'visible' : 'none'); map.setPaintProperty('target-fill', 'fill-opacity', tab === 'targets' ? 0.24 : 0.1); map.setPaintProperty('target-line', 'line-opacity', tab === 'targets' ? 1 : 0.45);
  map.getSource('mine').setData(fc(places.map((x) => point(x.lng, x.lat, { label: x.name }))));
  drawLegend();
  paintPlan();
}
// the chosen land uses, painted from the plan grid
let painted = '';
async function paintPlan() {
  const uses = !landOn ? [] : c.plan.length ? c.plan.filter((k) => USES[k]) : Object.keys(USES), want = uses.join() + (yesNo() ? '!' : '');
  if (want === painted && (!want || map.getSource('planmask'))) return;
  painted = want;
  if (!want) { if (map.getLayer('planmask')) map.removeLayer('planmask'); if (map.getSource('planmask')) map.removeSource('planmask'); return; }
  if (!gov || !(await pixelsBoth()) || painted !== want || !ready) return;
  const [W, H] = gov.lookup.size, k = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = k.getContext('2d'), im = g.createImageData(W, H), [s, w, n, e] = gov.lookup.bbox;
  paintUses(look, im.data, uses, yesNo()); g.putImageData(im, 0, 0);
  if (map.getLayer('planmask')) map.removeLayer('planmask'); if (map.getSource('planmask')) map.removeSource('planmask');
  map.addSource('planmask', { type: 'image', url: k.toDataURL(), coordinates: [[w, n], [e, n], [e, s], [w, s]] });
  map.addLayer({ id: 'planmask', type: 'raster', source: 'planmask', paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.75, 15, 0.35], 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, 'target-fill');
}
function mark(h) {
  const x = h || byId.get(openId); if (!ready) return;
  const round = (a, b, r) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring(a, b, r)] } });
  map.getSource('sel').setData(!x?.lat ? (area ? socOf.get(area.soc)?.ring ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [socOf.get(area.soc).ring] } } : round(area.lat, area.lng, area.r) : empty) : x.loc === 'building' || x.loc === 'pin' ? point(x.lng, x.lat, {}) : round(x.lat, x.lng, x.wide || 700));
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
    drawList(); paint(); openRight(true);
  };
  let p;
  const top = tab !== 'targets' && !(socFiltered() && hit(['L-soc-far', 'L-soc-dot']));
  if (top && (p = hit(['cluster']))) return void map.getSource('homes').getClusterExpansionZoom(p.cluster_id).then((zoom) => map.easeTo({ center: e.lngLat, zoom: Math.min(14, zoom + 0.3) }));
  if (top && (p = hit(['spot']))) return pick(p);
  if ((p = hit(['mine']))) { const x = places.find((y) => y.name === p.label); if (x) return showArea(x); }
  if ((p = hit(['L-projects-dot', 'L-projects', 'L-projects-maybe']))) return news.projects.some((y) => y.id === p.id) ? openProject(p.id) : pop(e.lngLat, `<b>${esc(p.name)}</b><p>${esc(p.how)}</p>`);
  if ((p = hit(['L-agents']))) {
    const l = book.offices.filter((o) => `${o.lat},${o.lng}` === p.k);
    return pop(e.lngLat, `<b>${pl(l.length, 'office')} around ${esc(l[0].near)}</b><div style="max-height:260px;overflow:auto">${l.map((o) => `<div class="who"><b>${esc(o.name)}</b><p class="fine">${o.kind === 'rera' ? `RERA agent${o.year ? `, registered ${o.year}` : ''}` : 'Dealer on YouTube'}. ${esc(o.address)}</p><div class="call">${callBtns(o.phone)}</div></div>`).join('')}</div>`);
  }
  if ((p = hit(['L-soc-far', 'L-soc-dot', 'L-soc']))) {
    const l = (p.ids || p.id).split('|').map((id) => socOf.get(id)); if (l.length === 1) return openSoc(l[0].id);
    pop(e.lngLat, `<b>${l.length} societies and colonies in ${esc(l[0].area || 'this village')}</b><ul>${l.map((x) => `<li><button class="link" data-colony="${esc(x.id)}">${esc(x.name)}</button>${x.rera || x.mdda ? ` <span class="ok">${[x.rera && 'RERA', x.mdda && 'MDDA'].filter(Boolean).join(', ')}</span>` : ''}</li>`).join('')}</ul><p class="fine">The list names only the village, not the spot.</p>`);
    popup.getElement().onclick = (ev) => { const id = ev.target.dataset.colony; if (id) { popup.remove(); openSoc(id); } }; return;
  }
  if ((p = hit(['L-jam', 'L-jam-dot']))) return pop(e.lngLat, `<b>Reported traffic jam: ${esc(p.label)}</b><p>Named by the Dehradun traffic police chief in 2026.</p><p class="fine">${traffic(e.lngLat.lat, e.lngLat.lng)}</p>`);
  if ((p = hit(['L-power', 'L-substation-dot', 'L-power-dot']))) return pop(e.lngLat, `<b>${esc(p.name || 'High-voltage line')}</b><p>No building is allowed too close to these lines, and the distance grows with voltage. Ask PTCUL for the clear width.</p><p class="fine">OpenStreetMap</p>`);
  if ((p = hit(['L-cases']))) { const l = news.cases.filter((x) => x.area === p.area); return pop(e.lngLat, `<b>${pl(l.length, 'illegal plotting case')} in ${esc(p.area)}</b><ul>${l.slice(0, 12).map((x) => `<li>${esc(x.address || 'No address')} <small>${esc(x.case)}</small></li>`).join('')}</ul><p class="fine">${link('https://mddaonline.in/index.php/illegal-unauthorized-plotting/', 'MDDA lists')}. Some may be settled.</p>`); }
  if ((p = hit(ALL.filter((l) => l.life || l.extra).map((l) => `L-${l.id}-dot`)))) return pop(e.lngLat, `<b>${esc(p.label || p.name || NEAR[p.k] || 'Place')}</b><p class="fine">OpenStreetMap</p>`);
  if (!top && (p = hit(['target-fill']))) { const t = areas[p.i]; if (t) return showArea({ name: t.name, lat: t.lat, lng: t.lng, r: 1000 }, t); }
  const { lat, lng } = e.lngLat, n = names.reduce((b, x) => (!b || kmApart(lat, lng, x[1], x[2]) < kmApart(lat, lng, b[1], b[2]) ? x : b), null);
  showArea({ name: n && kmApart(lat, lng, n[1], n[2]) < 3 ? `Near ${n[0]}` : 'This spot', lat, lng, r: area?.r || 500 }, null);
}
const pixels = async (url) => { const im = new Image(); im.src = url; await im.decode(); const k = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }), g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return g; };

/** For a point of your own: the ground and distances of the 500 m square it stands in. */
function ground(h) {
  const q = sq.reduce((b, m) => (!b || kmApart(m.lat, m.lng, h.lat, h.lng) < kmApart(b.lat, b.lng, h.lat, h.lng) ? m : b), null);
  if (!q || kmApart(q.lat, q.lng, h.lat, h.lng) > 0.6) return;
  const use = Object.fromEntries(['home', 'shop', 'work', 'farm'].filter((k) => q[k] > 0).map((k) => [k, q[k]]));
  D.places[(h.g = `own${h.id}`)] = { elev: q.elev, steep: q.steep, low: q.low, green: q.green, river: q.river, hills: q.hills, near: q, ...(q.known > 20 && Object.keys(use).length ? { use } : {}) };
}
function addItems(rows) { for (const h of rows) { setPin(h); if ((h.mine || h.mypin) && h.loc === 'pin') ground(h); prepare(h, D, news?.cases, life); if (usualRates) rateHome(h); items.push(h); byId.set(h.id, h); } }
async function boot() {
  const get = (f) => fetch(BASE + f).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
  bindFilters(); bindLayers(); layout();
  let soc, deal;
  try { let grid; [D, gov, news, life, grid, roads, appr, soc, deal, reach, book] = await Promise.all([get('dehradun-finder.json'), ...['gov', 'news', 'life', 'grid'].map((k) => get(`gov/${k}.json`).catch(() => null)), get('gov/upcoming.geojson').catch(() => null), get('gov/approved.json').catch(() => null), get('societies.json').catch(() => null), get('dealers.json').catch(() => null), get('gov/reach.json').catch(() => null), get('private/contacts.json').then(cleanContacts).catch(() => null)]); book ||= cleanContacts({ kind: 'dpf-contacts', ...store.get('contacts', {}) }); if (!Object.keys(book?.phones || {}).length) book = null; dealers = deal?.rows || []; { const by = new Map((appr?.rows || []).map((r) => [r.id, r])); for (const h of D.items) { h.ap = (appr?.match[h.id] || []).map((id) => by.get(id)).filter(Boolean); h.appr = approvalOf(h.ap, appr?.says[h.id]); } } if (grid) { sq = squares(grid, life); names = grid.names; } }
  catch { $('count').textContent = ''; $('count-word').textContent = 'Could not load'; return $('list').replaceChildren(note('The property list did not load. Reload the page to try again.')); }
  addItems(D.items); addItems(mine.map((x) => ({ ...x }))); addRents(items); usualRates = ratesBook(items, D.wide); for (const h of items) rateHome(h);
  for (const h of items) if (h.loc === 'area' && h.lat) areaAt[h.area.split(', ')[0]] ||= { lat: h.lat, lng: h.lng, ...(h.wide ? { wide: h.wide } : {}), ...(h.g ? { g: h.g } : {}) };
  $('area-list').replaceChildren(...Object.keys(areaAt).sort().map((a) => new Option(a)));
  $('about').innerHTML = `${num(D.items.length)} properties, collected up to ${day(D.made)}. YouTube videos from ${day(D.youtube[0])}.  ~ means rate × size.`;
  if (news && appr) for (const x of appr.rows) if (/Commercial|Mixed/.test(x.type || '') && x.date >= '2023' && x.lat) news.projects.push({ id: `rc-${x.id}`, name: x.name, status: 'registered', kind: 'mall', asof: appr.made, at: [x.lat, x.lng], text: `Registered with RERA in ${x.date.slice(0, 4)} as ${x.type === 'Commercial' ? 'shops or offices' : 'homes with shops'}${x.area ? `, ${x.area}` : ''}. The list does not say how far the work is.`, buyer: `${x.exact ? '' : 'The pin is rough. '}Ask the builder for the finish date on the RERA certificate.`, src: [['RERA register', RERA]] });
  socs = buildSocieties(soc?.rows || [], appr?.rows || [], items); socOf = new Map(socs.map((x) => [x.id, x]));
  { const o = c.appr.filter((k) => !APPROVAL[k].claim); sf = { ...sf, ok: o }; }
  buildIndex(); drawLayers(); drawNews(); drawPrefs(); apply(); openLeft(left);
  try {
    map = new maplibregl.Map({ container: 'map', style: styleOf(base), center: [78.03, 30.33], zoom: 10.7, attributionControl: { compact: true } });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    const me = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true, timeout: 15000 }, trackUserLocation: true, showUserHeading: true, fitBoundsOptions: { maxZoom: 16 } });
    me.once('geolocate', ({ coords: p }) => { const a = nearestArea(p.latitude, p.longitude); toast(a ? `You are near ${a}. Tap the map to read the land, or add a property here.` : 'This is your location.'); });
    me.on('error', () => toast('Could not get your location. Allow it for this site in the browser.'));
    map.addControl(me, 'top-right');
    map.addControl(new maplibregl.ScaleControl({}), 'bottom-right');
    map.on('style.load', setup);
    map.on('click', click);
    map.on('zoomend', hills);
    map.on('moveend', () => { if ($('inview').checked && !spot) drawList(); });
    for (const l of ['cluster', 'spot', 'target-fill', 'mine', 'L-soc', 'L-soc-dot', 'L-soc-far', 'L-agents', 'L-projects', 'L-projects-dot']) { map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer')); map.on('mouseleave', l, () => (map.getCanvas().style.cursor = '')); }
  } catch { $('map').innerHTML = '<p class="empty">The map needs WebGL, which this browser has turned off. The list still works.</p>'; }
}
boot();
