import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { toY, gaugeToDepth, depthToGauge, unpack, sample, say } from '../src/sea.js';

const map = JSON.parse(readFileSync(new URL('../public/data/map.json', import.meta.url)));
const wrecks = JSON.parse(readFileSync(new URL('../src/wrecks.json', import.meta.url)));
const read = f => gunzipSync(readFileSync(new URL(`../public/data/${f}`, import.meta.url)));
const floor = unpack(read('seafloor.bin'), map.cols, map.rows, map.step);
const at = (lat, lon) => sample(floor, map.cols, map.rows, (lon - map.west) * 240 - .5, (map.north - lat) * 240 - .5);

test('height in the model always rises with elevation and is 0 at sea level', () => {
  let last = -Infinity;
  for (let h = -4300; h < 1900; h += 7) { const y = toY(h); assert.ok(y > last); last = y; }
  assert.equal(toY(0), 0);
});
test('gauge and depth undo each other', () => {
  for (const d of [0, 5, 40, 100, 1000, map.deepest])
    assert.ok(Math.abs(gaugeToDepth(depthToGauge(d, map.deepest), map.deepest) - d) < 1e-6 * (1 + d));
});
test('seafloor decodes to the places we know', () => {
  assert.ok(Math.abs(Math.min(...[0, 1].map(() => floor.reduce((a, b) => Math.min(a, b)))) + map.deepest) < 1);
  assert.ok(at(44.27, -71.3) > 1200, 'White Mountains are high');
  assert.ok(at(39.8, -67.0) < -2000, 'south of the shelf is deep');
  assert.ok(at(42.1, -71.5) > 0, 'Massachusetts is dry');
});
test('every wreck is on the map, under water, near its reported depth', () => {
  assert.equal(new Set(wrecks.map(w => w.id)).size, wrecks.length);
  for (const w of wrecks) {
    assert.ok(w.lon > map.west && w.lon < map.east && w.lat > map.south && w.lat < map.north, w.id);
    const d = -at(w.lat, w.lon);
    assert.ok(d > 2, `${w.id} is on land`);
    if (w.depth) assert.ok(Math.abs(d - w.depth) < 16, `${w.id}: reported ${w.depth}, grid ${d}`);
    for (const k of ['name', 'kind', 'date', 'len', 'beam', 'lost', 'state', 'lies', 'story']) assert.ok(w[k], `${w.id} ${k}`);
  }
});
test('withheld positions say so', () => {
  for (const id of ['portland', 'palmer-crary', 'u-550']) assert.match(wrecks.find(w => w.id === id).approx, /not shown|private/);
});
test('wreck patches decode, centered on the wreck', () => {
  const n = map.siteN, s = unpack(read('sites.bin'), n, n * wrecks.length, map.siteStep);
  wrecks.forEach((w, i) => assert.ok(Math.abs(sample(s, n, n, 64, 64, i * n * n)) < .1, w.id));
});
test('land bridges appear in order, and units read well', () => {
  const d = map.bridges.map(b => b.drop);
  assert.deepEqual(d, [...d].sort((a, b) => a - b));
  assert.equal(say(100, 'ft'), '328 ft'); assert.equal(say(1234, 'm'), '1,234 m');
});
