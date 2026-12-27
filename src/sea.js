// Pure math shared by the scene, the gauge and the tests. Elevations are meters, negative below today's sea level.
const P = 0.55, C = 6, C0 = C ** P;
export const BASE_K = 0.1456, LAND = 0.42;

/** Elevation to height in the model. Depths are squeezed so a 40 m wreck and a 4,000 m canyon both show. */
export const toY = (h, k = BASE_K) => h < 0 ? -k * ((C - h) ** P - C0) : k * LAND * ((C + h) ** P - C0);

export const glslToY = `
uniform float uK;
float toY(float h){ return h < 0. ? -uK*(pow(${C}.-h,${P})-${C0.toFixed(6)}) : uK*${LAND}*(pow(${C}.+h,${P})-${C0.toFixed(6)}); }`;

/** The gauge runs 0 (today) to 1 (bone dry), roughly logarithmic: most wrecks lie in the first hundred meters. */
const A = 12;
export const gaugeToDepth = (g, deepest) => A * (Math.exp(g * Math.log(1 + deepest / A)) - 1);
export const depthToGauge = (d, deepest) => Math.log(1 + d / A) / Math.log(1 + deepest / A);

/** Undo pack() in tools/build_data.py: byte planes of 2D differences back to meters. */
export function unpack(bytes, cols, rows, step) {
  const n = cols * rows, q = new Int16Array(n), out = new Float32Array(n);
  if (bytes.length !== n * 2) throw new Error(`Seafloor data is ${bytes.length} bytes, expected ${n * 2}`);
  for (let r = 0, i = 0; r < rows; r++) {
    let run = 0;
    for (let c = 0; c < cols; c++, i++) {
      run += bytes[i] | (bytes[n + i] << 8);
      q[i] = run + (r ? q[i - cols] : 0);
      out[i] = q[i] * step;
    }
  }
  return out;
}

/** Bilinear sample at fractional column and row, clamped to the edges. */
export function sample(a, cols, rows, x, y, offset = 0) {
  x = Math.min(cols - 1, Math.max(0, x)); y = Math.min(rows - 1, Math.max(0, y));
  const c = Math.min(cols - 2, x | 0), r = Math.min(rows - 2, y | 0), u = x - c, v = y - r, i = offset + r * cols + c;
  return (a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (a[i + cols] * (1 - u) + a[i + cols + 1] * u) * v;
}

export const feet = m => Math.round(m * 3.28084);
export const say = (m, units) => units === 'ft' ? `${feet(m).toLocaleString('en-US')} ft` : `${Math.round(m).toLocaleString('en-US')} m`;
