// The one look everything shares: flat printed colors, two-step light, ink outlines.
import * as THREE from 'three';
THREE.ColorManagement.enabled = false; // shaders below work directly in screen colors

export const shared = { uTime: { value: 0 }, uNight: { value: 0 }, uK: { value: 0.1456 }, uLevel: { value: 0 }, uWet: { value: 0 }, uHaze: { value: 0 } };

export const noise = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return .5*vnoise(p)+.3*vnoise(p*2.1+7.)+.2*vnoise(p*4.3+19.); }`;

export const nightfall = `
uniform float uNight;
vec3 nightfall(vec3 c){ float l=dot(c,vec3(.3,.59,.11)); return mix(c, mix(vec3(l),c,.45)*vec3(.32,.42,.56), uNight); }`;

/** Water between the eye and a thing below the surface. uHaze is 0 on the map, where the sea slab does this job. */
export const haze = `
uniform float uSea,uHaze;
vec3 haze(vec3 c, vec3 w){ if(uHaze<=0.||w.y>=uSea) return c; float deep=uSea-w.y, far=distance(cameraPosition,w);
  c*=mix(vec3(1.),vec3(.50,.80,.86),.45+.5*smoothstep(0.,90.,deep)); return mix(c,mix(vec3(.16,.47,.53),vec3(.05,.25,.35),smoothstep(5.,130.,deep)),1.-exp(-far*uHaze)); }`;

/** Painted ship material: vertex colors, plus rust and growth on wrecks. */
export function paint(rust = 0, windows = false) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uNight: shared.uNight, uRust: { value: rust }, uWin: { value: windows ? 1 : 0 }, uSea: shared.uLevel, uHaze: shared.uHaze },
    vertexShader: `attribute vec3 color; varying vec3 vC,vN,vP,vO,vW;
      void main(){ vC=color; vO=normal; vW=(modelMatrix*vec4(position,1.)).xyz; vN=mat3(modelMatrix)*normal; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uRust,uWin; varying vec3 vC,vN,vP,vO,vW; ${noise} ${nightfall} ${haze}
      void main(){
        vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n;
        float l=dot(n,normalize(vec3(-.55,.75,-.35)));
        float s=mix(.62,1.,smoothstep(-.1,.12,l))+.08*smoothstep(.55,.6,l);
        s=mix(s,max(s,.93),step(.85,vC.b)*step(vC.b,.88)); // sails glow
        float a=fbm(vP.xy*.32+vP.z*.21), b=fbm(vP.xz*.9+31.+vP.y*.4);
        vec3 k=vC; float side=smoothstep(.5,.8,abs(vO.z)), white=step(.85,vC.b), px=fwidth(vP.x)+fwidth(vP.y);
        vec2 q=fract(vec2(vP.x/2.4,vP.y/2.7)); float pane=step(.3,q.x)*step(q.x,.72)*step(.32,q.y)*step(q.y,.7)*side*white*uWin;
        k=mix(k,vec3(.10,.20,.27),mix(pane,.16*side*white*uWin,smoothstep(.5,1.6,px)));
        k*=1.-.16*step(fract(vP.y/1.9),.08)*side*(1.-white)*(1.-smoothstep(.15,.5,px));
        k*=1.-.3*uWin*white*smoothstep(.6,.9,vO.y)*max(step(fract(vP.x/7.),.05),step(fract(vP.z/5.),.05))*(1.-smoothstep(.6,2.,px)); // deck seams
        vec3 c=mix(k, k*vec3(.80,.50,.36)+vec3(.12,.05,.02), uRust*smoothstep(.36,.58,a)*.9);
        c=mix(c, vec3(.36,.47,.40), uRust*smoothstep(.55,.7,b)*.5);
        c=mix(c, vec3(.86,.80,.66), uRust*smoothstep(.3,.9,n.y)*smoothstep(.55,.75,a+b*.3)*.4);
        gl_FragColor=vec4(nightfall(haze(c*s,vW)),1.);
      }`,
  });
}
export const outline = new THREE.LineBasicMaterial({ color: 0x14262f, transparent: true, opacity: 0.75 });
