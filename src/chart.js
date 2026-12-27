// The big map: a paper chart pressed into relief, a slab of sea on top, and every wreck on the floor.
import * as THREE from 'three';
import { sample, toY, glslToY, BASE_K } from './sea.js';
import { shared, noise, nightfall } from './ink.js';
import { sunken, hullDepth } from './ships.js';

const KX = 100 / 7.8, KZ = KX / Math.cos(42.1 * Math.PI / 180), PER = 240, FLOOR = -17.5;
const LIGHTS = [[41.071, -71.857], [41.153, -71.552], [41.348, -70.835], [41.284, -69.966], [42.04, -70.062], [42.062, -70.243], [42.328, -70.89], [42.637, -70.575],
  [43.623, -70.208], [43.121, -70.476], [43.765, -69.316], [43.783, -68.855], [41.39, -70.049], [41.361, -71.481]];

const elevation = `uniform sampler2D uH; varying vec2 vUv; varying vec3 vW;
float ground(vec2 uv){ return texture2D(uH,uv).r; }`;

export function buildChart(map, floor, wrecks, { coarse = false } = {}) {
  const { cols, rows, west, north, deepest } = map, SX = (map.east - west) * KX, SZ = (north - map.south) * KZ, g = new THREE.Group();
  const X = lon => (lon - west) * KX - SX / 2, Z = lat => (north - lat) * KZ - SZ / 2;
  const heightAt = (x, z) => sample(floor, cols, rows, (x / SX + .5) * cols - .5, (z / SZ + .5) * rows - .5);

  const half = new Uint16Array(floor.length); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(floor[i]);
  const uH = { value: new THREE.DataTexture(half, cols, rows, THREE.RedFormat, THREE.HalfFloatType) };
  Object.assign(uH.value, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
  const light = new Uint8Array(cols * rows * 4), uL = { value: new THREE.DataTexture(light, cols, rows) };
  Object.assign(uL.value, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

  /** Slope, cast shadow and hollows, worked out once per relief setting so the frame loop stays cheap. */
  function bakeLight() {
    const k = shared.uK.value, y = new Float32Array(floor.length), cx = SX / cols, cz = SZ / rows;
    for (let i = 0; i < y.length; i++) y[i] = toY(floor[i], k);
    const R = 14, blur = new Float32Array(y.length), tmp = new Float32Array(y.length); // box blur, for hollows
    for (let r = 0; r < rows; r++) { let s = 0; const o = r * cols; for (let c = -R; c <= R; c++) s += y[o + Math.max(0, c)]; for (let c = 0; c < cols; c++) { tmp[o + c] = s / (2 * R + 1); s += y[o + Math.min(cols - 1, c + R + 1)] - y[o + Math.max(0, c - R)]; } }
    for (let c = 0; c < cols; c++) { let s = 0; for (let r = -R; r <= R; r++) s += tmp[Math.min(rows - 1, Math.max(0, r)) * cols + c]; for (let r = 0; r < rows; r++) { blur[r * cols + c] = s / (2 * R + 1); s += tmp[Math.min(rows - 1, r + R + 1) * cols + c] - tmp[Math.max(0, r - R) * cols + c]; } }
    const dx = -.82, dz = -.57, rise = .5 * cx; // sun low in the northwest, the mapmaker's convention
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
      const sx = (y[r * cols + Math.min(cols - 1, c + 1)] - y[r * cols + Math.max(0, c - 1)]) / (2 * cx), sz = (y[Math.min(rows - 1, r + 1) * cols + c] - y[Math.max(0, r - 1) * cols + c]) / (2 * cz), n = 1 / Math.hypot(sx, 1, sz);
      let shade = 0;
      for (let s = 2, a = 0; a < 16; a++, s *= 1.26) {
        const q = Math.round(c + dx * s), p = Math.round(r + dz * s); if (q < 0 || p < 0) break;
        shade = Math.max(shade, (y[p * cols + q] - y[i] - s * rise) / (.12 + s * .012));
      }
      light[i * 4] = 127.5 - sx * n * 127; light[i * 4 + 1] = 127.5 - sz * n * 127;
      light[i * 4 + 2] = 255 * (1 - Math.min(1, shade)); light[i * 4 + 3] = Math.max(0, Math.min(255, 190 + (y[i] - blur[i]) * 260 / (k / BASE_K)));
    }
    uL.value.needsUpdate = true;
  }

  // ---- land and seabed
  const mx = coarse ? 520 : 936, mz = coarse ? 334 : 600, plane = new THREE.PlaneGeometry(SX, SZ, mx, mz).rotateX(-Math.PI / 2);
  plane.deleteAttribute('normal'); plane.attributes.uv.array.forEach((v, i, a) => { if (i & 1) a[i] = 1 - v; });
  const vert = `${elevation} ${glslToY} void main(){ vUv=uv; vec3 p=position; p.y=toY(ground(uv)); vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
  const terrain = new THREE.Mesh(plane, new THREE.ShaderMaterial({
    uniforms: { ...shared, uH, uL, uSize: { value: new THREE.Vector2(SX, SZ) }, uDeg: { value: new THREE.Vector4(west, north, map.east, map.south) } }, vertexShader: vert,
    fragmentShader: `${elevation} uniform sampler2D uL; uniform vec2 uSize; uniform vec4 uDeg; uniform float uLevel,uWet; ${noise} ${nightfall}
      vec3 seabed(float d){
        vec3 c=mix(vec3(.60,.81,.88),vec3(.80,.90,.90),smoothstep(3.,28.,d));
        c=mix(c,vec3(.965,.95,.89),smoothstep(28.,75.,d)); c=mix(c,vec3(.93,.87,.78),smoothstep(110.,260.,d));
        c=mix(c,vec3(.74,.67,.70),smoothstep(260.,1100.,d)); return mix(c,vec3(.40,.41,.55),smoothstep(1100.,3600.,d)); }
      float line(float h,float at,float w){ float f=max(fwidth(h),1e-4); return 1.-smoothstep(w,w+1.,abs(h-at)/f); }
      void main(){
        float h=ground(vUv),d=-h; vec4 L=texture2D(uL,vUv); vec2 s=(L.xy*2.-1.); vec3 n=vec3(s.x,sqrt(max(.02,1.-dot(s,s))),s.y); if(h>0.) n=normalize(vec3(n.x*.5,n.y,n.z*.5));
        float grain=fbm(vW.xz*5.5), fib=vnoise(vW.xz*vec2(38.,9.));
        vec3 c= h>0. ? mix(vec3(.90,.83,.66),vec3(.71,.62,.49),smoothstep(40.,800.,h)) : seabed(d);
        if(h>0.) c=mix(c,vec3(.72,.78,.55),(1.-smoothstep(1.,5.,h))*.7);
        c*=.965+.05*grain+.02*fib;
        float ln=0.; // contour lines, printed heavier at the round numbers
        ln=max(ln,line(d,10.,.0)*.35); ln=max(ln,line(d,20.,.0)*.45); ln=max(ln,line(d,50.,.3)*.7); ln=max(ln,line(d,100.,.3)*.7); ln=max(ln,line(d,200.,.5)*.8);
        float steps=d>200.? 250. : 1e6; float q=mod(d,steps); q=min(q,steps-q); if(d>240.) ln=max(ln,(1.-smoothstep(.2,1.2,q/max(fwidth(d),1e-4)))*.34*(1.-smoothstep(12.,60.,fwidth(d))));
        c=mix(c,vec3(.16,.36,.50),ln); c=mix(c,vec3(.20,.18,.14),line(h,0.,.6)*.85);
        float lit=dot(n,normalize(vec3(-.62,.62,-.44))), shade=mix(.52,1.13,smoothstep(-.05,.98,lit));
        shade*=mix(h>0.?.82:.62,1.,L.z)*mix(h>0.?.9:.78,1.06,L.w); c*=mix(vec3(.80,.86,1.),vec3(1.02,1.,.96),clamp(shade,0.,1.))*shade;
        float wet=step(h,uWet)*step(uLevel,h)*smoothstep(uWet+.01,uLevel,h); // just uncovered, still dark and shining
        c=mix(c,c*vec3(.56,.66,.70),wet*.85); c+=wet*.16*pow(max(0.,dot(n,normalize(vec3(-.3,.8,.35)))),30.);
        vec2 deg=vec2(mix(uDeg.x,uDeg.z,vUv.x),mix(uDeg.y,uDeg.w,vUv.y)), gd=abs(fract(deg+.5)-.5)/fwidth(deg);
        c=mix(c,vec3(.69,.14,.42),(1.-smoothstep(.2,1.1,min(gd.x,gd.y)))*.22);
        vec2 e=min(vUv,1.-vUv)*uSize; float ed=min(e.x,e.y); // the chart's scale border: half-degree bars
        float aa=fwidth(ed), t=e.x<e.y? deg.y : deg.x, bar=step(.5,fract(t)); vec3 edge=mix(vec3(.96,.95,.90),vec3(.13,.20,.25),bar); edge=mix(edge,vec3(.13,.20,.25),smoothstep(.72-aa,.72,ed)); c=mix(c,edge,1.-smoothstep(.8-aa,.8+aa,ed));
        gl_FragColor=vec4(nightfall(c),1.);
      }`,
  }));
  terrain.frustumCulled = false; g.add(terrain);

  // ---- the sea
  const water = new THREE.Mesh(new THREE.PlaneGeometry(SX, SZ).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...shared, uH },
    vertexShader: `${elevation} ${glslToY} uniform float uLevel; void main(){ vUv=vec2(uv.x,1.-uv.y); vec3 p=position; p.y=toY(uLevel); vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `${elevation} uniform float uLevel,uTime; ${noise} ${nightfall}
      void main(){
        float d=uLevel-ground(vUv); if(d<=0.) discard;
        vec2 p=vW.xz; float t=uTime;
        float a=fbm(p*1.3+vec2(t*.05,t*.03)), b=fbm(p*2.9-vec2(t*.06,-t*.04)+a), w=vnoise(p*7.+vec2(t*.3,-t*.22)+b*2.);
        vec3 c=mix(vec3(.23,.58,.63),vec3(.05,.27,.38),smoothstep(0.,26.,d)); c=mix(c,vec3(.025,.15,.25),smoothstep(20.,240.,d));
        c+=(a-.5)*.055+(b-.5)*.06; vec3 v=normalize(cameraPosition-vW); float near=1.-smoothstep(.12,.5,fwidth(p.x*7.)+fwidth(p.y*7.)); w=mix(.5,w,near); vec3 n=normalize(vec3((w-.5)*.55+(b-.5)*.8,1.6,(a-.5)*.7+(w-.5)*.4));
        float sp=pow(max(0.,dot(reflect(normalize(vec3(.62,-.62,.44)),n),v)),46.); c+=vec3(1.,.95,.82)*sp*.5; c=mix(c,vec3(.68,.80,.82),pow(1.-max(0.,v.y),4.)*.45);
        float reach=.7-uLevel*.012, foam=1.-smoothstep(reach*.35,reach*(.8+.5*w),d+.25*reach*sin(t*.9+a*14.)); foam*=.55+.45*w;
        float al=mix(.42,.955,1.-exp(-d/14.)); c=mix(c,vec3(.97,.98,.95),foam*.85); gl_FragColor=vec4(nightfall(c),max(al,foam*.9));
      }`,
  }));
  water.frustumCulled = false; water.renderOrder = 2; g.add(water);

  // ---- cut sides of the block: ground below, water above
  const ring = []; const EN = 300, edge = (x, z) => ring.push([x, z, heightAt(x, z)]);
  for (let i = 0; i < EN; i++) edge(-SX / 2 + SX * i / EN, SZ / 2); for (let i = 0; i < EN; i++) edge(SX / 2, SZ / 2 - SZ * i / EN);
  for (let i = 0; i < EN; i++) edge(SX / 2 - SX * i / EN, -SZ / 2); for (let i = 0; i <= EN; i++) edge(-SX / 2, -SZ / 2 + SZ * i / EN);
  const strip = new THREE.BufferGeometry(), sp = [], sh = [], si = [];
  ring.forEach(([x, z, h], i) => { sp.push(x, 0, z, x, 1, z); sh.push(h, h); if (i) { const k = i * 2; si.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
  strip.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); strip.setAttribute('h', new THREE.Float32BufferAttribute(sh, 1)); strip.setIndex(si);
  const wall = (top, bottom, frag, transparent) => { const m = new THREE.Mesh(strip, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: !!transparent, depthWrite: !transparent, uniforms: { ...shared },
    vertexShader: `attribute float h; varying vec3 vW; varying float vT; uniform float uLevel; ${glslToY} void main(){ vec3 p=position; float b=${bottom},t=${top}; vT=toY(h)-mix(b,t,p.y); p.y=mix(b,t,p.y); vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying vec3 vW; varying float vT; uniform float uTime; ${noise} ${nightfall} void main(){ ${frag} }` })); m.frustumCulled = false; g.add(m); return m; };
  wall('toY(h)', FLOOR.toFixed(1), `float n=fbm(vec2((vW.x+vW.z)*.35,vT*1.6)); float b=vT+n*.9; vec3 c=mix(vec3(.86,.74,.52),vec3(.68,.52,.38),smoothstep(.5,1.4,b)); c=mix(c,vec3(.53,.44,.40),smoothstep(3.,4.2,b)); c=mix(c,vec3(.36,.36,.40),smoothstep(7.,9.,b));
    c*=.93+.1*step(.5,fract(b*1.35)); c*=.9+.16*n; c=mix(c,vec3(.13,.20,.25),1.-smoothstep(.04,.09,vT)); gl_FragColor=vec4(nightfall(c),1.);`);
  wall('max(toY(h),toY(uLevel))', 'toY(h)', `float up=-vT; if(up<=.0005) discard; float n=fbm(vec2((vW.x+vW.z)*.5+uTime*.03,vW.y*1.5)); vec3 c=mix(vec3(.03,.16,.26),vec3(.12,.42,.50),clamp(1.+vW.y/9.,0.,1.)); gl_FragColor=vec4(nightfall(c+(n-.5)*.05),.9);`, true).renderOrder = 1;
  const base = new THREE.Mesh(new THREE.PlaneGeometry(SX * 1.7, SZ * 1.8).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: `varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 v; void main(){ vec2 q=max(abs(v)-vec2(.56,.53),0.); gl_FragColor=vec4(.05,.13,.17,.42*pow(max(0.,1.-length(q)*2.4),2.)); }` })); base.position.y = FLOOR; g.add(base);

  // ---- every wreck on the government charts, as a small hull half sunk in the floor
  const s = new THREE.Shape(); s.moveTo(-.5, -.1); s.lineTo(-.42, -.15); s.lineTo(.2, -.15); s.quadraticCurveTo(.42, -.1, .5, 0); s.quadraticCurveTo(.42, .1, .2, .15); s.lineTo(-.42, .15); s.lineTo(-.5, .1);
  const tiny = new THREE.ExtrudeGeometry(s, { depth: .17, bevelEnabled: false, curveSegments: 3 }).rotateX(-Math.PI / 2), cabin = new THREE.BoxGeometry(.2, .16, .16).translate(-.2, .24, 0).toNonIndexed(), mast = new THREE.BoxGeometry(.03, .42, .03).translate(.12, .35, 0).toNonIndexed();
  const inst = new THREE.InstancedBufferGeometry(), all = [tiny, cabin, mast];
  for (const [k, n] of [['position', 3], ['normal', 3]]) inst.setAttribute(k, new THREE.Float32BufferAttribute(all.flatMap(q => Array.from(q.attributes[k].array)), n));
  const near = (a, b) => wrecks.some(w => Math.hypot((w.lon - a) * .74, w.lat - b) < .012);
  const small = map.charted.filter(([lon, lat]) => !near(lon, lat)).map(([lon, lat], i) => { const x = X(lon), z = Z(lat); return { x, z, lon, lat, h: Math.min(-1, heightAt(x, z)), seed: (i * .61803) % 1 }; });
  const at = new Float32Array(small.length * 4); small.forEach((p, i) => at.set([p.x, p.h, p.z, p.seed], i * 4)); inst.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); inst.instanceCount = small.length;
  const dots = new THREE.Mesh(inst, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...shared, uSizeK: { value: 1 } },
    vertexShader: `attribute vec4 at; uniform float uLevel,uSizeK; varying vec3 vN; varying float vS,vY; ${glslToY}
      void main(){ float s=at.w,y=toY(at.y),up=clamp((y-toY(uLevel))/.16+.15,0.,1.); float pop=up<1.? up*(1.+.9*sin(up*3.14159)) : 1.; pop=max(pop,.0);
        float a=s*6.283,h=(fract(s*7.)-.5)*1.1; mat3 R=mat3(cos(a),0,-sin(a),0,1,0,sin(a),0,cos(a))*mat3(1,0,0,0,cos(h),sin(h),0,-sin(h),cos(h));
        vec3 p=R*(position-vec3(0,.05,0))*(.72+.3*fract(s*13.))*uSizeK*pop; vN=R*normal; vS=s; vY=position.y; gl_Position=projectionMatrix*viewMatrix*vec4(vec3(at.x,y,at.z)+p,1.); }`,
    fragmentShader: `varying vec3 vN; varying float vS,vY; ${nightfall} void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; float l=dot(n,normalize(vec3(-.55,.75,-.35))); vec3 c=mix(vec3(.52,.17,.12),vec3(.13,.20,.25),step(.55,fract(vS*5.))); c=mix(c,vec3(.93,.87,.74),step(.16,vY)*step(vY,.33)*.75); gl_FragColor=vec4(nightfall(c*mix(.62,1.18,smoothstep(-.1,.6,l))),1.); }` }));
  dots.frustumCulled = false; g.add(dots);

  // ---- the named ships, and a buoy riding the water over each
  const buoyGeo = new THREE.LatheGeometry([[0, -.12], [.2, -.12], [.23, 0], [.2, .08], [.07, .42], [.07, .5], [0, .5]].map(p => new THREE.Vector2(...p)), 14).scale(1.7, 1.7, 1.7);
  const buoyMat = new THREE.ShaderMaterial({ uniforms: { ...shared }, vertexShader: `varying vec3 vN; varying float vY; void main(){ vN=mat3(modelMatrix)*normal; vY=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vN; varying float vY; ${nightfall} void main(){ float l=dot(normalize(vN),normalize(vec3(-.55,.6,-.2))); vec3 c=mix(vec3(.75,.13,.42),vec3(.97,.95,.9),step(.14,vY)*step(vY,.28)); c=nightfall(c*mix(.68,1.1,smoothstep(-.1,.5,l))); gl_FragColor=vec4(mix(c,vec3(1.,.45,.55),uNight*step(.4,vY)),1.); }` });
  const named = wrecks.map((w, i) => {
    const x = X(w.lon), z = Z(w.lat), h = heightAt(x, z), ship = sunken(w), size = 2.5 * (w.len / 70) ** .4 / w.len, buoy = new THREE.Mesh(buoyGeo, buoyMat);
    ship.scale.setScalar(size); ship.rotation.y = .5 + (i * 2.4) % 2.2; g.add(ship, buoy); return { w, x, z, h, ship, size, buoy, tall: hullDepth(w) * size, up: 0, pos: new THREE.Vector3(x, 0, z) };
  });

  // ---- lighthouses, lit at night
  const beamGeo = new THREE.BufferGeometry(); beamGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 7, .15, .75, 7, .15, -.75, 0, 0, 0, -7, .15, .75, -7, .15, -.75], 3));
  const beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...shared }, vertexShader: `varying float r; void main(){ r=abs(position.x)/7.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: `varying float r; uniform float uNight; void main(){ gl_FragColor=vec4(vec3(1.,.86,.55),uNight*.55*pow(1.-r,1.6)); }` });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe6a8 }), towerMat = paintTower();
  const lights = LIGHTS.map(([lat, lon], i) => { const x = X(lon), z = Z(lat), o = new THREE.Group(), beam = new THREE.Mesh(beamGeo, beamMat), lamp = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), lampMat), tower = new THREE.Mesh(new THREE.CylinderGeometry(.07, .12, .55, 10).translate(0, .27, 0), towerMat);
    lamp.position.y = beam.position.y = .6; beam.renderOrder = 4; o.add(tower, lamp, beam); o.userData = { beam, lamp, h: Math.max(1, heightAt(x, z)), rate: .5 + (i % 5) * .13 }; o.position.set(x, 0, z); g.add(o); return o; });
  function paintTower() { return new THREE.ShaderMaterial({ uniforms: { ...shared }, vertexShader: `varying float y; varying vec3 vN; void main(){ y=position.y; vN=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: `varying float y; varying vec3 vN; ${nightfall} void main(){ vec3 c=mix(vec3(.96,.95,.9),vec3(.72,.22,.17),step(.5,fract(y*4.)))*(.8+.25*dot(vN,normalize(vec3(-.6,.3,.5)))); gl_FragColor=vec4(nightfall(c),1.); }` }); }

  /** Put everything that stands on the ground back on it. Needed after the relief changes. */
  function settle() { const k = shared.uK.value; for (const n of named) { n.pos.y = toY(n.h, k); n.ship.position.copy(n.pos); } for (const l of lights) l.position.y = toY(l.userData.h, k); bakeLight(); }
  settle();

  return { group: g, X, Z, SX, SZ, heightAt, named, small, dots, settle, deepest,
    yAt: (x, z) => toY(heightAt(x, z), shared.uK.value),
    update(t, level) {
      const ly = toY(level, shared.uK.value);
      for (const [i, n] of named.entries()) {
        const under = n.h < level; n.buoy.visible = under; n.dry = !under;
        if (n.buoy.visible) { n.buoy.position.set(n.x, ly + Math.sin(t * 1.7 + i) * .035, n.z); n.buoy.rotation.set(Math.sin(t * 1.3 + i * 2) * .16, 0, Math.cos(t * 1.1 + i) * .16); }
      }
      for (const l of lights) { l.userData.beam.rotation.y = t * l.userData.rate; l.userData.beam.visible = l.userData.lamp.visible = shared.uNight.value > .02; }
    } };
}
