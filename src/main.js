import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import '@fontsource-variable/sofia-sans/wght.css';
import '@fontsource-variable/sofia-sans/wght-italic.css';
import '@fontsource-variable/sofia-sans-extra-condensed/wght.css';
import './style.css';
import wrecks from './wrecks.json';
import { shared } from './ink.js';
import { BASE_K, toY, gaugeToDepth, depthToGauge, unpack, say } from './sea.js';
import { buildChart } from './chart.js';
import { buildSite } from './site.js';
import * as sound from './sound.js';

const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = () => innerWidth <= 760;

// ---------------------------------------------------------------- data
const load = async f => { const r = await fetch(`${import.meta.env.BASE_URL}data/${f}`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; };
const bytes = async f => new Uint8Array(await new Response((await load(f)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
let map, floor, sites;
try {
  const [m, a, b] = await Promise.all([load('map.json').then(r => r.json()), bytes('seafloor.bin'), bytes('sites.bin')]);
  map = m; floor = unpack(a, m.cols, m.rows, m.step); sites = unpack(b, m.siteN, m.siteN * wrecks.length, m.siteStep);
} catch (e) { $('tally').textContent = 'The sea floor could not be loaded. Check your connection and reload the page.'; throw e; }

// ---------------------------------------------------------------- settings
const DEFAULTS = { units: 'ft', night: 0, relief: 1, speed: 1, dots: 1, volume: .7, places: true };
let settings = { ...DEFAULTS };
try { const s = JSON.parse(localStorage.getItem('wrecks') || '{}'); for (const k in DEFAULTS) if (typeof s[k] === typeof DEFAULTS[k]) settings[k] = s[k]; } catch { /* storage blocked or damaged: defaults are fine */ }
const save = () => { try { localStorage.setItem('wrecks', JSON.stringify(settings)); } catch { /* private window */ } };

// ---------------------------------------------------------------- scene
const canvas = $('view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // shaders already write screen colors
const mapScene = new THREE.Scene(), siteScene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, .3, 900);
shared.uK.value = BASE_K * settings.relief;
const chart = buildChart(map, floor, wrecks, { coarse: matchMedia('(pointer: coarse)').matches }); mapScene.add(chart.group);
const controls = new MapControls(camera, canvas); Object.assign(controls, { enableDamping: !calm, dampingFactor: .09, zoomToCursor: true, maxPolarAngle: 1.42, zoomSpeed: 1.3 }); controls.listenToKeyEvents = () => {};
const home = () => { const tall = camera.aspect < 1; return tall ? [new THREE.Vector3(-8, 190, 140), new THREE.Vector3(-8, 0, 8)] : [new THREE.Vector3(-2, 92, 104), new THREE.Vector3(-2, -6, 7)]; };

let g = 0, goal = 0, manual = false, flow = 0, level = 0, wet = 0, site = null, current = -1, kept = null, fly = null, busy = false, lastTouch = 0;
const setCam = ([p, t]) => { camera.position.copy(p); controls.target.copy(t); controls.update(); };
function flyTo(p, t, seconds = 1.6, then) { if (calm) { setCam([p, t]); then?.(); return; } fly = { p0: camera.position.clone(), t0: controls.target.clone(), p, t, k: 0, seconds, then }; controls.enabled = false; }

// ---------------------------------------------------------------- labels
const label = (cls, text, tag = 'div') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; $('labels').append(e); return e; };
for (const [i, n] of chart.named.entries()) { n.el = label('ship', n.w.name, 'button'); n.el.tabIndex = -1; n.el.onclick = () => visit(i); }
const PLACES = [['Boston', 42.36, -71.12], ['Portland', 43.68, -70.34], ['Providence', 41.83, -71.43], ['New Haven', 41.33, -72.95], ['Cape Cod', 41.7, -70.25], ['Long Island', 40.86, -72.85], ['Nantucket', 41.28, -70.05],
  ['Georges Bank', 41.4, -67.7, 1], ['Stellwagen Bank', 42.25, -70.3, 1], ['Wilkinson Basin', 42.55, -69.6, 1], ['Jordan Basin', 43.5, -67.85, 1], ['Hydrographer Canyon', 40.12, -69.06, 1], ['Bear Seamount', 39.92, -67.4, 1], ['Long Island Sound', 41.1, -72.9, 1], ['Block Canyon', 39.85, -71.3, 1]]
  .map(([name, lat, lon, sea]) => { const x = chart.X(lon), z = chart.Z(lat); return { el: label(sea ? 'sea' : 'land', name), sea, x, z, h: chart.heightAt(x, z) }; });
const diverLabel = label('diver', 'Diver, to scale'), v = new THREE.Vector3();
const project = (x, y, z) => { v.set(x, y, z).project(camera); return v.z > 1 ? null : [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
const measure = () => { for (const o of [...chart.named, ...PLACES]) o.size = [o.el.offsetWidth, o.el.offsetHeight]; };
function placeLabels() {
  const taken = [], fits = (x, y, w, h) => { for (const r of taken) if (x < r[0] + r[2] && x + w > r[0] && y < r[1] + r[3] && y + h > r[1]) return false; taken.push([x, y, w, h]); return true; };
  if (!site) { const q = [$('gauge'), document.querySelector('header'), document.querySelector('.tools'), $('drainBtn')]; for (const e of q) { const r = e.getBoundingClientRect(); taken.push([r.x, r.y, r.width, r.height]); } }
  diverLabel.classList.toggle('on', !!site);
  if (site) { const p = site.diver.position, s = project(p.x, p.y + 1.5, p.z); if (s) diverLabel.style.transform = `translate(${s[0] + 10}px,${s[1] - 34}px)`; }
  const put = (o, x, y, show, lift) => { const s = show && project(x, y, o.z), [w, h] = o.size, on = !!s && fits(s[0] - w / 2 - 3, s[1] - h - lift - 3, w + 6, h + 6); o.el.classList.toggle('on', on); if (on) o.el.style.transform = `translate(${Math.round(s[0] - w / 2)}px,${Math.round(s[1] - h - lift)}px)`; };
  const order = [...chart.named].sort((a, b) => a.pos.distanceToSquared(camera.position) - b.pos.distanceToSquared(camera.position));
  for (const n of order) put(n, n.x, n.pos.y + n.tall, !site && n.dry, 16);
  for (const p of PLACES) put(p, p.x, toY(p.h, shared.uK.value) + .3, !site && settings.places && (!p.sea || p.h > level), 0);
}

// ---------------------------------------------------------------- sea level
const GAP = .035, ticks = [];
function buildTicks() {
  $('ticks').replaceChildren(); ticks.length = 0; const add = (d, text, cls = '') => { const s = document.createElement('span'); s.className = cls; s.textContent = text; s.style.top = `${depthToGauge(d, map.deepest) * 100}%`; $('ticks').append(s); ticks.push({ d, s }); };
  const nice = settings.units === 'ft' ? [150, 700, 1500, 3000, 6000, 12000].map(f => [f / 3.28084, `${f.toLocaleString('en-US')} ft`]) : [40, 200, 500, 1000, 2000, 4000].map(m => [m, `${m.toLocaleString('en-US')} m`]);
  const marks = [[bridge('Nantucket'), 'Nantucket joins'], [bridge('Block Island'), 'Block Island joins'], [bridge('Georges Bank'), 'Georges Bank joins'], [120, 'Ice Age sea level']]; const used = [];
  for (const [d, t] of marks) { add(d, t, 'place'); used.push(depthToGauge(d, map.deepest)); }
  for (const [d, t] of nice) if (used.every(u => Math.abs(u - depthToGauge(d, map.deepest)) > GAP)) add(d, t);
}
function bridge(name) { return map.bridges.find(b => b.name === name).drop; }
const EVENTS = [[bridge('Nantucket'), "You could now walk from Boston to Nantucket and Martha's Vineyard"], [bridge('Block Island'), 'Block Island is part of the mainland'], [bridge('Georges Bank'), 'Georges Bank, 100 miles out, is dry land you could walk to'], [120, 'Around here the sea stood in the last Ice Age, about 20,000 years ago'], [200, 'The edge of the continental shelf. From here it falls away'], [map.deepest * .97, 'The abyss, more than two miles down']];
const smallDepths = chart.small.map(p => -p.h).sort((a, b) => a - b), below = d => { let a = 0, b = smallDepths.length; while (a < b) { const m = (a + b) >> 1; smallDepths[m] <= d ? a = m + 1 : b = m; } return a; };
let bared = 0;
function setGauge(next) {
  const old = level; g = Math.min(1, Math.max(0, next)); const d = gaugeToDepth(g, map.deepest); level = -d;
  shared.uLevel.value = level;
  for (const [at, text] of EVENTS) if (-old < at && d >= at && !site) toast(text);
  const n = below(d); if (n > bared && !site) sound.tick(); bared = n;
}
function drawGauge() {
  const d = -level; $('level').innerHTML = d < .5 ? '<b>Today</b><span>sea level</span>' : `<b>${say(d, settings.units)}</b><span>below today's sea level</span>`;
  $('column').style.top = $('knob').style.top = `${g * 100}%`; const st = $('staff'); st.setAttribute('aria-valuenow', Math.round(g * 100)); st.setAttribute('aria-valuetext', d < .5 ? 'Today' : `${say(d, settings.units)} lower`);
  for (const t of ticks) t.s.classList.toggle('past', d >= t.d); const up = chart.named.filter(n => n.dry).length;
  $('tally').textContent = d < .5 ? `${(chart.small.length + wrecks.length).toLocaleString('en-US')} wrecks below` : `${up} of ${wrecks.length} named ships\n${bared.toLocaleString('en-US')} smaller wrecks`;
  $('drainBtn').textContent = goal > g + .001 ? 'Stop' : goal < g - .001 ? 'Stop' : g > .98 ? 'Let the sea back in' : g > .001 ? 'Keep draining' : 'Drain the ocean';
}
function toggleDrain() { sound.wake(); sound.tap(); if (Math.abs(goal - g) > .001) goal = g; else goal = g > .98 ? 0 : 1; }
const staff = $('staff'), fromPointer = e => { const r = staff.getBoundingClientRect(); goal = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)); manual = true; };
staff.onpointerdown = e => { sound.wake(); staff.setPointerCapture(e.pointerId); fromPointer(e); staff.onpointermove = fromPointer; }; staff.onpointerup = staff.onpointercancel = () => { staff.onpointermove = null; };
$('drainBtn').onclick = toggleDrain;

// ---------------------------------------------------------------- visiting a ship
const wait = ms => new Promise(r => setTimeout(r, ms));
async function visit(i) {
  if (busy) return; busy = true; i = (i + wrecks.length) % wrecks.length; sound.wake(); sound.tap(); closePanels();
  const n = chart.named[i], w = wrecks[i];
  if (!site) { kept = { p: camera.position.clone(), t: controls.target.clone(), goal, g };
    const dir = camera.position.clone().sub(controls.target).normalize().multiplyScalar(9); if (!calm) { flyTo(n.pos.clone().add(dir), n.pos.clone(), 1.1); await wait(850); } }
  $('veil').classList.add('on'); await wait(calm ? 0 : 330); fly = null; controls.enabled = true;
  if (site) { siteScene.remove(site.group); site.dispose(); }
  site = buildSite(w, i, sites, map); current = i; siteScene.add(site.group); shared.uHaze.value = 1 / Math.max(260, w.len * 4.5); goal = 0; setGauge(0); drawGauge(); $('toast').classList.remove('on'); // the ship is met under today's sea; drain it from here
  document.body.classList.add('close'); fillCard(w); $('card').hidden = false; $('card').scrollTop = 0; frameSite(true); sound.bell(site.depth);
  $('veil').classList.remove('on'); busy = false;
}
function frameSite(jump) {
  const a = site.aim(), up = site.pose === 'end', far = (up ? Math.max(site.depth * 2.3, wrecks[current].len * 2.35) : Math.max(wrecks[current].len * (site.pose === 'afloat' ? 2.5 : 1.9), site.pose === 'afloat' ? site.depth * 3.4 : 0, 60)) * (camera.aspect < 1 ? 1.55 : 1);
  const t = a, p = a.clone().add(new THREE.Vector3(-.5, up ? .16 : site.pose === 'afloat' ? .12 : Math.min(.3, Math.max(.05, site.depth * .5 / far)), .82).normalize().multiplyScalar(far));
  camera.near = far / 400; camera.far = far * 12 + 2000; camera.updateProjectionMatrix(); limits(); if (jump) setCam([p, t]); else flyTo(p, t, 2.2);
}
function limits() { if (site) Object.assign(controls, { minDistance: 14, maxDistance: site.size * 3.2, maxPolarAngle: 1.56 }); else { Object.assign(controls, { maxPolarAngle: 1.42, minDistance: 5, maxDistance: camera.aspect < 1 ? 320 : 190 }); camera.near = .3; camera.far = 900; }
  // keep the subject clear of the ship card: beside it on a computer, above it on a phone
  if (site) phone() ? camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * .24, innerWidth, innerHeight) : camera.setViewOffset(innerWidth, innerHeight, 90, 0, innerWidth, innerHeight); else camera.clearViewOffset(); camera.updateProjectionMatrix(); }
async function leave() {
  if (!site || busy) return; busy = true; sound.tap(); $('veil').classList.add('on'); await wait(calm ? 0 : 330); fly = null; controls.enabled = true;
  siteScene.remove(site.group); site.dispose(); site = null; shared.uHaze.value = 0; current = -1; $('card').hidden = true; document.body.classList.remove('close'); limits(); setGauge(kept.g); goal = kept.g; drawGauge(); wet = level; setCam([kept.p, kept.t]);
  $('veil').classList.remove('on'); busy = false;
}
function fillCard(w) {
  const u = settings.units, d = site.depth, over = w.len - d;
  $('cName').textContent = w.name; $('cDate').textContent = w.date; $('cStory').textContent = w.story; $('cLost').textContent = w.lost; $('cLen').textContent = say(w.len, u); $('cLies').textContent = w.lies;
  $('cDepth').textContent = w.depth ? say(d, u) : `About ${say(d, u)}, from the sea floor data`;
  $('cScale').textContent = over > 0 ? `Stood on end, she would rise ${say(over, u)} above the water.` : `Stood on end, she would still be ${say(-over, u)} under.`;
  $('cNote').textContent = `${w.approx ? w.approx + '. ' : ''}The sea floor is NOAA survey data${w.approx ? ' for this spot' : ''}. The ship is a drawing from her recorded size and type.`;
  for (const b of document.querySelectorAll('[data-pose]')) b.setAttribute('aria-pressed', b.dataset.pose === site.pose);
}
for (const b of document.querySelectorAll('[data-pose]')) b.onclick = () => { sound.wake(); sound.tap(); site.setPose(b.dataset.pose); fillCard(wrecks[current]); frameSite(false); };
$('back').onclick = leave; $('prev').onclick = () => visit(current - 1); $('next').onclick = () => visit(current + 1);

// ---------------------------------------------------------------- panels
let toastTimer; function toast(text, action) { const t = $('toast'); t.textContent = text; if (action) { const b = document.createElement('button'); b.textContent = action[0]; b.onclick = () => { action[1](); t.classList.remove('on'); }; t.append(b); } t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), action ? 9000 : 4600); }
const PANELS = [['listBtn', 'list'], ['setBtn', 'settings']];
function closePanels(except) { for (const [b, p] of PANELS) if (p !== except) { $(p).hidden = true; $(b).setAttribute('aria-expanded', false); } }
for (const [b, p] of PANELS) $(b).onclick = () => { sound.wake(); sound.tap(); closePanels(p); $(p).hidden = !$(p).hidden; $(b).setAttribute('aria-expanded', !$(p).hidden); };
wrecks.map((w, i) => [w, i]).sort((a, b) => a[0].year - b[0].year).forEach(([w, i]) => { const li = document.createElement('li'), b = document.createElement('button'), y = document.createElement('span'); b.textContent = w.name; y.textContent = w.year; b.append(y); b.onclick = () => visit(i); li.append(b); $('ships').append(li); });
$('smallCount').textContent = chart.small.length.toLocaleString('en-US');

