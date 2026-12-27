// Ships built from their recorded length and beam, in meters: x runs aft to bow, y up from the keel.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, outline } from './ink.js';

const INK = 0x24414f, BLACK = 0x26292c, WHITE = 0xf4f1e6, RED = 0xb8392b, BUFF = 0xd9a94e, DECK = 0xc79b62, WOOD = 0x7a5236,
  GRAY = 0x8b999c, SAIL = 0xf7f1dd, MAST = 0x9a7446, BOOT = 0x8e3a2c;

/** Hull skin between two points along the length (0 stern, 1 bow), closed at the ends so a break shows. */
function hull(L, B, D, { a = 0, b = 1, color = INK, sheer = .18, full = .42, blunt = .3, rake = .05 } = {}) {
  const NS = 26, NU = 7, pos = [], col = [], idx = [], base = new THREE.Color(color), boot = new THREE.Color(BOOT), deck = new THREE.Color(DECK);
  const half = t => B / 2 * Math.max(.015, (1 - Math.max(0, (t - .62) / .38) ** 2.1) * (1 - (1 - blunt) * Math.max(0, (.2 - t) / .2) ** 2));
  const top = t => D * (1 + sheer * (2 * t - 1) ** 2);
  const point = (t, u, s) => [(t - .5) * L + rake * L * (t > .8 ? (t - .8) / .2 : t < .12 ? -(.12 - t) / .12 * .6 : 0) * u, top(t) * u, s * half(t) * Math.min(1, u ** full + .001)];
  const quad = (p, q, r, s, c) => { const i = pos.length / 3; pos.push(...p, ...q, ...r, ...s); for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  for (let i = 0; i < NS; i++) {
    const t = a + (b - a) * i / NS, t2 = a + (b - a) * (i + 1) / NS;
    for (const s of [1, -1]) for (let j = 0; j < NU; j++) {
      const u = j / NU, v = (j + 1) / NU;
      quad(point(t, u, s), point(t2, u, s), point(t2, v, s), point(t, v, s), v < .4 ? boot : base);
    }
    quad(point(t, .97, 1), point(t2, .97, 1), point(t2, .97, -1), point(t, .97, -1), deck);
  }
  for (const t of [a, b]) for (let j = 0; j < NU; j++) quad(point(t, j / NU, 1), point(t, (j + 1) / NU, 1), point(t, (j + 1) / NU, -1), point(t, j / NU, -1), base);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); const flat = g.toNonIndexed(); flat.computeVertexNormals(); return flat;
}

function tint(g, color) {
  g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); g.computeVertexNormals(); return g;
}

