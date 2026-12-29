// One Lambert material with procedural surface patterns. Drawing patterns in the
// shader keeps a whole map in a couple of draw calls and needs no texture files.
import * as THREE from 'three';

export const uTime = { value: 0 };

const VERT_HEAD = `
attribute float aPat;
varying vec3 vL; varying vec3 vHalfS; varying vec3 vN0; varying vec3 vW; varying float vPat;
`;
const VERT_BODY = `
#include <begin_vertex>
vec3 bs = vec3(1.0); mat4 bm = modelMatrix;
#ifdef USE_INSTANCING
  bs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  bm = modelMatrix * instanceMatrix;
#endif
vHalfS = bs * 0.5; vL = position * bs; vN0 = normal; vW = (bm * vec4(position, 1.0)).xyz; vPat = aPat;
`;
const FRAG_HEAD = `
uniform float uTime;
varying vec3 vL; varying vec3 vHalfS; varying vec3 vN0; varying vec3 vW; varying float vPat;
float glow;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float ln(float v, float w){ float a = fwidth(v) * 0.8; float d = abs(fract(v - 0.5) - 0.5); return 1.0 - smoothstep(w, w + a, d); }
`;
const FRAG_BODY = `
#include <color_fragment>
{
  vec3 an = abs(vN0); vec3 c = diffuseColor.rgb; glow = 0.0;
  bool top = an.y > 0.5;
  vec2 uv = top ? vW.xz : (an.x > 0.5 ? vW.zy : vW.xy);          // world space
  vec2 lo = top ? vL.xz : (an.x > 0.5 ? vL.zy : vL.xy);          // from face centre
  vec2 hs = top ? vHalfS.xz : (an.x > 0.5 ? vHalfS.zy : vHalfS.xy);
  float dist = length(vW - cameraPosition), fade = 1.0 - smoothstep(40.0, 110.0, dist);
  int p = int(vPat + 0.5);
  if (p == 0 && top && vN0.y > 0.0 && min(hs.x, hs.y) > 0.3) {     // moulded studs
    vec2 q = fract(uv * 2.0) - 0.5; float d = length(q), a = max(fwidth(d), 0.004) , k = 1.0 - smoothstep(22.0, 48.0, dist);
    float disc = 1.0 - smoothstep(0.3, 0.3 + a, d), rim = disc * smoothstep(0.24 - a, 0.24, d), sh = (1.0 - smoothstep(0.3, 0.34 + a, length(q - vec2(0.05, 0.06)))) * (1.0 - disc);
    c *= 1.0 + k * (0.05 * disc + 0.1 * rim * (q.x + q.y < 0.0 ? 1.0 : -0.6) - 0.16 * sh);
  } else if (p == 1) {                                                   // grass
    if (top) { vec2 g = floor(uv / 4.0); c *= mod(g.x + g.y, 2.0) < 0.5 ? 1.0 : 0.945; c *= 0.95 + 0.1 * nz(uv * 0.35); c *= 1.0 + 0.07 * (h21(floor(uv * 5.0)) - 0.5) * fade; }
    else if (hs.y > 0.5) c = mix(vec3(0.42, 0.26, 0.16), c, smoothstep(-0.7, -0.6, lo.y - hs.y - 0.12 * sin(uv.x * 2.4)));
  } else if (p == 2) {                                            // brick
    if (!top) { float row = floor(uv.y * 2.5); vec2 b = vec2(uv.x * 1.25 + mod(row, 2.0) * 0.5, uv.y * 2.5);
      float m = max(ln(b.x, 0.03), ln(b.y, 0.06)); c *= 1.0 + 0.10 * (h21(floor(b)) - 0.5); c = mix(c, c * 1.18, m * fade * 0.7); }
  } else if (p == 3) {                                            // planks
    vec2 b = vec2(uv.x * 0.4 + h21(vec2(floor(uv.y * 3.0), 2.0)), uv.y * 3.0);
    c *= 1.0 + 0.14 * (h21(floor(b)) - 0.5); c *= 1.0 - 0.22 * max(ln(b.y, 0.04), ln(b.x, 0.012)) * fade;
  } else if (p == 4) {                                            // office windows
    if (!top) { vec2 g = vec2((lo.x) / 2.0 + 0.5 * step(0.5, fract(hs.x / 2.0)), (lo.y + hs.y) / 2.5); vec2 f = fract(g) - 0.5;
      float w = step(abs(f.x), 0.32) * step(abs(f.y), 0.3) * step(0.5, lo.y + hs.y) * step(abs(lo.x), hs.x - 0.3);
      float lit = step(0.62, h21(floor(g) + floor(vHalfS.xz * 3.0)));
      vec3 gl = mix(vec3(0.36, 0.62, 0.82), vec3(1.0, 0.86, 0.5), lit); gl *= 0.9 + 0.25 * (f.y + f.x);
      c = mix(c, gl, w); glow = w * lit * 0.35; }
  } else if (p == 5) {                                            // tiles
    vec2 g = floor(uv); c *= 0.97 + 0.06 * mod(g.x + g.y, 2.0); c *= 1.0 - 0.1 * max(ln(uv.x, 0.025), ln(uv.y, 0.025)) * fade;
  } else if (p == 6) { glow = 0.85; }                             // neon
  else if (p == 7) {                                              // lava
    float n = nz(uv * 0.9 + uTime * vec2(0.25, 0.12)) * 0.6 + nz(uv * 2.1 - uTime * vec2(0.2, 0.3)) * 0.4;
    c = mix(vec3(0.75, 0.07, 0.04), vec3(1.0, 0.72, 0.12), smoothstep(0.35, 0.75, n)); glow = 0.8;
  } else if (p == 8) {                                            // boost chevrons
    vec2 q = hs.x > hs.y ? lo : lo.yx; float v = fract((q.x + abs(q.y) * 0.8) * 0.8 + uTime * 1.6);
    float w = step(0.55, v); c = mix(c, vec3(0.92, 1.0, 0.96), w * 0.75); glow = 0.25 + w * 0.3;
  } else if (p == 9) {                                            // bounce rings
    if (top) { float d = max(abs(lo.x) / hs.x, abs(lo.y) / hs.y); float w = step(0.5, fract(d * 2.0 - uTime * 0.9)); c = mix(c, vec3(1.0), w * 0.6); glow = 0.25; }
  } else if (p == 10) {                                           // start / finish
    vec2 g = floor(uv * 2.0 + 0.001); c = mod(g.x + g.y, 2.0) < 0.5 ? c : (dot(c, vec3(1.0)) > 2.6 ? vec3(0.03, 0.035, 0.07) : vec3(1.0));
  } else if (p == 11) {                                           // ice
    float s = smoothstep(0.62, 0.66, nz(vec2(uv.x + uv.y, uv.x - uv.y) * vec2(0.35, 2.0))); c = mix(c, vec3(1.0), s * 0.5); glow = 0.08;
  } else if (p == 12) {                                           // checkpoint
    if (top) { float d = max(abs(lo.x), abs(lo.y)); float e = max(hs.x, hs.y) - d; c = mix(c, vec3(1.0), step(e, 0.35) * 0.8 * (0.6 + 0.4 * sin(uTime * 4.0))); }
    glow = 0.15;
  } else if (p == 14) { if (top) c *= 0.93 + 0.12 * nz(uv * 0.5) + 0.05 * (h21(floor(uv * 6.0)) - 0.5) * fade; }
  else if (p == 15) { float n = h21(floor(uv * 4.0) + floor(dot(vW * an, vec3(1.0)))); c *= 0.82 + 0.34 * n; }
  if (p != 7 && p != 13) {                                        // soft highlight along edges
    vec2 e2 = hs - abs(lo); float e = min(e2.x, e2.y), a = max(fwidth(e), 0.001);
    float w = min(0.055, min(hs.x, hs.y) * 0.25);
    c += c * 0.22 * (1.0 - smoothstep(w, w + a, e)) * (1.0 - smoothstep(25.0, 60.0, dist));
    if (!top) c *= mix(0.86, 1.0, smoothstep(0.0, 1.6, lo.y + hs.y));
  }
  diffuseColor.rgb = c;
}`;

