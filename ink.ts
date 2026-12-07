import * as THREE from 'three';

/**
 * Screen-space ink lines. Renders the scene once for colour and once for
 * normals+depth, then draws a line wherever depth jumps (silhouettes, overlaps)
 * or the surface turns sharply (creases, where a sleeve meets the body).
 * This closes the gaps that inverted-hull outlines leave on open garments,
 * hair cards and intersecting parts, so every piece reads as one drawing.
 *
 * Hand-drawn look: the sample position wobbles and the line width swells and
 * thins along the stroke (low-frequency noise in screen space), and a paper
 * grain is printed over the figure. A final FXAA pass smooths the stair-steps
 * the binary edge test leaves behind.
 *
 * Every size is in CSS pixels: widths are multiplied by the renderer's pixel
 * ratio, so a 2x supersampled snapshot looks like the live view, only cleaner.
 */
const NOISE = `
  float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y);
  }`;

export const createInk = (renderer: THREE.WebGLRenderer) => {
  const size = new THREE.Vector2(1, 1);
  const colorRT = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
  const normRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const inkRT = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

  const normMat = new THREE.ShaderMaterial({
    uniforms: { far: { value: 30 } },
    vertexShader: `
      varying vec3 vN; varying float vZ;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        vN = normalize(normalMatrix * normal); vZ = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float far; varying vec3 vN; varying float vZ;
      void main(){ vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n; gl_FragColor = vec4(n*0.5+0.5, vZ/far); }`,
    side: THREE.DoubleSide,
  });

  const quadMat = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: colorRT.texture },
      tNorm: { value: normRT.texture },
      px: { value: new THREE.Vector2() },
      dpr: { value: 1 },
      inkColor: { value: new THREE.Color('#2b211c') },
      width: { value: 1.4 },
      strength: { value: 1 },
      wobble: { value: 1 },
      paper: { value: 0.5 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.0,1.0); }`,
    fragmentShader: `
      uniform sampler2D tColor; uniform sampler2D tNorm; uniform vec2 px; uniform float dpr;
      uniform vec3 inkColor; uniform float width; uniform float strength; uniform float wobble; uniform float paper;
      varying vec2 vUv;
      ${NOISE}
      float edgeAt(vec2 uv, vec4 c){
        vec4 s = texture2D(tNorm, uv);
        if (c.a < 0.001 && s.a < 0.001) return 0.0;
        float dc = c.a < 0.001 ? 1.0 : c.a;
        float ds = s.a < 0.001 ? 1.0 : s.a;
        float dz = abs(dc - ds) / min(dc, ds);
        float dn = 1.0 - dot(c.rgb*2.0-1.0, s.rgb*2.0-1.0);
        return max(smoothstep(0.035, 0.07, dz), smoothstep(0.35, 0.7, dn));
      }
      vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); }
      void main(){
        vec4 col = texture2D(tColor, vUv);          // premultiplied, linear
        vec2 css = gl_FragCoord.xy / dpr;            // CSS-pixel position: same wobble at any resolution
        // wobble: nudge where we look for the edge, so straight 3D edges come out slightly hand-shaken
        vec2 j = vec2(vnoise(css*0.045), vnoise(css*0.045 + 31.7)) - 0.5;
        vec2 uv = vUv + j * 1.1 * wobble * dpr * px;
        vec4 c = texture2D(tNorm, uv);
        // pressure: the stroke swells and thins along its length
        float w = width * (1.0 + wobble * 0.45 * (vnoise(css*0.02 + 7.3)*2.0 - 1.0));
        vec2 o = px * dpr * max(0.5, w);
        float e = 0.0;
        e = max(e, edgeAt(uv + vec2(o.x,0.0), c));
        e = max(e, edgeAt(uv - vec2(o.x,0.0), c));
        e = max(e, edgeAt(uv + vec2(0.0,o.y), c));
        e = max(e, edgeAt(uv - vec2(0.0,o.y), c));
        e = max(e, 0.7*edgeAt(uv + o, c));
        e = max(e, 0.7*edgeAt(uv - o, c));
        e = max(e, 0.7*edgeAt(uv + vec2(o.x,-o.y), c));
        e = max(e, 0.7*edgeAt(uv - vec2(o.x,-o.y), c));
        // ink is not perfectly opaque: a little grain lets the paper through
        e *= strength * (0.93 + 0.07 * vnoise(css*0.3));
        vec4 outc = col * (1.0 - e) + vec4(inkColor, 1.0) * e;
        // paper grain on the figure (the backdrop gets the same grain in CSS / the snapshot)
        float grain = vnoise(css*0.55)*0.6 + vnoise(css*0.11)*0.4 - 0.5;
        outc.rgb *= 1.0 + grain * 0.16 * paper;
        vec3 rgb = outc.a > 0.0 ? toSRGB(clamp(outc.rgb / outc.a, 0.0, 1.0)) : vec3(0.0);
        gl_FragColor = vec4(rgb * outc.a, outc.a);   // premultiplied sRGB
      }`,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });

  // FXAA (Lottes' "FXAA 3.11 console"-style, compact). Works on premultiplied sRGB.
  // Luma is taken as if composited over a light backdrop, so the outer silhouette
  // (dark ink over transparent) gets smoothed too.
  const fxaaMat = new THREE.ShaderMaterial({
    uniforms: { tIn: { value: inkRT.texture }, px: { value: new THREE.Vector2() } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.0,1.0); }`,
    fragmentShader: `
      uniform sampler2D tIn; uniform vec2 px; varying vec2 vUv;
      float L(vec4 c){ return dot(c.rgb, vec3(0.299,0.587,0.114)) + (1.0 - c.a) * 0.92; }
      void main(){
        vec4 cM = texture2D(tIn, vUv);
        float lM = L(cM);
        float lNW = L(texture2D(tIn, vUv + vec2(-1.0, 1.0)*px));
        float lNE = L(texture2D(tIn, vUv + vec2( 1.0, 1.0)*px));
        float lSW = L(texture2D(tIn, vUv + vec2(-1.0,-1.0)*px));
        float lSE = L(texture2D(tIn, vUv + vec2( 1.0,-1.0)*px));
        float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
        float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
        if (lMax - lMin < max(0.04, lMax * 0.1)) { gl_FragColor = cM; return; }
        vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
        float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0/128.0);
        float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);
        dir = clamp(dir * rcp, -8.0, 8.0) * px;
        vec4 a = 0.5 * (texture2D(tIn, vUv + dir*(1.0/3.0-0.5)) + texture2D(tIn, vUv + dir*(2.0/3.0-0.5)));
        vec4 b = a*0.5 + 0.25 * (texture2D(tIn, vUv - dir*0.5) + texture2D(tIn, vUv + dir*0.5));
        float lB = L(b);
        gl_FragColor = (lB < lMin || lB > lMax) ? a : b;
      }`,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat);
  quad.frustumCulled = false;
  const qScene = new THREE.Scene();
  qScene.add(quad);
  const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const hidden: THREE.Object3D[] = [];
  const clear = new THREE.Color();

  const render = (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => {
    renderer.getDrawingBufferSize(size);
    if (colorRT.width !== size.x || colorRT.height !== size.y) {
      colorRT.setSize(size.x, size.y);
      normRT.setSize(size.x, size.y);
      inkRT.setSize(size.x, size.y);
    }
    quadMat.uniforms['px']!.value.set(1 / size.x, 1 / size.y);
    quadMat.uniforms['dpr']!.value = renderer.getPixelRatio();
    fxaaMat.uniforms['px']!.value.set(1 / size.x, 1 / size.y);
    normMat.uniforms['far']!.value = camera.far;
    const prevClear = renderer.getClearColor(clear).clone();
    const prevAlpha = renderer.getClearAlpha();

    renderer.setRenderTarget(colorRT);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);

    // normals pass: skip see-through bits (blush, shadow, decals) and hull outlines
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.visible) return;
      const m = o.material as THREE.Material;
      if (m.transparent || m.side === THREE.BackSide || o.userData['noInk']) {
        o.visible = false;
        hidden.push(o);
      }
    });
    scene.overrideMaterial = normMat;
    renderer.setRenderTarget(normRT);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    for (const o of hidden) o.visible = true;
    hidden.length = 0;

    quad.material = quadMat;
    renderer.setRenderTarget(inkRT);
    renderer.clear();
    renderer.render(qScene, qCam);

    quad.material = fxaaMat;
    renderer.setRenderTarget(null);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.clear();
    renderer.render(qScene, qCam);
  };

  return {
    render,
    set: (o: { color?: string; width?: number; strength?: number; wobble?: number; paper?: number }) => {
      if (o.color) quadMat.uniforms['inkColor']!.value.set(o.color);
      if (o.width !== undefined) quadMat.uniforms['width']!.value = o.width;
      if (o.strength !== undefined) quadMat.uniforms['strength']!.value = o.strength;
      if (o.wobble !== undefined) quadMat.uniforms['wobble']!.value = o.wobble;
      if (o.paper !== undefined) quadMat.uniforms['paper']!.value = o.paper;
    },
    dispose: () => {
      colorRT.dispose();
      normRT.dispose();
      inkRT.dispose();
      normMat.dispose();
      quadMat.dispose();
      fxaaMat.dispose();
    },
  };
};

/** Paper grain as a small tileable PNG (transparent, dark/light speckles), for backdrops. */
let paperURL = '';
export const paperGrain = () => {
  if (paperURL) return paperURL;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 256);
  // two octaves of value noise + fibre streaks
  const r = (x: number, y: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const v = r(x, y) * 0.65 + r(x >> 2, y >> 2) * 0.35 - 0.5;
      const i = (y * 256 + x) * 4;
      const dark = v < 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = dark ? 60 : 255;
      img.data[i + 3] = Math.round(Math.abs(v) * 2 * 26);
    }
  g.putImageData(img, 0, 0);
  g.globalAlpha = 0.05;
  g.strokeStyle = '#5a4030';
  g.lineWidth = 0.6;
  for (let k = 0; k < 60; k++) {
    const x = r(k, 1) * 256, y = r(k, 2) * 256, a = r(k, 3) * Math.PI;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14);
    g.stroke();
  }
  paperURL = c.toDataURL('image/png');
  return paperURL;
};