function apply(rebake) {
  document.body.classList.toggle('night', !!settings.night); chart.dots.material.uniforms.uSizeK.value = settings.dots; chart.dots.visible = settings.dots > 0; sound.setVolume(settings.volume);
  if (rebake) { shared.uK.value = BASE_K * settings.relief; chart.settle(); }
  for (const k of ['relief', 'speed', 'dots', 'volume']) $(k).value = settings[k]; $('places').checked = settings.places;
  for (const b of document.querySelectorAll('[data-set]')) b.setAttribute('aria-pressed', String(settings[b.dataset.set]) === b.dataset.val);
  buildTicks(); drawGauge(); if (site) fillCard(wrecks[current]); save();
}
for (const b of document.querySelectorAll('[data-set]')) b.onclick = () => { const k = b.dataset.set; settings[k] = k === 'night' ? +b.dataset.val : b.dataset.val; sound.wake(); k === 'night' && settings.night ? sound.horn() : sound.tap(); apply(); };
for (const k of ['speed', 'dots', 'volume']) $(k).oninput = () => { settings[k] = +$(k).value; apply(); };
$('volume').onchange = () => { sound.wake(); sound.bell(60); };
$('relief').onchange = () => { settings.relief = +$('relief').value; apply(true); };
$('places').onchange = () => { settings.places = $('places').checked; apply(); };
$('resetBtn').onclick = () => {
  sound.wake(); sound.tap(); const was = { settings, g, p: camera.position.clone(), t: controls.target.clone() }, rebake = settings.relief !== 1; closePanels();
  settings = { ...DEFAULTS }; goal = 0; setGauge(0); apply(rebake); flyTo(...home(), 1);
  toast('Everything is back to the start.', ['Undo', () => { settings = was.settings; goal = was.g; setGauge(was.g); apply(rebake); flyTo(was.p, was.t, 1); }]);
};
const welcome = $('welcome'); $('helpBtn').onclick = () => { closePanels(); welcome.showModal(); welcome.scrollTop = 0; }; for (const id of ['start', 'closeX']) $(id).onclick = () => welcome.close();
welcome.onclick = e => { if (e.target !== welcome) return; const r = welcome.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) welcome.close(); }; welcome.onclose = () => sound.wake();