function patch(mat, key) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD).replace('#include <begin_vertex>', VERT_BODY);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <color_fragment>', FRAG_BODY)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * glow;');
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
export const surfaceMat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), 'surface');
export const glassMat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false }), 'surface');
export const decorMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });

export const waterMat = new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uA: { value: new THREE.Color(0x2fb7d8) }, uB: { value: new THREE.Color(0x8fe9ee) }, uLight: { value: 1 } }]),
  fog: true,
  vertexShader: `varying vec2 vP; #include <fog_pars_vertex>
    void main(){ vP = (modelMatrix * vec4(position,1.0)).xz; vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition; #include <fog_vertex>
    }`.replace(/ (#include <\w+>)/g, '\n$1\n'),
  fragmentShader: `uniform float uTime, uLight; uniform vec3 uA, uB; varying vec2 vP; #include <fog_pars_fragment>
    float w(vec2 p){ return sin(p.x*0.6+uTime)*sin(p.y*0.5-uTime*0.8)+sin((p.x+p.y)*0.33+uTime*0.6); }
    void main(){ float n = w(vP) + 0.5*w(vP*2.3+4.0); float f = smoothstep(1.35,1.5,n);
      float edge = max(abs(vP.x),abs(vP.y)) - 90.0; float shore = 1.0 - smoothstep(0.0, 14.0, edge);
      float foam = smoothstep(0.75, 0.8, sin(edge*0.9 - uTime*1.2 + sin(vP.x*0.2)+sin(vP.y*0.23))) * shore;
      vec3 c = mix(uA, uB, shore*0.6 + f*0.35); c = mix(c, vec3(1.0), foam*0.6); gl_FragColor = vec4(c*uLight, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`.replace(/ (#include <\w+>)/g, '\n$1\n'),
});
waterMat.uniforms.uTime = uTime;