/** Everything above the hull, as { x, geo, fragile }. Fragile parts are gone on a wreck. */
function fittings(w, L, B, D) {
  const parts = [], add = (x, geo, color, fragile) => parts.push({ x, geo: tint(geo, color), fragile });
  const box = (x, y, l, h, b, color, fragile = false, z = 0) => add(x, new THREE.BoxGeometry(l, h, b).translate(x, y + h / 2, z), color, fragile);
  const tube = (x, y, r, h, color, fragile = true, z = 0, tilt = 0) => add(x, new THREE.CylinderGeometry(r, r, h, 12).translate(0, h / 2, 0).rotateZ(tilt).translate(x, y, z), color, fragile);
  const bar = (x, y, len, angle, r, color = MAST) => add(x, new THREE.CylinderGeometry(r, r, len, 6).translate(0, len / 2, 0).rotateZ(angle).translate(x, y, 0), color, true);
  const sheet = (pts, color = SAIL) => { // a flat paper sail through four points
    const g = new THREE.BufferGeometry(), [p, q, r, s] = pts; g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...q, ...r, ...p, ...r, ...s], 3)); add(p[0], g, color, true);
  };
  const y = D * .97;
  ({
    liner() {
      const old = w.year < 1920;
      box(-.02 * L, y, .62 * L, D * .22, B * .94, WHITE); box(-.02 * L, y + D * .22, .5 * L, D * .2, B * .86, WHITE);
      box(0, y + D * .42, .38 * L, D * .18, B * .72, WHITE, true); box(.17 * L, y + D * .6, .05 * L, D * .16, B * .8, WHITE, true);
      tube(-.03 * L, y + D * .5, B * (old ? .13 : .22), D * (old ? 1.1 : .75), old ? BUFF : RED, true, 0, .06);
      for (let i = -4; i < 5; i++) for (const s of [1, -1]) box(i * .04 * L, y + D * .43, .024 * L, D * .09, B * .07, BUFF, true, s * B * .4);
      for (const m of old ? [-.36, -.2, .22, .37] : [-.3, .34]) tube(m * L, y, L * .0028, D * 1.9, MAST, true, 0, .04);
    },
    steamer() {
      box(-.03 * L, y, .55 * L, D * .3, B * .8, WHITE); box(.12 * L, y + D * .3, .12 * L, D * .22, B * .6, WHITE, true);
      tube(-.02 * L, y + D * .3, B * .12, D * 1.1, BLACK, true, 0, .06); for (const m of [-.3, .3]) tube(m * L, y, L * .004, D * 2.6, MAST, true, 0, .05);
    },
    sidewheel() {
      box(-.03 * L, y, .8 * L, D * .5, B * 1.02, WHITE); box(-.03 * L, y + D * .5, .72 * L, D * .42, B * .95, WHITE, true);
      box(.27 * L, y + D * .92, .06 * L, D * .4, B * .4, WHITE, true);
      for (const s of [1, -1]) {
        add(0, new THREE.CylinderGeometry(L * .062, L * .062, B * .2, 20).rotateX(Math.PI / 2).translate(0, D * .85, s * B * .6), BUFF, false);
        tube(.06 * L, y + D * .5, B * .06, D * 1.7, BLACK, true, s * B * .24);
      }
      for (const s of [1, -1]) bar(-.04 * L + s * .025 * L, y + D * .9, D * 1.0, s * .3, B * .025, INK);
      box(-.04 * L, y + D * 1.85, .11 * L, D * .14, B * .05, INK, true);
    },
    lightship() {
      box(-.05 * L, y, .4 * L, D * .3, B * .6, WHITE); tube(-.06 * L, y + D * .3, B * .12, D * .75, BUFF);
      for (const m of [-.24, .26]) { tube(m * L, y, L * .009, D * 2.7, MAST); tube(m * L, y + D * 2.2, L * .03, D * .35, WHITE); }
    },
    freighter() {
      box(.0, y, .17 * L, D * .5, B * .85, WHITE); box(.03 * L, y + D * .5, .07 * L, D * .3, B * .9, WHITE, true); box(-.44 * L, y, .09 * L, D * .25, B * .6, WHITE);
      tube(-.04 * L, y + D * .45, B * .13, D * .95, BLACK); for (const h of [-.32, -.2, .18, .3]) box(h * L, y, .075 * L, D * .08, B * .5, GRAY);
      for (const m of [-.26, .25]) { tube(m * L, y, L * .0045, D * 1.9, MAST); for (const s of [1, -1]) bar(m * L, y + D * .3, D * 1.4, s * .75, L * .0025); }
    },
    tanker() {
      box(-.38 * L, y, .16 * L, D * .5, B * .82, WHITE); tube(-.4 * L, y + D * .5, B * .13, D * .85, BLACK); box(.12 * L, y, .07 * L, D * .6, B * .8, WHITE); box(.12 * L, y + D * .6, .045 * L, D * .22, B * .9, WHITE, true);
      box(-.12 * L, y + D * .22, .42 * L, D * .05, B * .09, GRAY); for (let i = 0; i < 7; i++) box((-.27 + i * .1) * L, y, .02 * L, D * .1, B * .2, GRAY);
      for (const m of [.2, -.18]) tube(m * L, y, L * .004, D * 1.6, MAST);
    },
    patrol() {
      box(.03 * L, y, .3 * L, D * .5, B * .6, GRAY); box(.13 * L, y + D * .5, .08 * L, D * .45, B * .55, GRAY, true); tube(-.02 * L, y + D * .5, B * .13, D * .9, GRAY);
      tube(.08 * L, y, L * .004, D * 3.2, MAST); box(.31 * L, y, .03 * L, D * .25, B * .2, INK); bar(.31 * L, y + D * .25, .07 * L, -1.45, L * .003, INK);
    },
    tug() {
      box(.06 * L, y, .4 * L, D * .5, B * .55, WHITE); box(.14 * L, y + D * .5, .17 * L, D * .5, B * .45, BUFF); tube(-.04 * L, y + D * .5, B * .1, D * .7, RED); tube(.05 * L, y + D * .9, L * .008, D * 1.2, MAST);
    },
    schooner() {
      const n = w.masts, H = L * (n > 4 ? .36 : .42), gap = .8 / n; bar(.47 * L, y + D * .2, L * .17, -1.25, L * .004); box(-.38 * L, y, .13 * L, D * .18, B * .6, WHITE);
      for (let i = 0; i < n; i++) {
        const x = (.36 - i * gap) * L, w2 = gap * L * .86; tube(x, y, L * .0055, H, MAST);
        sheet([[x, y + D * .35, .1], [x - w2, y + D * .4, B * .16], [x - w2 * .82, y + H * .74, B * .14], [x, y + H * .62, .1]]);
        sheet([[x, y + H * .64, .1], [x - w2 * .8, y + H * .76, B * .14], [x - w2 * .1, y + H * .97, .1], [x, y + H * .97, .1]]);
      }
      for (const k of [0, 1]) sheet([[(.41 + k * .06) * L, y + D * .5, 0], [(.48 + k * .1) * L, y + D * .6, 0], [.37 * L, y + H * .8, 0], [.37 * L, y + H * .78, 0]]);
    },
    galley() {
      const H = L * .85; bar(.45 * L, y + D * .3, L * .24, -1.0, L * .008); box(-.38 * L, y, .2 * L, D * .4, B * .8, BUFF);
      [.27, -.02, -.3].forEach((m, i) => {
        const h = H * [.9, 1, .75][i]; tube(m * L, y, L * .011, h, MAST);
        [[.22, .5, .42], [.53, .75, .34], [.78, .93, .25]].forEach(([a, b, s]) => sheet([[m * L + 1, y + h * a, -s * L * .5], [m * L + 1, y + h * a, s * L * .5], [m * L + .6, y + h * b, s * L * .42], [m * L + .6, y + h * b, -s * L * .42]]));
      });
    },
    submarine() {
      box(0, D * .92, .82 * L, D * .1, B * .5, INK); add(.04 * L, new THREE.CylinderGeometry(B * .3, B * .36, D * .75, 14).scale(2.1, 1, 1).translate(.04 * L, D * 1.36, 0), GRAY, false);
      tube(.05 * L, D * 1.7, B * .035, D * .7, INK, false); box(.2 * L, D, .02 * L, D * .22, B * .15, INK); bar(.2 * L, D * 1.2, .06 * L, -1.5, L * .002, INK);
      box(-.46 * L, D * .25, .05 * L, D * .85, B * .05, INK); box(-.44 * L, D * .45, .05 * L, D * .06, B * .9, INK);
    },
  })[w.kind]();
  return parts;
}