// ---------------------------------------------------------------- pointing at things
function pick(x, y) {
  if (site) return null; let best = null, score = 26;
  for (const [i, n] of chart.named.entries()) { const o = n.buoy.visible ? n.buoy.position : n.pos, s = project(o.x, o.y + .2, o.z); if (s) { const d = Math.hypot(s[0] - x, s[1] - y); if (d < score) { score = d; best = { ship: i }; } } }
  if (best) return best; score = 13;
  for (const p of chart.small) { if (p.h < level || !settings.dots) continue; const s = project(p.x, toY(p.h, shared.uK.value) + .1, p.z); if (s) { const d = Math.hypot(s[0] - x, s[1] - y); if (d < score) { score = d; best = { small: p }; } } }
  return best;
}
let down = null; canvas.addEventListener('pointerdown', e => { sound.wake(); down = e.isPrimary ? [e.clientX, e.clientY, performance.now()] : null; canvas.classList.add('drag'); if (phone()) closePanels(); });
canvas.addEventListener('pointerup', e => { canvas.classList.remove('drag'); if (!down || e.button || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 7) return; const p = pick(e.clientX, e.clientY); if (p?.ship !== undefined) visit(p.ship); else if (p) { const s = p.small; toast(`Charted wreck in about ${say(-s.h, settings.units)} of water, at ${s.lat.toFixed(3)}° N, ${(-s.lon).toFixed(3)}° W`); } });
canvas.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons || performance.now() - lastTouch < 60) return; lastTouch = performance.now(); canvas.classList.toggle('point', !!pick(e.clientX, e.clientY)); });
addEventListener('keydown', e => {
  if (welcome.open || e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input')) return; const onStaff = e.target === staff;
  if (e.key === 'Escape') { if (PANELS.some(([, p]) => !$(p).hidden)) closePanels(); else leave(); }
  else if (e.key === ' ' && (e.target === $('drainBtn') || !e.target.matches?.('button'))) { e.preventDefault(); toggleDrain(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (e.target.closest?.('.panel')) return; e.preventDefault(); sound.wake(); goal = Math.min(1, Math.max(0, goal + (e.key === 'ArrowDown' ? .015 : -.015))); manual = true; }
  else if (onStaff && (e.key === 'Home' || e.key === 'End')) { goal = e.key === 'End' ? 1 : 0; manual = true; }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const s = e.key === 'ArrowRight' ? 1 : -1; visit(current < 0 ? (s > 0 ? 0 : -1) : current + s); }
});
$('drainBtn').addEventListener('keyup', e => { if (e.key === ' ') e.preventDefault(); }); // the keydown above already did it

// ---------------------------------------------------------------- frame loop
function resize() { const r = Math.min(devicePixelRatio, 1.75); renderer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); limits(); measure(); }
const day = new THREE.Color(0xa9bcbd), dark = new THREE.Color(0x0d1a24), sky = new THREE.Color(); let last = performance.now(), time = 0, frames = 0, shown = -1;
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; time += dt; shared.uTime.value = calm ? 0 : time; frames++;
  if (g !== goal) { // a pulled plug runs at a steady pace; a hand on the gauge is followed closely
    const gap = goal - g, step = manual ? gap * (1 - Math.exp(-dt * 14)) : Math.sign(gap) * Math.min(Math.abs(gap), dt / (gap > 0 ? 26 : 9) * settings.speed * (site ? 1.6 : 1));
    setGauge(Math.abs(gap) < 1e-4 ? goal : g + step); if (g === goal) manual = false; flow += (Math.min(1, Math.abs(step) / dt * 14) - flow) * .1; drawGauge();
  } else flow *= .93;
  wet = level > wet ? level : wet + (level - wet) * (1 - Math.exp(-dt * .55)); shared.uWet.value = wet;
  shared.uNight.value += (settings.night - shared.uNight.value) * Math.min(1, dt * 3);
  if (fly) { fly.k = Math.min(1, fly.k + dt / fly.seconds); const e = fly.k ** 2 * (3 - 2 * fly.k); camera.position.lerpVectors(fly.p0, fly.p, e); controls.target.lerpVectors(fly.t0, fly.t, e); camera.lookAt(controls.target); if (fly.k === 1) { const f = fly; fly = null; controls.enabled = true; f.then?.(); } }
  else {
    controls.update(); const t = controls.target, w = site ? site.size / 2 : chart.SX / 2, d = site ? site.size / 2 : chart.SZ / 2, x = Math.min(w, Math.max(-w, t.x)) - t.x, z = Math.min(d, Math.max(-d, t.z)) - t.z; if (x || z) { t.x += x; t.z += z; camera.position.x += x; camera.position.z += z; }
    if (site) { const lo = site.rest + 1.5; if (camera.position.y < lo) camera.position.y = lo; }
    else { const p = camera.position; if (Math.abs(p.x) < chart.SX / 2 && Math.abs(p.z) < chart.SZ / 2) { const lo = Math.max(chart.yAt(p.x, p.z), toY(level, shared.uK.value)) + .9; if (p.y < lo) p.y = lo; } }
  }
  if (site) site.update(dt, time, level, () => sound.thud()); else {
    chart.update(calm ? 0 : time, level);
    const up = chart.named.reduce((s, n) => s + n.dry, 0); if (up !== shown) { shown = up; drawGauge(); }
    for (const n of chart.named) { if (n.dry && !n.was) { n.up = 0; if (goal > g || manual) sound.bell(n.w.depth ?? 18); } n.was = n.dry; n.up = Math.min(1, n.up + dt * 2.2); const k = calm || n.up >= 1 ? 1 : 1 + Math.sin(n.up * 9) * (1 - n.up) * .35; n.ship.scale.setScalar(n.size * k); }
  }
  sound.ambience(1 - g ** .6, flow, document.hidden); camera.updateMatrixWorld(); placeLabels();
  sky.lerpColors(day, dark, shared.uNight.value); renderer.setClearColor(sky); renderer.render(site ? siteScene : mapScene, camera); requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => sound.ambience(1 - g, 0, document.hidden));
addEventListener('resize', resize); await document.fonts.ready; resize(); apply(); setCam(home()); welcome.showModal(); welcome.scrollTop = 0; requestAnimationFrame(frame);
if (import.meta.env.DEV) window.dev = { visit, leave, setGauge: x => { goal = x; setGauge(x); wet = level; drawGauge(); }, camera, controls, chart, renderer, get site() { return site; }, get frames() { return frames; }, settings: () => settings, apply };
