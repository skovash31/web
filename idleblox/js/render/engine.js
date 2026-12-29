// Renderer, camera, sky, lights and quality control.
import * as THREE from 'three';
import { uTime, waterMat } from './materials.js';
import { settings } from '../storage.js';

const SKY = {
  day: { top: 0x3f9df5, bottom: 0xcdefff, fog: 0xc4e8fb, sun: 0xfff1d6, sunI: 2.6, hemi: 0xdcefff, ground: 0x9aa878, hemiI: 1.5, dir: [0.55, 0.85, 0.42], cloud: 0xffffff, water: 1 },
  sunset: { top: 0x5a62c8, bottom: 0xffc39a, fog: 0xf3bfa8, sun: 0xffc08a, sunI: 2.5, hemi: 0xe3c9f0, ground: 0xa88a86, hemiI: 1.35, dir: [0.8, 0.45, 0.4], cloud: 0xffdcc9, water: 0.85 },
  night: { top: 0x0b1030, bottom: 0x2b3a75, fog: 0x222f61, sun: 0xa8bcff, sunI: 1.1, hemi: 0x7f92dd, ground: 0x2c3357, hemiI: 1.0, dir: [-0.4, 0.8, 0.45], cloud: 0x4a5a98, water: 0.35 },
  studio: { top: 0x26282d, bottom: 0x303238, fog: 0x303238, sun: 0xffffff, sunI: 2.5, hemi: 0xffffff, ground: 0x8a8c92, hemiI: 1.5, dir: [0.45, 0.8, 0.75], cloud: 0x303238, water: 1 },
  candy: { top: 0x7f8cff, bottom: 0xffd3ec, fog: 0xf6cfec, sun: 0xfff0dc, sunI: 2.4, hemi: 0xf3dcff, ground: 0xc79ac4, hemiI: 1.6, dir: [0.4, 0.85, 0.5], cloud: 0xfff4fb, water: 1 },
};

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.08;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffffff, 80, 260);
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.1, 900);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.4);
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, s: { value: new THREE.Color() }, d: { value: new THREE.Vector3() }, night: { value: 0 } },
      vertexShader: 'varying vec3 v; void main(){ v = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position,1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform vec3 a,b,s,d; uniform float night; varying vec3 v;
        float h(vec3 p){ p = fract(p*0.3183+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){ vec3 n = normalize(v); vec3 c = mix(b, a, pow(clamp(n.y*1.15+0.05,0.0,1.0),0.65)); float k = max(dot(n, normalize(d)),0.0);
          c += s*(smoothstep(0.9985,0.999,k)*0.9 + pow(k,60.0)*0.22);
          vec3 g = n*110.0; float st = step(0.9965, h(floor(g))) * (1.0-smoothstep(0.1,0.45,length(fract(g)-0.5))); c += st*night*smoothstep(0.02,0.3,n.y);
          gl_FragColor = vec4(c,1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);

    this.cloudMat = new THREE.MeshLambertMaterial({ flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.25 });
    this.clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), this.cloudMat, 96);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < 24; i++) {
      const a = (i * 2.399) % 6.283, d = 70 + ((i * 53) % 170), y = 62 + ((i * 29) % 34);
      for (let j = 0; j < 4; j++) this.clouds.setMatrixAt(i * 4 + j, m.compose(new THREE.Vector3(Math.cos(a) * d + (j - 1.5) * 6.5, y + (j % 2) * 1.8, Math.sin(a) * d + (j % 3) * 3), q, new THREE.Vector3(6 - Math.abs(j - 1.5) * 1.3, 2.9 - Math.abs(j - 1.5) * 0.5, 4.6)));
    }
    this.clouds.frustumCulled = false;
    this.scene.add(this.clouds);

    this.scale = 1;
    this.level = settings.quality === 'auto' ? 2 : 0;
    this.frames = { n: 0, t: 0, fps: 60, warm: 0 };
    this.setSky('day');
    this.applyQuality();
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  setSky(name) {
    const k = SKY[name] || SKY.day, u = this.skyMat.uniforms;
    u.a.value.set(k.top); u.b.value.set(k.bottom); u.s.value.set(k.sun); u.d.value.set(...k.dir); u.night.value = name === 'night' ? 1 : 0;
    this.scene.fog.color.set(k.fog);
    this.sun.color.set(k.sun); this.sun.intensity = k.sunI;
    this.hemi.color.set(k.hemi); this.hemi.groundColor.set(k.ground); this.hemi.intensity = k.hemiI;
    this.cloudMat.color.set(k.cloud); this.cloudMat.emissive.set(k.cloud);
    waterMat.uniforms.uLight.value = k.water;
    this.sunDir = new THREE.Vector3(...k.dir).normalize();
  }

  /** Renders one object on a plain backdrop and returns a 2D canvas. */
  portrait(object, eye, look, w, h, back) {
    const r = this.renderer, scene = (this.studio ??= Object.assign(new THREE.Scene(), { background: new THREE.Color() })), cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 50), parent = object.parent;
    if (!scene.children.length) { const key = new THREE.DirectionalLight(0xfff4e2, 2.5); key.position.set(2, 3, 4); scene.add(key, new THREE.HemisphereLight(0xffffff, 0x8890b0, 1.9)); }
    scene.background.set(back); scene.add(object);
    cam.position.set(...eye); cam.lookAt(...look);
    r.setPixelRatio(1); r.setSize(w, h, false); r.render(scene, cam);
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(r.domElement, 0, 0);
    scene.remove(object); parent?.add(object);
    this.applyQuality();
    return c;
  }

  /** Levels: 0 low, 1 medium, 2 high. "auto" moves between them from the measured frame rate. */
  applyQuality() {
    const q = settings.quality;
    if (q !== 'auto') this.level = { low: 0, medium: 1, high: 2 }[q] ?? 2;
    const L = this.level;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, [0.75, 1, 1.5][L]));
    this.sun.castShadow = L > 0;
    const size = L === 2 ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    const c = this.sun.shadow.camera, s = L === 2 ? 42 : 32;
    c.left = c.bottom = -s; c.right = c.top = s; c.near = 1; c.far = 190;
    c.updateProjectionMatrix();
    this.shadowStep = (s * 2) / size;
    this.scene.fog.near = [45, 80, 110][L];
    this.scene.fog.far = [150, 230, 330][L];
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(dt, focus) {
    uTime.value = (uTime.value + dt) % 3600;
    this.clouds.rotation.y += dt * 0.004;
    // Snap the shadow frustum to whole texels so shadows do not shimmer.
    const s = this.shadowStep * 4;
    this.sun.target.position.set(Math.round(focus.x / s) * s, Math.round(focus.y / s) * s, Math.round(focus.z / s) * s);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 90);
    this.renderer.render(this.scene, this.camera);

    const f = this.frames;
    f.n++; f.t += dt;
    if (f.t >= 1) {
      f.fps = Math.round(f.n / f.t);
      f.n = f.t = 0;
      if (settings.quality === 'auto' && document.hasFocus() && ++f.warm > 4 && f.fps < 48 && this.level > 0) { this.level--; f.warm = 0; this.applyQuality(); }
    }
  }
}
