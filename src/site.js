// One wreck, up close: its own 10-meter seabed from the survey grid, true height, true size.
import * as THREE from 'three';
import { sample } from './sea.js';
import { shared, noise, nightfall, haze } from './ink.js';
import { afloat, sunken, hullDepth } from './ships.js';

const BOTTOM = 26, N = 200;

export function buildSite(w, index, sites, map) {
  const g = new THREE.Group(), n = map.siteN, SIZE = Math.min(900, Math.max(170, w.len * 4.2)), depth = w.depth ?? 18, off = index * n * n;
  const rel = (x, z) => sample(sites, n, n, (x / map.siteMeters + .5) * (n - 1), (z / map.siteMeters + .5) * (n - 1), off);
  // Tilt under the wreck is real, but bumps finer than the 10 m survey are not known, so none are invented in the shape.
  const ground = (x, z) => rel(x, z) - depth;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N, N).rotateX(-Math.PI / 2), p = geo.attributes.position; let low = -depth;
  for (let i = 0; i < p.count; i++) { const y = ground(p.getX(i), p.getZ(i)); p.setY(i, y); low = Math.min(low, y); }
  geo.computeVertexNormals(); const base = low - Math.max(BOTTOM, SIZE * .07);
  const u = { ...shared, uSea: shared.uLevel, uUnit: { value: SIZE / 900 } };
  g.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: `varying vec3 vN,vW; void main(){ vN=normal; vW=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vN,vW; uniform float uUnit,uTime; ${noise} ${nightfall} ${haze} void main(){ vec2 q=vW.xz; float a=fbm(q*.045), b=fbm(q*.31);
      vec3 c=mix(vec3(.93,.88,.74),vec3(.80,.79,.68),smoothstep(.35,.65,a)); float rp=sin((q.x*.5+q.y*.86)*1.5+a*16.); c*=.95+.05*smoothstep(-.3,.9,rp)+.06*(b-.5); if(vW.y>0.) c=mix(c,vec3(.72,.78,.55),.7);
      float f=fwidth(vW.y), m=abs(fract(vW.y/2.)-.5)*2./max(f,1e-4); c=mix(c,vec3(.16,.36,.50),(1.-smoothstep(.1,1.2,m))*.35*smoothstep(.0005,.004,f));
      float l=dot(normalize(vN),normalize(vec3(-.55,.75,-.35))); c*=mix(.6,1.1,smoothstep(.1,.95,l));
      if(uSea>vW.y){ float dd=uSea-vW.y; vec2 k=q*.09/uUnit*.35; float ca=pow(1.-abs(vnoise(k+uTime*.22)-vnoise(k*1.3-uTime*.17+9.)),9.); c+=ca*.16*exp(-dd/50.); c=haze(c,vW); }
      gl_FragColor=vec4(nightfall(c),1.); }` })));
  const strip = (top, bottom, frag, transparent) => { const v = [], idx = [], h = SIZE / 2, M = 120, pt = []; for (let s = 0; s < 4; s++) for (let i = 0; i < M; i++) { const t = -h + SIZE * i / M; pt.push([[t, h], [h, -t], [-t, -h], [-h, t]][s]); } pt.push(pt[0]);
    pt.forEach(([x, z], i) => { const y = ground(x, z); v.push(x, y, z, 0, x, y, z, 1); if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
    const b = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(new Float32Array(v), 4); b.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); b.setAttribute('e', new THREE.InterleavedBufferAttribute(ib, 1, 3)); b.setIndex(idx);
    const m = new THREE.Mesh(b, new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: !!transparent, depthWrite: !transparent, uniforms: u, vertexShader: `attribute float e; uniform float uSea; varying vec3 vW; varying float vD; void main(){ vec3 q=position; float g=q.y; q.y=mix(${bottom},${top},e); vD=g-q.y; vW=q; gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.); }`,
      fragmentShader: `varying vec3 vW; varying float vD; uniform float uTime,uUnit,uSea; ${noise} ${nightfall} void main(){ ${frag} }` })); m.frustumCulled = false; g.add(m); return m; };
  strip('g', base.toFixed(2), `float k=vD/uUnit; float q=fbm(vec2((vW.x+vW.z)*.02/uUnit,k*.09)); float b=k+q*16.; vec3 c=mix(vec3(.86,.74,.52),vec3(.68,.52,.38),smoothstep(12.,22.,b)); c=mix(c,vec3(.50,.42,.40),smoothstep(36.,48.,b)); c*=.93+.1*step(.5,fract(b*.09)); gl_FragColor=vec4(nightfall(mix(c,vec3(.13,.2,.25),1.-smoothstep(.5,1.1,k))),1.);`);
  strip('max(g,uSea)', 'g', `if(vD>=-.01) discard; vec3 c=mix(vec3(.05,.27,.38),vec3(.25,.62,.67),clamp(1.+(vW.y-uSea)/90.,0.,1.)); vec3 o=abs(vW.x)>abs(vW.z)? vec3(sign(vW.x),0.,0.) : vec3(0.,0.,sign(vW.z)); float back=step(dot(cameraPosition-vW,o),0.); gl_FragColor=vec4(nightfall(mix(c,mix(vec3(.05,.25,.35),vec3(.16,.47,.53),clamp(1.+(vW.y-uSea)/110.,0.,1.)),back)),mix(.2,.94,back));`, true).renderOrder = 3;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u, vertexShader: `varying vec3 vW; void main(){ vec4 q=modelMatrix*vec4(position,1.); vW=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }`,
    fragmentShader: `varying vec3 vW; uniform float uTime,uUnit; ${noise} ${nightfall} void main(){ vec2 p=vW.xz*.05/uUnit; float a=fbm(p+uTime*.06), b=fbm(p*2.7-uTime*.08+a); vec3 v=normalize(cameraPosition-vW), n=normalize(vec3((b-.5)*.9,1.5,(a-.5)*.9)); float s=pow(max(0.,dot(reflect(normalize(vec3(.55,-.75,.35)),n),v)),40.);
      float under=step(cameraPosition.y,vW.y); vec3 c=mix(vec3(.17,.50,.57),vec3(.27,.61,.65),smoothstep(.25,.8,b)); c=mix(c,vec3(.45,.74,.76)+.22*smoothstep(.5,.75,b),under); gl_FragColor=vec4(nightfall(c+s*.6),mix(.3+.45*pow(1.-abs(v.y),3.),.8,under)+s*.5); }` })); top.renderOrder = 4; g.add(top);

  // The ship, and a diver for scale
  const holder = new THREE.Group(), whole = afloat(w), wreck = sunken(w), D = hullDepth(w); g.add(holder, wreck); holder.add(whole);
  const foot = new THREE.Box3().setFromObject(wreck), lift = () => { // rest the wreck on the ground around it, not only at its center
    let s = 0, c = 0; for (let x = -1; x <= 1; x += .5) for (let z = -1; z <= 1; z++) { s += ground(x * w.len * .4, z * w.beam); c++; } return s / c; };
  const rest = lift(), slope = Math.atan((ground(w.len * .4, 0) - ground(-w.len * .4, 0)) / (w.len * .8)), cross = Math.atan((ground(0, w.beam * 2) - ground(0, -w.beam * 2)) / (w.beam * 4));
  wreck.position.y = rest; wreck.rotation.set(-cross, 0, slope);
  // Shadows: each ship drawn again, flattened along the sunlight onto the plane the wreck rests on
  const flat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    uniforms: { ...shared, uTo: { value: new THREE.Matrix4() }, uFrom: { value: new THREE.Matrix4() }, uHalf: { value: SIZE / 2 } },
    vertexShader: `uniform mat4 uTo,uFrom; varying vec3 vW; void main(){ vec4 q=uTo*modelMatrix*vec4(position,1.); q.xz+=max(q.y,0.)*vec2(.62,.36); q.y=.12; q=uFrom*q; vW=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }`,
    fragmentShader: `varying vec3 vW; uniform float uLevel,uHalf; void main(){ if(max(abs(vW.x),abs(vW.z))>uHalf) discard; gl_FragColor=vec4(.03,.13,.17,vW.y<uLevel? .34 : .42); }` });
  for (const root of [whole, wreck]) { const solid = []; root.traverse(o => { if (o.isMesh) solid.push(o); }); for (const o of solid) { const m = new THREE.Mesh(o.geometry, flat); m.frustumCulled = false; m.renderOrder = 1; o.add(m); } }
  wreck.updateMatrixWorld(true); flat.uniforms.uFrom.value.copy(wreck.matrixWorld); flat.uniforms.uTo.value.copy(wreck.matrixWorld).invert();
  const diver = new THREE.Group(), suit = new THREE.MeshBasicMaterial({ color: 0xd8246f }); const body = new THREE.Mesh(new THREE.CapsuleGeometry(.28, 1.0, 4, 8), suit), head = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf6d25a })), fins = new THREE.Mesh(new THREE.BoxGeometry(.5, .06, .7).translate(0, -.8, .2), suit); head.position.y = .85; diver.add(body, head, fins); body.position.y = 0;
  const dz = Math.min(SIZE * .42, foot.max.z + w.beam * .5 + 3), dx = w.len * .04; diver.position.set(dx, ground(dx, dz) + 1.2, dz); g.add(diver);

  const poses = { // the keel's middle, and how the ship is turned
    lies: [new THREE.Vector3(0, rest, 0), 0], afloat: [new THREE.Vector3(0, -D * .45, 0), 0], end: [new THREE.Vector3(0, rest + w.len / 2, 0), Math.PI / 2] };
  let pose = 'lies', from = null, k = 1; const cur = new THREE.Vector3(0, rest, 0); let ang = 0; whole.visible = false;
  return { group: g, size: SIZE, depth, rest, diver, base, get pose() { return pose; }, get moving() { return k < 1; },
    aim: () => new THREE.Vector3(0, pose === 'lies' ? rest + D * .4 : pose === 'end' ? rest + w.len * .4 : (rest - D) * .5, 0),
    setPose(next) { if (next === pose) return; from = [cur.clone(), ang]; pose = next; k = 0; whole.visible = true; wreck.visible = false; },
    update(dt, t, level, landed) {
      top.position.y = level; top.visible = level > low;
      diver.position.y = ground(dx, dz) + 1.2 + Math.sin(t * 1.4) * .15;
      if (k < 1) { k = Math.min(1, k + dt / 2.6); const e = k * k * (3 - 2 * k), to = poses[pose]; cur.lerpVectors(from[0], to[0], e); ang = from[1] + (to[1] - from[1]) * e; if (k === 1 && pose === 'lies') { whole.visible = false; wreck.visible = true; landed(); } }
      const afl = pose === 'afloat' ? k : 0; holder.position.copy(cur); if (afl) holder.position.y += (level > low + D ? level : Math.max(level, rest + D * .45)) * afl; // she floats on whatever sea is left
      holder.rotation.set(Math.sin(t * .8) * .025 * afl, 0, ang + Math.sin(t * .6) * .01 * afl);
    },
    dispose() { g.traverse(o => { o.geometry?.dispose(); if (o.material && !o.isLineSegments) o.material.dispose(); }); } };
}