const HULLS = {
  liner: [.072, w => ({ color: w.year < 1920 ? WHITE : BLACK })], steamer: [.105, () => ({ color: BLACK })], sidewheel: [.058, () => ({ color: WHITE, sheer: .5 })],
  lightship: [.13, () => ({ color: RED, sheer: .35, blunt: .4 })], freighter: [.085, () => ({ color: BLACK, blunt: .45 })], tanker: [.075, () => ({ color: BOOT, blunt: .5 })],
  patrol: [.07, () => ({ color: GRAY })], tug: [.17, () => ({ color: BLACK, sheer: .4, blunt: .6 })], schooner: [.075, () => ({ color: w => w, sheer: .4 })],
  galley: [.16, () => ({ color: WOOD, sheer: .45, blunt: .65 })], submarine: [.085, () => ({})],
};
export const hullDepth = w => HULLS[w.kind][0] * w.len;

/** One solid piece of the ship between a and b along its length. */
function piece(w, { a = 0, b = 1, wreck = false, bare = false, mat }) {
  const L = w.len, B = w.beam, D = hullDepth(w), style = HULLS[w.kind][1](w);
  if (w.kind === 'schooner') style.color = w.pair ? WHITE : BLACK;
  let skin;
  if (w.kind === 'submarine') {
    skin = tint(new THREE.CapsuleGeometry(D / 2, L - D, 6, 18, 24).rotateZ(Math.PI / 2).scale(1, 1, B / D * .8).translate(0, D / 2, 0), GRAY);
    const p = skin.attributes.position; for (let i = 0; i < p.count; i++) { const t = Math.abs(p.getX(i)) / (L / 2), k = Math.sqrt(Math.max(.03, 1 - t ** 3)); p.setZ(i, p.getZ(i) * k); p.setY(i, D / 2 + (p.getY(i) - D / 2) * k); }
    skin.computeVertexNormals();
  } else skin = hull(L, B, D, { ...style, a, b });
  const parts = fittings(w, L, B, D).filter(p => { const t = p.x / L + .5; return t >= a - .02 && t <= b + .02 && !(wreck && p.fragile) && !bare; });
  const geo = mergeGeometries([skin, ...parts.map(p => p.geo)].map(g => { const c = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) c.setAttribute(k, g.attributes[k]); return c; }));
  const g = new THREE.Group(); g.add(new THREE.Mesh(geo, mat), new THREE.LineSegments(new THREE.EdgesGeometry(geo, 32), outline));
  g.userData = { D, L };
  return g;
}

function barge(mat, wreck) {
  const geo = tint(new THREE.BoxGeometry(44, 4.5, 13.7).translate(0, 2.25, 0), wreck ? BOOT : GRAY), g = new THREE.Group();
  g.add(new THREE.Mesh(geo, mat), new THREE.LineSegments(new THREE.EdgesGeometry(geo), outline)); return g;
}

/** The ship whole, as she was. */
const glazed = w => ['liner', 'steamer', 'sidewheel', 'freighter', 'tanker'].includes(w.kind);
export function afloat(w) {
  const mat = paint(0, glazed(w)), g = new THREE.Group(); g.add(piece(w, { mat }));
  if (w.barge) { const b = barge(mat); b.position.set(-52, 0, 0); g.add(b); }
  if (w.pair) { const b = piece({ ...w, masts: 5 }, { mat }); b.position.set(-w.len * .3, 0, -w.beam * 3); g.add(b); } // the Palmer had four masts, the Crary five
  return g;
}

/** The ship as divers and sonar describe her. Only the pose and what is missing follow the record; the damage is drawn. */
export function sunken(w) {
  const mat = paint(1, glazed(w)), D = hullDepth(w), L = w.len, B = w.beam, g = new THREE.Group();
  const put = (opts, { x = 0, y = 0, z = 0, heel = 0, trim = 0, turn = 0 } = {}) => {
    const p = piece(w, { wreck: true, mat, ...opts }), a = new THREE.Group();
    p.rotation.x = heel; p.rotation.z = trim; const box = new THREE.Box3().setFromObject(p); p.position.y = -box.min.y; // rest on the seabed
    a.add(p); a.position.set(x, y, z); a.rotation.y = turn; g.add(a); return a;
  };
  ({
    upright() { put({}, { heel: .12, y: -D * .15 }); if (w.pair) put({}, { z: B * 1.25, heel: -.1, turn: .1, y: -D * .12 }); },
    side() { put({}, { heel: 1.35, y: -B * .16 }); },
    capsized() { put({}, { heel: Math.PI * .97, y: -D * .2 }); },
    slope() { put({}, { heel: .16, trim: .055, y: -D * .2 }); },
    buried() { put({ bare: true }, { heel: .3, y: -D * 1.25 }); const e = piece({ ...w, kind: 'tug', len: L * .16, beam: B * .5, depth: 1 }, { wreck: true, bare: true, mat }); e.position.set(-L * .2, -D * .1, B * .3); e.rotation.set(.5, .8, .1); g.add(e); },
    broken2() { put({ b: .5 }, { heel: .2, turn: .14, x: -L * .03, y: -D * .2 }); put({ a: .5 }, { heel: -.45, turn: -.35, x: L * .07, z: B * .9, y: -D * .25 }); },
    broken3() { put({ b: .36 }, { heel: .3, turn: .3, z: B, y: -D * .25 }); put({ a: .36, b: .68, bare: true }, { heel: -.2, y: -D * .35 }); put({ a: .68 }, { heel: .8, turn: -.5, x: L * .06, z: -B * .9, y: -D * .2 }); },
    ruin() { put({ b: .42, bare: true }, { heel: .35, turn: .12, y: -D * .45 }); put({ a: .46, b: .74, bare: true }, { heel: -.5, turn: -.1, z: B * .3, y: -D * .5 }); put({ a: .74 }, { heel: .9, turn: .35, x: L * .04, z: B * .5, y: -D * .35 }); },
    capsizedbow() { put({ a: .16 }, { heel: Math.PI * .98, y: -D * .2 }); put({ b: .15 }, { heel: .1, x: -L * .12, z: B * 1.7, turn: .7, y: -D * .15 }); },
    sternhalf() { put({ b: .56 }, { heel: .07, y: -D * .15, x: L * .2 }); },
  })[w.state]();
  { // wreckage around her: plates, timbers and a fallen mast, scattered the same way every time
    let s = w.year; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, bits = [], spread = w.state === 'upright' ? .8 : 1.5;
    for (let i = 0; i < 46; i++) { const l = (.8 + rnd() ** 3 * 9) * Math.min(1.6, L / 70), side = rnd() < .5 ? -1 : 1, x = (rnd() - .5) * L * 1.1, z = side * B * (.5 + rnd() * spread);
      bits.push(tint(new THREE.BoxGeometry(l, .25 + rnd() * .5, .3 + rnd() * l * .4).rotateZ((rnd() - .5) * .5).rotateY(rnd() * 3).translate(x, .15, z), [INK, WOOD, BOOT, GRAY][i & 3])); }
    if (w.kind !== 'submarine') for (const k of [-1, 1]) bits.push(tint(new THREE.CylinderGeometry(L * .004, L * .005, L * .3, 7).rotateZ(Math.PI / 2).rotateY(.5 * k).translate(k * L * .2, L * .005, k * B * .95), MAST));
    const geo = mergeGeometries(bits); g.add(new THREE.Mesh(geo, mat), new THREE.LineSegments(new THREE.EdgesGeometry(geo, 32), outline));
  }
  if (w.barge) { const b = barge(mat, true); b.position.set(-50, -.8, 9); b.rotation.set(.05, .25, 0); g.add(b); }
  return g;
}
