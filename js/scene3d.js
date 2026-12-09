/* ===== Presidency University 3D Campus Renderer (Modeled from ImmersiveTourz 360° View) ===== */
class CampusScene3D {
  constructor(container, graph, callbacks) {
    this.container = container;
    this.graph = graph;
    this.cb = callbacks || {};
    this.S = CAMPUS_CONFIG.scale3D;
    this.seed = 7;
    this.camMode = 'aerial';
    this.graphOnly = false;
    this.hiddenForGO = [];
    this.tween = null;

    this.routeColorsHex = [0xff6a1a, 0x2563eb, 0x7c3aed];
    this.bMeshes = [];
    this.bById = {};
    this.labels = [];
    this.edgeMeshes = [];
    this.goNames = [];
    this.jets = [];
    this.people = [];
    this.walker = null;
    this.walkPath = [];
    this.walkT = 0;
    this.walkDist = 0;
    this.walkPause = 0;
    this.liveTarget = null;
    this.paused = false;
    this.cabins = [];
    this.routeAnim = { segs: [], len: 0, chev: null };

    this._initThree();
    this._buildGround();
    this._buildRoadsAndMainAvenue();
    this._buildBuildings();
    this._buildBlockCores();
    this._buildGatesAndHRBlock();
    this._buildFountainAndOAT();
    this._buildFacilitiesAndParking();
    this._buildTreesAndClouds();
    this._buildGarden();
    this._buildNightLighting();
    this._buildCrowd();
    this._initOverlays();
    this._initLiveBeacon();
    this._initPicking();
    this._wrapForColor();
    this._fixMaterials();

    this.clock = new THREE.Clock();
    this._resize();
    window.addEventListener('resize', () => this._resize());
    this.setCameraPreset('aerial', true);
    this._startLoop();
  }

  rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  to3D(px, py) {
    return new THREE.Vector3((px - 377.5) * this.S, 0, (py - 532.5) * this.S);
  }

  _stdM(col, extra = {}) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: col, roughness: 0.85 }, extra));
  }

  _mk(geo, mat, x, y, z, cast = true, parent = null) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    (parent || this.scene).add(m);
    return m;
  }

  /* ---------- colour / random helpers ---------- */
  _lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  _lcg(seed) {
    let st = (seed >>> 0) || 1;
    return () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
  }
  _cm(hex, rough = 0.85, extra = {}) {          // cached material (shared by crowd etc.)
    this._matCache = this._matCache || {};
    const k = hex + '_' + rough + '_' + Object.keys(extra).join(',');
    return this._matCache[k] || (this._matCache[k] = this._stdM(hex, Object.assign({ roughness: rough }, extra)));
  }

  /* Procedural photographic sky (equirect): used for background AND image-based lighting */
  _paintSky(mode = 'day') {
    const W = 2048, H = 1024;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const R = this._lcg(mode === 'night' ? 41 : mode === 'dusk' ? 29 : 11);
    const gr = g.createLinearGradient(0, 0, 0, H);
    const glow = (x, y, r, stops) => {
      const sg = g.createRadialGradient(x, y, 0, x, y, r);
      stops.forEach(([o, col]) => sg.addColorStop(o, col));
      g.fillStyle = sg; g.fillRect(0, 0, W, H);
    };
    const clouds = (n, yLo, yHi, core, edge, spread) => {
      for (let i = 0; i < n; i++) {
        const cx = R() * W, cy = H * (yLo + Math.pow(R(), 0.8) * (yHi - yLo));
        const el = (0.5 - cy / H) * Math.PI;
        const stretch = 1 / Math.max(0.3, Math.cos(el));
        const puffs = 7 + ((R() * 9) | 0);
        for (let k = 0; k < puffs; k++) {
          const px = cx + (R() - 0.5) * spread * stretch, py = cy + (R() - 0.5) * 28;
          const ry = 10 + R() * 22, rx = (34 + R() * 70) * stretch;
          g.save(); g.translate(px, py); g.scale(rx / ry, 1);
          const rg = g.createRadialGradient(0, -ry * 0.25, 0, 0, 0, ry);
          rg.addColorStop(0, core); rg.addColorStop(0.55, edge); rg.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = rg; g.beginPath(); g.arc(0, 0, ry, 0, Math.PI * 2); g.fill();
          g.restore();
        }
      }
    };

    if (mode === 'night') {
      [[0, '#02050c'], [0.2, '#050b1c'], [0.38, '#0c1932'], [0.47, '#192a4e'], [0.495, '#2b3b63'],
       [0.505, '#0e1119'], [0.7, '#090b11'], [1, '#05060a']].forEach(([o, col]) => gr.addColorStop(o, col));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 280; i++) {                       // faint milky-way band
        const t = R(), x = t * W, y = H * (0.34 - t * 0.22 + (R() - 0.5) * 0.05), r = 30 + R() * 70;
        const rg = g.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, 'rgba(170,190,255,0.045)'); rg.addColorStop(1, 'rgba(170,190,255,0)');
        g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (let i = 0; i < 3000; i++) {                      // stars
        const x = R() * W, y = Math.pow(R(), 0.85) * H * 0.49;
        const el = (0.5 - y / H) * Math.PI, st = Math.min(5, 1 / Math.max(0.2, Math.cos(el)));
        const r = 0.5 + R() * R() * 1.6;
        g.fillStyle = 'rgba(' + (215 + R() * 40 | 0) + ',' + (222 + R() * 33 | 0) + ',255,' + (0.3 + R() * 0.7) + ')';
        g.beginPath(); g.ellipse(x, y, r * st, r, 0, 0, Math.PI * 2); g.fill();
      }
      clouds(26, 0.2, 0.44, 'rgba(70,86,125,0.22)', 'rgba(50,64,100,0.08)', 210);
      const mx = 0.3976 * W, my = 0.1972 * H;
      glow(mx, my, 260, [[0, 'rgba(210,225,255,0.55)'], [0.12, 'rgba(170,195,255,0.28)'], [1, 'rgba(120,150,230,0)']]);
      const mg = g.createRadialGradient(mx - 6, my - 6, 2, mx, my, 26);
      mg.addColorStop(0, '#fffdf2'); mg.addColorStop(1, '#d9d6c4');
      g.fillStyle = mg; g.beginPath(); g.arc(mx, my, 24, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 9; i++) {
        g.fillStyle = 'rgba(140,140,125,0.30)'; g.beginPath();
        g.arc(mx + (R() - 0.5) * 30, my + (R() - 0.5) * 30, 2 + R() * 5, 0, Math.PI * 2); g.fill();
      }
      const hz = g.createLinearGradient(0, H * 0.42, 0, H * 0.58);
      hz.addColorStop(0, 'rgba(60,78,120,0)'); hz.addColorStop(0.5, 'rgba(70,86,128,0.55)'); hz.addColorStop(1, 'rgba(20,24,40,0)');
      g.fillStyle = hz; g.fillRect(0, H * 0.42, W, H * 0.16);
    } else if (mode === 'dusk') {
      [[0, '#1b2958'], [0.2, '#3a4a86'], [0.34, '#8a6e9b'], [0.42, '#df8f72'], [0.47, '#f5b676'], [0.495, '#fbd7a0'],
       [0.505, '#8a6f5a'], [0.7, '#5b4a44'], [1, '#3b322f']].forEach(([o, col]) => gr.addColorStop(o, col));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const sx = 0.9371 * W, sy = 0.433 * H;
      glow(sx, sy, 560, [[0, 'rgba(255,240,200,1)'], [0.05, 'rgba(255,200,130,0.85)'], [0.25, 'rgba(255,150,90,0.35)'], [1, 'rgba(255,120,80,0)']]);
      clouds(80, 0.16, 0.46, 'rgba(255,176,138,0.66)', 'rgba(220,120,120,0.22)', 190);
      const hz = g.createLinearGradient(0, H * 0.40, 0, H * 0.58);
      hz.addColorStop(0, 'rgba(245,190,140,0)'); hz.addColorStop(0.5, 'rgba(250,200,150,0.85)'); hz.addColorStop(1, 'rgba(120,90,80,0)');
      g.fillStyle = hz; g.fillRect(0, H * 0.40, W, H * 0.18);
    } else {
      [[0, '#1b5aa6'], [0.18, '#3a7fc6'], [0.34, '#6fa9d8'], [0.45, '#b4d3e8'], [0.495, '#dbe7ee'],
       [0.505, '#bdb6a0'], [0.7, '#8f8872'], [1, '#6f6a58']].forEach(([o, col]) => gr.addColorStop(o, col));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      glow(0.8916 * W, 0.212 * H, 440, [[0, 'rgba(255,250,232,1)'], [0.05, 'rgba(255,244,214,0.9)'], [0.22, 'rgba(255,232,185,0.34)'], [1, 'rgba(255,225,170,0)']]);
      clouds(90, 0.14, 0.45, 'rgba(255,255,255,0.62)', 'rgba(246,249,252,0.22)', 190);
      const hz = g.createLinearGradient(0, H * 0.40, 0, H * 0.60);
      hz.addColorStop(0, 'rgba(226,236,243,0)'); hz.addColorStop(0.48, 'rgba(226,236,243,0.92)');
      hz.addColorStop(0.6, 'rgba(214,224,230,0.78)'); hz.addColorStop(1, 'rgba(200,205,200,0)');
      g.fillStyle = hz; g.fillRect(0, H * 0.40, W, H * 0.20);
    }

    const t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.encoding = THREE.sRGBEncoding;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  }

  _skyFor(mode) { return this.skies[mode] || (this.skies[mode] = this._paintSky(mode)); }
  _envFor(mode) {
    if (this.envs[mode]) return this.envs[mode];
    try {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envs[mode] = pm.fromEquirectangular(this._skyFor(mode)).texture;
      pm.dispose();
    } catch (e) { this.envs[mode] = this.envMap; }
    return this.envs[mode];
  }

  _noiseTex(mean = 225, amp = 26, size = 256, rep = 2, seed = 3) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const id = g.createImageData(size, size), d = id.data, R = this._lcg(seed);
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, mean + (R() - 0.5) * 2 * amp));
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    for (let i = 0; i < 90; i++) {                       // soft stains / unevenness
      const x = R() * size, y = R() * size, r = 14 + R() * 40;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = R() < 0.6;
      rg.addColorStop(0, dark ? 'rgba(60,55,45,0.10)' : 'rgba(255,255,255,0.10)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep, rep);
    return t;
  }

  _asphaltTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const id = g.createImageData(128, 128), d = id.data, R = this._lcg(21);
    for (let i = 0; i < d.length; i += 4) {
      const grit = R() < 0.07 ? 38 : 0;                  // bright aggregate flecks
      const v = 44 + (R() - 0.5) * 20 + grit;
      d[i] = v; d[i + 1] = v + 1; d[i + 2] = v + 3; d[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  _initThree() {
    this.scene = new THREE.Scene();
    this.skyTex = this._paintSky('day');
    this.skies = { day: this.skyTex };
    this.envs = {};
    this.windU = { value: 0 };
    this._lampPts = [];
    this._lampList = [];
    this.nightMats = [];
    this.todMode = 'day';
    this.scene.background = this.skyTex;
    this.fogCol = this._lin(0xdde8ef);
    this.scene.fog = new THREE.Fog(this.fogCol, 170, 380);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);
    this._initEnvironment();

    this.cam = new THREE.PerspectiveCamera(45, 1, 0.5, 620);
    this.ctl = new THREE.OrbitControls(this.cam, this.renderer.domElement);
    this.ctl.enableDamping = true;
    this.ctl.maxPolarAngle = 1.48;
    this.ctl.maxDistance = 225;

    this.hemi = new THREE.HemisphereLight(this._lin(0xdcecff), this._lin(0x8a7a55), 0.42);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(this._lin(0xfff1d6), 2.2);
    sun.position.set(-52, 85, 42);
    sun.castShadow = true;
    const sm = Math.min(4096, this.renderer.capabilities.maxTextureSize || 2048);
    sun.shadow.mapSize.set(sm, sm);
    Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 260 });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);
    this.sun = sun;

    const nz = this._noiseTex(228, 24, 256, 2);
    this.roofMat = this._stdM(0xc4bfb3, { roughness: 0.96, map: nz });
    this.parMat = this._stdM(0x9d9382, { map: nz });
    this.slabMat = this._stdM(0xdcd9d2, { roughness: 0.8, map: nz });
    this.acMat = this._stdM(0xc9ced2, { roughness: 0.5, metalness: 0.4, envMap: this.envMap, envMapIntensity: 0.6 });
    this.darkMat = this._stdM(0x283e52, { roughness: 0.15, metalness: 0.6, envMap: this.envMap, envMapIntensity: 0.9 });
    this.tankMat = this._stdM(0x2563eb, { roughness: 0.5 });
    this.lampHeadMat = this._stdM(0x3a3f46, { roughness: 0.4, metalness: 0.5, emissive: 0xffcf8a, emissiveIntensity: 0 });
    this.concMat = this._stdM(0xcfcbc2, { roughness: 0.9, map: nz });
  }

  /* Convert every material to linear-light + sRGB textures (done once per material, safe to call repeatedly) */
  _fixMaterials() {
    this._fixedSet = this._fixedSet || new WeakSet();
    const maxA = Math.min(8, this.renderer.capabilities.getMaxAnisotropy ? this.renderer.capabilities.getMaxAnisotropy() : 4);
    this.scene.traverse(o => {
      const ms = o.material;
      if (!ms) return;
      (Array.isArray(ms) ? ms : [ms]).forEach(m => {
        if (!m || this._fixedSet.has(m)) return;
        this._fixedSet.add(m);
        if (m.isShaderMaterial) return;
        if (m.color) m.color.convertSRGBToLinear();
        if (m.emissive) m.emissive.convertSRGBToLinear();
        ['map', 'emissiveMap'].forEach(k => {
          const t = m[k];
          if (t && t.encoding !== THREE.sRGBEncoding) { t.encoding = THREE.sRGBEncoding; t.needsUpdate = true; m.needsUpdate = true; }
        });
        if (m.map && m.map.anisotropy < maxA) { m.map.anisotropy = maxA; m.map.needsUpdate = true; }
        if (m.isMeshStandardMaterial && !m.envMap) m.envMapIntensity = 0.55;
        if (!m.isMeshStandardMaterial) m.toneMapped = false;   // labels, route ribbons, overlays stay crisp
      });
    });
  }

  /* GPU wind: bends grass / foliage / flowers in the vertex shader (no CPU cost) */
  _windify(mat, kind) {
    const U = this.windU;
    const BODY = {
      grass: 'float bend = clamp(position.y / 0.07, 0.0, 1.0); bend *= bend;\n' +
             'transformed.x += (sin(uTime*1.9+ph)*0.6 + sin(uTime*4.3+ph*2.1)*0.25) * gust * 0.032 * bend;\n' +
             'transformed.z += cos(uTime*1.5+ph*0.8) * gust * 0.022 * bend;',
      crown: 'transformed.x += (sin(uTime*1.2+ph)*0.6 + sin(uTime*2.6+ph*1.7)*0.3) * gust * 0.035;\n' +
             'transformed.z += cos(uTime*1.0+ph*0.9) * gust * 0.025;\n' +
             'transformed += normal * sin(uTime*5.0 + position.x*21.0 + position.y*17.0 + ph) * 0.010 * gust;',
      trunk: 'float hb = clamp((position.y + 0.425) / 0.85, 0.0, 1.0);\n' +
             'transformed.x += sin(uTime*1.2+ph) * gust * 0.02 * hb * hb;',
      flower: 'transformed.x += sin(uTime*2.2+ph) * gust * 0.012;\n' +
              'transformed.z += cos(uTime*1.8+ph) * gust * 0.010;'
    }[kind];
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = U;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n' +
        '#ifdef USE_INSTANCING\n vec3 iP = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);\n#else\n vec3 iP = vec3(0.0);\n#endif\n' +
        'float gust = 0.65 + 0.35 * sin(uTime*0.35 + iP.x*0.05);\n' +
        'float ph = iP.x*1.7 + iP.z*1.3;\n' + BODY + '\n');
      if (kind === 'grass') {            // blades are two-sided but must be lit like turf (normal always up)
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\n normal = normalize( vNormal );');
      }
    };
    mat.customProgramCacheKey = () => 'wind_' + kind;
  }

  _wrapForColor() {
    ['drawRoutes', 'rebuildGraphOverlay'].forEach(n => {
      const orig = this[n] && this[n].bind(this);
      if (!orig) return;
      this[n] = (...a) => { const r = orig(...a); this._fixMaterials(); return r; };
    });
  }

  _paverTex(r, gn, b, mortar = '#22262b') {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = mortar; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 16; y++) {
      for (let x = -1; x < 9; x++) {
        const k = 0.86 + this.rnd() * 0.28;
        g.fillStyle = `rgb(${Math.min(255, r * k) | 0},${Math.min(255, gn * k) | 0},${Math.min(255, b * k) | 0})`;
        g.fillRect(x * 16 + (y % 2) * 8 + 1, y * 8 + 1, 14, 6);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }

  _paintGroundCanvas() {
    const c = document.createElement('canvas');
    c.width = 1510; c.height = 2130;
    const g = c.getContext('2d');
    g.scale(2, 2);

    g.fillStyle = '#baa076';
    g.fillRect(0, 0, 755, 1065);
    for (let i = 0; i < 7000; i++) {
      const v = 140 + (this.rnd() * 55 | 0);
      g.fillStyle = `rgba(${v},${v - 20},${v - 55},.25)`;
      g.fillRect(this.rnd() * 755, this.rnd() * 1065, 2, 2);
    }

    const poly = (pts, col) => {
      g.fillStyle = col; g.beginPath();
      pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.closePath(); g.fill();
    };
    const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

    const mainLawn = [[440, 282], [518, 300], [508, 470], [472, 600], [425, 622], [392, 600], [400, 500], [410, 400]];
    poly(mainLawn, '#6ca346');
    g.save();
    g.beginPath(); mainLawn.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.clip();
    g.fillStyle = 'rgba(255,255,255,.07)';
    for (let y = 260; y < 640; y += 14) g.fillRect(380, y, 160, 7);
    g.restore();
    poly([[395, 600], [470, 600], [480, 640], [440, 662], [395, 640]], '#75ad4e');

    rect(264, 343, 68, 126, '#4e9141');
    g.strokeStyle = 'rgba(255,255,255,.88)'; g.lineWidth = 1.2;
    g.strokeRect(270, 349, 56, 114);
    g.beginPath(); g.moveTo(270, 406); g.lineTo(326, 406); g.stroke();
    g.beginPath(); g.arc(298, 406, 8.5, 0, Math.PI * 2); g.stroke();

    poly([[130, 540], [205, 540], [205, 480], [250, 480], [250, 570], [268, 570], [268, 618], [130, 618]], '#bc794e');
    rect(138, 560, 58, 46, '#2d5da3');
    g.strokeStyle = '#fff'; g.strokeRect(143, 565, 48, 36);
    rect(206, 588, 62, 18, '#4f8f5a');
    rect(212, 492, 40, 48, '#d9bb8d');

    PARKING_LOTS.forEach(([id, x, y, w, h, kind]) => {
      rect(x - 1.2, y - 1.2, w + 2.4, h + 2.4, '#aaa79e');           // concrete kerb
      rect(x, y, w, h, '#4a4c4f');                                    // asphalt
      const RL = this._lcg((x * 7 + y * 13) | 0);
      for (let i = 0; i < 26; i++) {                                  // oil stains, patches, wear
        const sx = x + RL() * w, sy = y + RL() * h, r = 0.8 + RL() * 2.6;
        const rg = g.createRadialGradient(sx, sy, 0, sx, sy, r);
        rg.addColorStop(0, RL() < 0.7 ? 'rgba(12,12,14,0.35)' : 'rgba(120,120,118,0.22)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.fillRect(sx - r, sy - r, r * 2, r * 2);
      }
      const L = this._lotLayout(x, y, w, h, kind);
      g.strokeStyle = 'rgba(236,236,228,.9)'; g.lineWidth = 0.34;
      L.lines.forEach(([x1, y1, x2, y2]) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); });
      g.fillStyle = 'rgba(236,236,228,.75)';
      L.arrows.forEach(a => {
        const d = a.dir;
        g.beginPath();
        g.moveTo(a.x - d * 2.2, a.y - 0.25); g.lineTo(a.x + d * 0.8, a.y - 0.25); g.lineTo(a.x + d * 0.8, a.y - 1.0);
        g.lineTo(a.x + d * 2.6, a.y); g.lineTo(a.x + d * 0.8, a.y + 1.0); g.lineTo(a.x + d * 0.8, a.y + 0.25);
        g.lineTo(a.x - d * 2.2, a.y + 0.25); g.closePath(); g.fill();
      });
    });

    rect(366, 485, 12, 70, '#7a5ea8');
    rect(565, 222, 12, 75, '#7a5ea8');
    rect(285, 660, 170, 72, '#d2c9b6');
    rect(210, 676, 74, 58, '#d4cbb8');
    rect(372, 262, 73, 85, '#2b3036');
    g.beginPath(); g.arc(352, 630, 31, 0, Math.PI * 2);
    g.lineWidth = 14; g.strokeStyle = '#a9aeb2'; g.stroke();

    // large-scale mottling + per-pixel grain so lawns / soil read as natural surfaces
    const R = this._lcg(5);
    for (let i = 0; i < 2200; i++) {
      const x = R() * 755, y = R() * 1065, r = 6 + R() * 22;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, R() < 0.5 ? 'rgba(30,50,15,0.07)' : 'rgba(235,240,170,0.06)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (R() - 0.5) * 18;
      d[i] += n; d[i + 1] += n * 1.05; d[i + 2] += n * 0.8;
    }
    g.putImageData(img, 0, 0);
    const gt = new THREE.CanvasTexture(c);
    gt.encoding = THREE.sRGBEncoding;
    return gt;
  }

  _buildGround() {
    const W = CAMPUS_CONFIG.mapWidth * this.S;
    const H = CAMPUS_CONFIG.mapHeight * this.S;
    this.gTexReal = this._paintGroundCanvas();
    this.gTexReal.anisotropy = 8;
    this.gTexMap = (typeof MAP_IMG !== 'undefined') ? new THREE.TextureLoader().load(MAP_IMG) : this.gTexReal;
    this.gTexMap.encoding = THREE.sRGBEncoding;

    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: this.gTexReal, roughness: 1 })
    );
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    const soil = new THREE.Mesh(
      new THREE.PlaneGeometry(310, 310).rotateX(-Math.PI / 2),
      this._stdM(0xb29a6f, { roughness: 1 })
    );
    soil.position.y = -0.05;
    soil.receiveShadow = true;
    this.scene.add(soil);
  }

  _strip(ax, ay, bx, by, w, h, mat, y) {
    const A = this.to3D(ax, ay), B = this.to3D(bx, by);
    const m = new THREE.Mesh(new THREE.BoxGeometry(A.distanceTo(B), h, w), mat);
    m.position.set((A.x + B.x) / 2, y, (A.z + B.z) / 2);
    m.rotation.y = -Math.atan2(B.z - A.z, B.x - A.x);
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  _buildRoadsAndMainAvenue() {
    const asphTex = this._asphaltTex();
    const aveTex = this._paverTex(34, 38, 44, '#14171a');
    const footTex = this._paverTex(58, 63, 70, '#272b30');
    const kerbM = this._stdM(0xc4c7cc);
    const blueTotem = this._stdM(0x1d4ed8, { roughness: 0.35, metalness: 0.2 });
    const tealFence = this._stdM(0x0f766e, { roughness: 0.8 });
    const poleM = this._stdM(0x475569);
    const wid = { ave: 2.4, r: 1.25, f: 0.7 };

    const pavMat = (tex, L, w) => {
      const t = tex.clone(); t.needsUpdate = true;
      t.repeat.set(Math.max(1, L / 0.7), Math.max(1, w / 0.7));
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.88 });
    };

    this.graph.edges.forEach(e => {
      const A = NODES[e.a], B = NODES[e.b];
      const k = e.isAve ? 'ave' : e.kind;
      const L = Math.hypot(A[1] - B[1], A[2] - B[2]) * this.S;
      const mat = k === 'ave' ? pavMat(aveTex, L, wid.ave) : (k === 'r' ? pavMat(asphTex, L, wid.r) : pavMat(footTex, L, wid.f));
      const hh = 0.046 + (e.i % 5) * 0.0005;
      this._strip(A[1], A[2], B[1], B[2], wid[k], hh, mat, hh / 2);

      if (e.isAve) {
        const dx = B[1] - A[1], dy = B[2] - A[2], Lp = Math.hypot(dx, dy) || 1;
        const nx = -dy / Lp, ny = dx / Lp;
        const offK = (wid.ave / 2 + 0.05) / this.S;
        [-1, 1].forEach(s => this._strip(A[1] + nx * offK * s, A[2] + ny * offK * s, B[1] + nx * offK * s, B[2] + ny * offK * s, 0.09, 0.08, kerbM, 0.04));
        this._strip(A[1] + nx * 14.5, A[2] + ny * 14.5, B[1] + nx * 14.5, B[2] + ny * 14.5, 0.06, 0.26, tealFence, 0.13);
        for (let d = 14; d < Lp - 8; d += 44) {
          const p = this.to3D(A[1] + (dx / Lp) * d - nx * 16.5, A[2] + (dy / Lp) * d - ny * 16.5);
          this._mk(new THREE.BoxGeometry(0.36, 0.08, 0.36), kerbM, p.x, 0.04, p.z);
          const tot = this._mk(new THREE.BoxGeometry(0.08, 0.72, 0.32), blueTotem, p.x, 0.42, p.z);
          tot.rotation.y = -Math.atan2(dy, dx);
        }
        for (let d = 18; d < Lp - 10; d += 42) {
          const p = this.to3D(A[1] + (dx / Lp) * d + nx * 12.8, A[2] + (dy / Lp) * d + ny * 12.8);
          this._mk(new THREE.CylinderGeometry(0.024, 0.036, 1.55, 6), poleM, p.x, 0.78, p.z);
          this._mk(new THREE.BoxGeometry(0.36, 0.03, 0.04), poleM, p.x - 0.16, 1.54, p.z, false);
          this._lampPts.push(new THREE.Vector3(p.x - 0.30, 1.5, p.z));
        }
      }
    });
  }

  /* Photographic-style facade: colour map + packed (R bump | G roughness | B metalness) map.
     Glass is smooth + reflective, plaster is rough, frames are semi-metal. */
  _facadeBase(style) {
    this._facBase = this._facBase || {};
    if (this._facBase[style]) return this._facBase[style];
    const W = 1024, H = 128;
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    const cc = mk(), pc = mk(), ec = mk();
    const gc = cc.getContext('2d'), gp = pc.getContext('2d'), ge = ec.getContext('2d');
    ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
    const R = this._lcg(100 + style);
    const box = (x, y, w, h, col, pk) => {
      gc.fillStyle = col; gc.fillRect(x, y, w, h);
      gp.fillStyle = 'rgb(' + pk + ')'; gp.fillRect(x, y, w, h);
    };
    const glass = (x, y, w, h) => {
      const gr = gc.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, '#8fb2c8'); gr.addColorStop(0.45, '#4f7288'); gr.addColorStop(1, '#2a4357');
      gc.fillStyle = gr; gc.fillRect(x, y, w, h);
      if (R() < 0.45) {                                   // interior blinds
        gc.fillStyle = 'rgba(235,235,225,0.16)';
        const top = y + 2 + R() * h * 0.3, bot = y + h * (0.5 + R() * 0.45);
        for (let yy = top; yy < bot; yy += 4) gc.fillRect(x + 1, yy, w - 2, 1.5);
      }
      gc.fillStyle = 'rgba(255,255,255,0.13)';           // sky-reflection streak
      gc.beginPath();
      const o = R() * w * 0.6;
      gc.moveTo(x + o, y + h); gc.lineTo(x + o + w * 0.28, y + h); gc.lineTo(x + o + w * 0.28 + h * 0.5, y); gc.lineTo(x + o + h * 0.5, y);
      gc.closePath(); gc.save(); gc.beginPath(); gc.rect(x, y, w, h); gc.clip(); gc.fill(); gc.restore();
      gp.fillStyle = 'rgb(92,26,160)'; gp.fillRect(x, y, w, h);
      if (R() < 0.52) {                                   // lit interior (visible at night)
        const k = R();
        ge.fillStyle = k < 0.12 ? '#cfe4ff' : k < 0.5 ? '#ffd89a' : '#ffe9c2';
        ge.fillRect(x + 1, y + 1, w - 2, h - 2);
        ge.fillStyle = 'rgba(0,0,0,0.28)'; ge.fillRect(x + 1, y + 1, w - 2, h * 0.28);
      }
    };

    // base plaster
    box(0, 0, W, H, '#ebe8df', '128,205,0');
    for (let i = 0; i < 9000; i++) {                       // plaster grain
      gc.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(70,60,45,0.05)';
      gc.fillRect(R() * W, R() * H, 1 + R() * 2, 1 + R() * 2);
    }
    for (let i = 0; i < 38; i++) {                         // rain streaks
      const x = R() * W, w = 3 + R() * 9, y0 = 20 + R() * 40;
      const sg = gc.createLinearGradient(0, y0, 0, y0 + 60);
      sg.addColorStop(0, 'rgba(90,80,65,0.10)'); sg.addColorStop(1, 'rgba(90,80,65,0)');
      gc.fillStyle = sg; gc.fillRect(x, y0, w, 60);
    }

    if (style === 0) {                                      // ribbon glazing
      box(0, 22, W, 8, '#dedcd4', '165,170,0'); box(0, 92, W, 8, '#dedcd4', '165,170,0');
      for (let x = 0; x < W; x += 64) {
        glass(x + 3, 30, 58, 62);
        box(x, 30, 3, 62, '#f3f2ee', '205,95,200');
      }
      gc.fillStyle = 'rgba(0,0,0,0.20)'; gc.fillRect(0, 100, W, 3);
    } else if (style === 1) {                               // punched windows
      for (let x = 0; x < W; x += 128) {
        box(x + 14, 22, 100, 6, '#d9d7cf', '170,170,0');                    // lintel
        box(x + 18, 28, 92, 70, '#bdbab2', '118,150,40');                   // reveal
        glass(x + 23, 33, 38, 60); glass(x + 67, 33, 38, 60);
        box(x + 61, 33, 6, 60, '#e8e7e2', '205,95,200');
        box(x + 12, 98, 104, 6, '#e1dfd8', '180,170,0');                    // sill
        gc.fillStyle = 'rgba(0,0,0,0.22)'; gc.fillRect(x + 12, 104, 104, 3);
        if (R() < 0.16) { box(x + 44, 106, 40, 10, '#cfd4d8', '170,110,170'); }   // AC unit
      }
    } else {                                                // glazing + vertical fins
      box(0, 24, W, 6, '#d8d6cf', '165,170,0'); box(0, 94, W, 6, '#d8d6cf', '165,170,0');
      for (let x = 0; x < W; x += 32) {
        glass(x + 6, 30, 22, 64);
        box(x, 26, 6, 70, '#dcdad3', '190,185,0');
        box(x + 28, 30, 4, 64, '#dcdad3', '190,185,0');
      }
      box(0, 60, W, 3, '#eceae5', '205,95,200');
    }
    // floor slab band
    box(0, 112, W, 16, '#cfccc3', '152,200,0');
    gc.fillStyle = 'rgba(0,0,0,0.20)'; gc.fillRect(0, 112, W, 2);
    gc.fillStyle = 'rgba(255,255,255,0.18)'; gc.fillRect(0, 114, W, 1);

    return (this._facBase[style] = { col: cc, pack: pc, emis: ec });
  }

  _facadeTexSet(w, floors, style) {
    const rx = Math.max(1, Math.round(w / 5.2));
    const key = style + '_' + rx + '_' + floors;
    this._facCache = this._facCache || {};
    if (this._facCache[key]) return this._facCache[key];
    const base = this._facadeBase(style);
    const mk = (cv, srgb) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, floors);
      t.anisotropy = 8;
      if (srgb) t.encoding = THREE.sRGBEncoding;
      return t;
    };
    return (this._facCache[key] = { map: mk(base.col, true), pack: mk(base.pack, false), emis: mk(base.emis, true) });
  }

  _facadeTex(w, floors, style) { return this._facadeTexSet(w, floors, style).map; }

  _facadeMat(w, floors, style) {
    const t = this._facadeTexSet(w, floors, style);
    const mat = new THREE.MeshStandardMaterial({
      map: t.map, roughnessMap: t.pack, metalnessMap: t.pack, bumpMap: t.pack, bumpScale: 0.02,
      roughness: 1, metalness: 1, envMap: this.envMap, envMapIntensity: 1.0,
      emissive: 0xffffff, emissiveMap: t.emis, emissiveIntensity: 0
    });
    this.nightMats.push({ m: mat, k: 1.1 });
    return mat;
  }

  addLabel(text, pos, bg = '#0f2229') {
    const fs = 28, h = 48;
    const m = document.createElement('canvas').getContext('2d');
    m.font = `600 ${fs}px Arial, sans-serif`;
    const w = Math.ceil(m.measureText(text).width) + 32;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.beginPath();
    g.moveTo(14, 3); g.arcTo(w - 3, 3, w - 3, h - 3, 14);
    g.arcTo(w - 3, h - 3, 3, h - 3, 14); g.arcTo(3, h - 3, 3, 3, 14);
    g.arcTo(3, 3, w - 3, 3, 14); g.fill();
    g.fillStyle = '#fff'; g.font = `600 ${fs}px Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 1);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c), depthTest: false, transparent: true
    }));
    s.scale.set(0.95 * w / h, 0.95, 1);
    s.position.copy(pos);
    s.renderOrder = 10;
    this.scene.add(s);
    this.labels.push(s);
    return s;
  }

  _textPlane(text, w, h, color, bg, font, side = THREE.DoubleSide) {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = Math.round(1024 * h / w);
    const g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
    g.fillStyle = color;
    g.font = font || `700 ${Math.round(c.height * 0.68)}px Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height / 2 + 2, c.width * 0.94);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ map: t, transparent: !bg, alphaTest: bg ? 0 : 0.35, side })
    );
  }

  _gateTitlePlane(w, h) {
    const c = document.createElement('canvas');
    c.width = 2048; c.height = Math.round(2048 * h / w);
    const g = c.getContext('2d');
    g.fillStyle = '#24292f';
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 8;
    g.strokeRect(4, 4, c.width - 8, c.height - 8);

    g.fillStyle = '#ffffff';
    g.textBaseline = 'middle';
    const engText = 'PRESIDENCY UNIVERSITY';
    const kanText = '\u0CAA\u0CCD\u0CB0\u0CC6\u0CB8\u0CBF\u0CA1\u0CC6\u0CA8\u0CCD\u0CB8\u0CBF \u0CAF\u0CC2\u0CA8\u0CBF\u0CB5\u0CB0\u0CCD\u0CB8\u0CBF\u0C9F\u0CBF';
    g.font = `800 ${Math.round(c.height * 0.54)}px Arial, sans-serif`;
    g.textAlign = 'left';
    g.fillText(engText, 48, c.height / 2, 920);
    g.fillStyle = '#94a3b8';
    g.fillRect(1018, 22, 4, c.height - 44);
    g.fillStyle = '#ffffff';
    g.font = `700 ${Math.round(c.height * 0.54)}px "Noto Sans Kannada","Nirmala UI",sans-serif`;
    g.textAlign = 'right';
    g.fillText(kanText, c.width - 48, c.height / 2 + 2, 920);

    const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.15, side: THREE.FrontSide })
    );
  }

  /* soft ambient-occlusion "contact shadow" on the ground around a footprint */
  _aoPlane(cx, cz, w, d) {
    const pad = 0.6, W = w + pad * 2, D = d + pad * 2, N = 64;
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d'), id = g.createImageData(N, N);
    const ix = (w / W) * N / 2, iy = (d / D) * N / 2, half = N / 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = Math.max(Math.abs(x + 0.5 - half) - ix, 0) / Math.max(1, half - ix);
      const dy = Math.max(Math.abs(y + 0.5 - half) - iy, 0) / Math.max(1, half - iy);
      const a = Math.pow(Math.max(0, 1 - Math.hypot(dx, dy)), 2);
      const v = (a * 255) | 0, o = (y * N + x) * 4;
      id.data[o] = id.data[o + 1] = id.data[o + 2] = v; id.data[o + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0.5, alphaMap: new THREE.CanvasTexture(cv),
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), mat);
    m.position.set(cx, 0.055, cz);
    m.renderOrder = 1;
    this.scene.add(m);
    return m;
  }

  _buildBuildings() {
    const FL = 0.42;
    const accents = [0xe8590c, 0xf0c808, 0xd62828, 0x1e6fe0];
    const solarMat = this._stdM(0x1e3a5f, { roughness: 0.2, metalness: 0.7, envMap: this.envMap, envMapIntensity: 0.9 });

    BUILDINGS.forEach(([id, x, y, w, h, fl], idx) => {
      const bw = w * this.S, bd = h * this.S;
      const c = this.to3D(x + w / 2, y + h / 2);
      const baseFl = fl >= 4 ? fl - 1 : fl;
      const bh = baseFl * FL;
      const st = idx % 3;

      const mz = this._facadeMat(bw, baseFl, st);
      const mx = this._facadeMat(bd, baseFl, st);
      const core = this._mk(new THREE.BoxGeometry(bw, bh, bd), [mx, mx, this.roofMat, this.parMat, mz, mz], c.x, bh / 2, c.z);
      core.userData.id = id;
      this._aoPlane(c.x, c.z, bw, bd);
      this.bMeshes.push(core);
      this.bById[id] = core;

      let topY = bh;
      if (fl >= 4) {
        const tw = bw * 0.72, td = bd * 0.8;
        const t1 = this._facadeMat(tw, 1, st);
        const t2 = this._facadeMat(td, 1, st);
        const up = this._mk(new THREE.BoxGeometry(tw, FL, td), [t2, t2, this.roofMat, this.parMat, t1, t1], c.x, bh + FL / 2, c.z);
        up.userData.id = id;
        this.bMeshes.push(up);
        topY = bh + FL;
      }

      for (let k = 1; k < baseFl; k++) {
        this._mk(new THREE.BoxGeometry(bw + 0.08, 0.032, bd + 0.08), this.slabMat, c.x, k * FL, c.z, false);
      }
      this._mk(new THREE.BoxGeometry(bw + 0.08, 0.09, bd + 0.08), this.slabMat, c.x, bh + 0.02, c.z);
      this._mk(new THREE.CylinderGeometry(0.22, 0.22, 0.36, 12), this.tankMat, c.x + bw * 0.25, topY + 0.22, c.z - bd * 0.2);

      if (['D', 'E', 'F', 'L', 'J', 'K'].includes(id)) {
        for (let k = 1; k <= 3; k++) {
          this._mk(new THREE.BoxGeometry(0.22, 0.26, 0.04), this._stdM(accents[(k + idx) % 4]), c.x - bw / 2 + 0.45, k * FL + 0.2, c.z + bd / 2 + 0.03, false);
        }
      }
      if (fl >= 3 && id !== 'HR') {
        const sp = this._mk(new THREE.BoxGeometry(bw * 0.55, 0.02, bd * 0.32), solarMat, c.x - bw * 0.1, topY + 0.08, c.z, false);
        sp.rotation.x = -0.25;
      }

      const lblText = id.length <= 2 ? id + ' Block' : this.graph.nameOf(id).split(' / ')[0];
      const lblY = id === 'ADM' ? topY + 0.95 : (id === 'REG' ? topY + 2.15 : topY + 1.45);
      const lblZ = id === 'ADM' ? c.z + 0.35 : (id === 'REG' ? c.z - 0.15 : c.z);
      this.addLabel(lblText, new THREE.Vector3(c.x, lblY, lblZ));
    });
  }

  /* Image-based lighting from the procedural sky -> realistic reflections on glass, metal, water */
  _initEnvironment() {
    this.envMap = null;
    try {
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envMap = pm.fromEquirectangular(this.skyTex).texture;
      pm.dispose();
      this.scene.environment = this.envMap;
      this.envs.day = this.envMap;
    } catch (e) { this.envMap = null; }
  }

  /* Stair core, lift shaft (with moving cabin), entrance canopy and roof head-houses on every block */
  _buildBlockCores() {
    const FL = 0.42;
    const glass = new THREE.MeshStandardMaterial({ color: 0x5fa8d3, roughness: 0.08, metalness: 0.55, transparent: true, opacity: 0.62, envMap: this.envMap, envMapIntensity: 1.2, emissive: 0xffe0a8, emissiveIntensity: 0 });
    this.nightMats.push({ m: glass, k: 0.5 });
    const steel = this._stdM(0xbfc5ca, { roughness: 0.3, metalness: 0.85, envMap: this.envMap, envMapIntensity: 0.9 });
    const frame = this._stdM(0x3a4650, { roughness: 0.5, metalness: 0.5 });
    const cabinM = this._stdM(0xf2b01e, { roughness: 0.4, metalness: 0.3, emissive: 0x4a3200 });
    const canopyM = this._stdM(0x2f3d4a, { roughness: 0.45, metalness: 0.3 });

    BUILDINGS.forEach(([id, x, y, w, h, fl]) => {
      const ib = (typeof IndoorRegistry !== 'undefined') ? IndoorRegistry.get(id) : null;
      if (!ib) return;
      const bw = w * this.S, bd = h * this.S;
      const c = this.to3D(x + w / 2, y + h / 2);
      const baseFl = fl >= 4 ? fl - 1 : fl;
      const bh = baseFl * FL;
      const topY = fl >= 4 ? bh + FL : bh;
      const zf = c.z + bd / 2 + 0.035;               // south (front) face

      // stair core: vertical glass strip with diagonal flights (west end)
      const sx = c.x - bw / 2 + 0.3;
      this._mk(new THREE.BoxGeometry(0.34, bh, 0.05), glass, sx, bh / 2, zf, false);
      for (let k = 0; k < baseFl; k++) {
        [1, -1].forEach(sg => {
          const d = this._mk(new THREE.BoxGeometry(0.4, 0.012, 0.012), frame, sx, k * FL + FL * (sg > 0 ? 0.33 : 0.7), zf + 0.03, false);
          d.rotation.z = sg * 0.62;
        });
      }
      this._mk(new THREE.BoxGeometry(0.04, bh, 0.07), frame, sx - 0.19, bh / 2, zf, false);
      this._mk(new THREE.BoxGeometry(0.04, bh, 0.07), frame, sx + 0.19, bh / 2, zf, false);
      this._mk(new THREE.BoxGeometry(0.46, 0.3, 0.46), this.concMat, sx + 0.1, topY + 0.21, c.z + bd / 2 - 0.4);

      // lift shaft with moving cabin (east end), only for blocks that need a lift
      if (ib.hasLift) {
        const lx = c.x + bw / 2 - 0.3;
        this._mk(new THREE.BoxGeometry(0.3, bh, 0.05), glass, lx, bh / 2, zf, false);
        [-0.16, 0.16].forEach(o => this._mk(new THREE.BoxGeometry(0.035, bh, 0.07), steel, lx + o, bh / 2, zf, false));
        const cab = this._mk(new THREE.BoxGeometry(0.2, 0.3, 0.06), cabinM, lx, 0.2, zf + 0.01, false);
        cab.userData = { base: 0.2, range: Math.max(0.1, bh - 0.45), ph: this.rnd() * 6.28, sp: 0.35 + this.rnd() * 0.25 };
        this.cabins.push(cab);
        this._mk(new THREE.BoxGeometry(0.42, 0.28, 0.42), this.concMat, lx - 0.05, topY + 0.2, c.z + bd / 2 - 0.4);
      }

      // entrance canopy + glass doors (south, middle) -- matches the indoor entrance
      const ex = c.x + (ib.nodes['ENT'].x / ib.Lx) * bw;
      this._mk(new THREE.BoxGeometry(0.95, 0.035, 0.4), canopyM, ex, 0.3, zf + 0.15, true);
      [-0.42, 0.42].forEach(o => this._mk(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 8), steel, ex + o, 0.15, zf + 0.32, true));
      this._mk(new THREE.BoxGeometry(0.62, 0.26, 0.04), glass, ex, 0.13, zf, false);
      this._mk(new THREE.BoxGeometry(bw + 0.03, 0.06, bd + 0.03), this.slabMat, c.x, topY + 0.03, c.z, false);
    });
  }

  _buildCurvedGate(id, W, title) {
    const p = this.to3D(NODES[id][1], NODES[id][2]);
    const grp = new THREE.Group();
    grp.position.set(p.x, 0, p.z);
    this.scene.add(grp);

    const gray = this._stdM(0xc2c7ca, { metalness: 0.35, roughness: 0.45 });
    const gran = this._stdM(0x4b4f52, { roughness: 0.6 });
    const light = this._stdM(0xdfe3e5, { roughness: 0.5 });
    const R = W * 1.3, n = 9, span = W / R;

    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n - 0.5) * span;
      const sg = new THREE.Group();
      sg.position.set(R * Math.sin(a), 0, R * (1 - Math.cos(a)));
      sg.rotation.y = -a;
      grp.add(sg);
      const L = (W / n) * 1.08;
      this._mk(new THREE.BoxGeometry(L, 0.12, 2.5), gray, 0, 2.7, 0, true, sg);
      this._mk(new THREE.BoxGeometry(L, 0.4, 0.1), light, 0, 2.82, -1.25, true, sg);
      this._mk(new THREE.BoxGeometry(L, 0.2, 0.58), gran, 0, 1.95, -0.2, true, sg);
      if (i % 2 === 0) this._mk(new THREE.CylinderGeometry(0.06, 0.07, 2.6, 8), light, 0, 1.3, 0.7, true, sg);
    }
    [-1, 1].forEach(s => {
      const a = s * span * 0.47;
      const pier = this._mk(new THREE.BoxGeometry(0.9, 2.7, 1.1), gran, R * Math.sin(a), 1.35, R * (1 - Math.cos(a)) - 0.2, true, grp);
      pier.rotation.y = -a;
    });

    const lw = W * 0.94, lh = lw * 0.1;
    // Solid fascia mounting bar + single-sided front/back plates prevent any text mirroring or Z-fighting
    this._mk(new THREE.BoxGeometry(lw + 0.16, lh + 0.12, 0.28), gran, 0, 3.36, -0.58, true, grp);
    const fr = title === 'PRESIDENCY UNIVERSITY'
      ? this._gateTitlePlane(lw, lh)
      : this._textPlane(title, lw, lh, '#ffffff', '#24292f', null, THREE.FrontSide);
    fr.position.set(0, 3.36, -0.43); grp.add(fr);
    const bk = fr.clone(); bk.rotation.y = Math.PI; bk.position.z = -0.73; grp.add(bk);

    this._mk(new THREE.BoxGeometry(1, 1, 1), light, W / 2 + 1.1, 0.5, 0.6, true, grp);
    this._mk(new THREE.BoxGeometry(0.12, 0.55, 0.12), this._stdM(0xe8590c), -W / 2 + 1.2, 0.28, 1.4, true, grp);
    this._mk(new THREE.BoxGeometry(2.2, 0.05, 0.05), this._stdM(0xf5f5f5), -W / 2 + 2.3, 0.55, 1.4, true, grp);
  }

  _buildGatesAndHRBlock() {
    this._buildCurvedGate('MG', 9.6, 'PRESIDENCY UNIVERSITY');
    this._buildCurvedGate('G2', 5.6, 'GATE 2');
    this.addLabel('Main Gate', this.to3D(420, 275).add(new THREE.Vector3(0, 5.1, 0)), '#7a1f1f');
    this.addLabel('Gate 2', this.to3D(545, 300).add(new THREE.Vector3(0, 4.2, 0)), '#7a1f1f');

    const o = this.to3D(335, 705), W = 5.0, Dp = 2.0, Hc = 2.5, zf = o.z - Dp;
    const grey = this._stdM(0xa9b0b6, { metalness: 0.55, roughness: 0.35 });
    const deck = this._mk(new THREE.BoxGeometry(W, 0.12, Dp), grey, o.x, Hc, o.z - Dp / 2);
    deck.userData.id = 'HR'; this.bMeshes.push(deck);
    for (let i = 0; i < 5; i++) {
      const x = o.x - W / 2 + 0.5 + i * (W - 1) / 4;
      this._mk(new THREE.CylinderGeometry(0.12, 0.05, Hc - 0.15, 8), grey, x, (Hc - 0.15) / 2, zf + 0.35);
    }
    this._mk(
      new THREE.BoxGeometry(W, Hc, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x8fb7d1, transparent: true, opacity: 0.45, metalness: 0.7, roughness: 0.08 }),
      o.x, Hc / 2, o.z - 0.03, false
    );
    const wall = this._mk(new THREE.BoxGeometry(1.6, Hc + 1.1, Dp), this._stdM(0xf3f2ee), o.x - W / 2 - 0.8, (Hc + 1.1) / 2, o.z - Dp / 2);
    const sign = this._textPlane('PRESIDENCY UNIVERSITY', 1.5, 0.45, '#5b6268', '#f3f2ee');
    sign.position.set(wall.position.x, 1.7, zf - 0.02); sign.rotation.y = Math.PI;
    this.scene.add(sign);

    const mb = this.bById.MBA;
    if (mb) {
      const nm2 = this._textPlane('SCHOOL OF MANAGEMENT', 3.4, 0.32, '#1a56a0', '#ffffff', '700 80px Arial');
      nm2.position.set(mb.position.x, 1.0, mb.position.z - 1.54);
      nm2.rotation.y = Math.PI;
      this.scene.add(nm2);
    }

    // Grand entrance porticos for enlarged Admission Block (ADM) & Registrar's Office (REG)
    [
      { id: 'ADM', x: 232, y: 688, title: 'ADMISSION BLOCK', bg: '#122b36' },
      { id: 'REG', x: 262, y: 688, title: "REGISTRAR'S OFFICE", bg: '#1e3a5f' }
    ].forEach(cfg => {
      const gp = this.to3D(cfg.x, cfg.y);
      const can = this._mk(new THREE.BoxGeometry(2.3, 0.08, 0.85), grey, gp.x, 0.92, gp.z - 0.42);
      can.userData.id = cfg.id; this.bMeshes.push(can);
      [-0.95, 0.95].forEach(dx => {
        this._mk(new THREE.CylinderGeometry(0.055, 0.065, 0.88, 10), grey, gp.x + dx, 0.44, gp.z - 0.72);
      });
      this._mk(
        new THREE.BoxGeometry(1.75, 0.78, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x6ea8c9, transparent: true, opacity: 0.52, metalness: 0.65, roughness: 0.12 }),
        gp.x, 0.39, gp.z - 0.03, false
      );
      const pl = this._textPlane(cfg.title, 2.0, 0.24, '#ffffff', cfg.bg, '700 58px Arial', THREE.FrontSide);
      pl.position.set(gp.x, 1.06, gp.z - 0.86);
      pl.rotation.y = Math.PI;
      this.scene.add(pl);
    });
  }

  _buildFountainAndOAT() {
    const fp = this.to3D(352, 630), FS = 0.84;
    this.waterRipples = [];
    this.fountainMist = [];

    // Stepped plaza apron & landscaped outer ring
    [
      [2.34, 0.04, 0x7c7b74],
      [2.18, 0.07, 0x5c9640],
      [1.92, 0.10, 0xdad5cb],
      [1.68, 0.16, 0x629e44]
    ].forEach(([r, h, col]) => {
      this._mk(new THREE.CylinderGeometry(r * FS, r * FS, h, 48), this._stdM(col), fp.x, h / 2, fp.z, false);
    });

    // Clipped perimeter hedges & flowers on the landscaped ring
    const shrubM = this._stdM(0x2f6d31, { roughness: 0.9 });
    const bloomA = this._stdM(0xf97316, { roughness: 0.6 });
    const bloomB = this._stdM(0xfacc15, { roughness: 0.6 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const sx = fp.x + Math.cos(a) * 2.05 * FS;
      const sz = fp.z + Math.sin(a) * 2.05 * FS;
      this._mk(new THREE.SphereGeometry(0.14, 10, 8), shrubM, sx, 0.14, sz, true);
      if (i % 2 === 0) {
        this._mk(new THREE.SphereGeometry(0.055, 8, 6), i % 4 === 0 ? bloomA : bloomB, sx, 0.24, sz, false);
      }
    }

    // Courtyard perimeter bollards
    const postM = this._stdM(0x27323a, { roughness: 0.5, metalness: 0.4 });
    const glowM = new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffb347, emissiveIntensity: 0.65, roughness: 0.2 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.25;
      const bx = fp.x + Math.cos(a) * 1.78 * FS;
      const bz = fp.z + Math.sin(a) * 1.78 * FS;
      this._mk(new THREE.CylinderGeometry(0.04, 0.048, 0.34, 8), postM, bx, 0.22, bz, true);
      this._mk(new THREE.CylinderGeometry(0.042, 0.042, 0.08, 8), glowM, bx, 0.40, bz, false);
    }

    // Marble outer basin wall, coping torus rim & deep turquoise pool
    const marbleM = this._stdM(0xf1efe8, { roughness: 0.38, metalness: 0.08 });
    const stoneM = this._stdM(0xe4e0d6, { roughness: 0.45 });
    this._mk(new THREE.CylinderGeometry(1.44 * FS, 1.48 * FS, 0.34, 48), marbleM, fp.x, 0.20, fp.z, true);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.41 * FS, 0.085, 14, 48), marbleM);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(fp.x, 0.38, fp.z);
    rim.castShadow = true; rim.receiveShadow = true;
    this.scene.add(rim);

    // Deep basin bed + shimmering water disc
    this._mk(new THREE.CylinderGeometry(1.32 * FS, 1.32 * FS, 0.08, 40), this._stdM(0x164e54, { roughness: 0.6 }), fp.x, 0.24, fp.z, false);
    this.water = this._mk(
      new THREE.CylinderGeometry(1.34 * FS, 1.34 * FS, 0.04, 48),
      this._stdM(0x2fa8b8, { roughness: 0.04, metalness: 0.55, transparent: true, opacity: 0.86, envMap: this.envMap, envMapIntensity: 1.8 }),
      fp.x, 0.33, fp.z, false
    );

    // Expanding surface ripple rings
    const rippleM = new THREE.MeshBasicMaterial({ color: 0xdcf7ff, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 3; i++) {
      const rp = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.014, 6, 36), rippleM.clone());
      rp.rotation.x = Math.PI / 2;
      rp.position.set(fp.x, 0.355, fp.z);
      rp.userData.ph = i / 3;
      this.scene.add(rp);
      this.waterRipples.push(rp);
    }

    // Two-tier carved pedestal & sculpted LatheGeometry bowls
    this._mk(new THREE.CylinderGeometry(0.32, 0.40, 0.28, 20), stoneM, fp.x, 0.42, fp.z, true);
    this._mk(new THREE.CylinderGeometry(0.18, 0.24, 0.48, 20), marbleM, fp.x, 0.68, fp.z, true);

    const lowerBowlPts = [
      new THREE.Vector2(0.01, 0), new THREE.Vector2(0.24, 0.02),
      new THREE.Vector2(0.56 * FS, 0.10), new THREE.Vector2(0.76 * FS, 0.22),
      new THREE.Vector2(0.78 * FS, 0.27), new THREE.Vector2(0.70 * FS, 0.27),
      new THREE.Vector2(0.50 * FS, 0.15), new THREE.Vector2(0.01, 0.12)
    ];
    this._mk(new THREE.LatheGeometry(lowerBowlPts, 32), marbleM, fp.x, 0.72, fp.z, true);
    this._mk(
      new THREE.CylinderGeometry(0.70 * FS, 0.70 * FS, 0.03, 32),
      this._stdM(0x4bc4d4, { roughness: 0.1, transparent: true, opacity: 0.85 }),
      fp.x, 0.94, fp.z, false
    );

    this._mk(new THREE.CylinderGeometry(0.11, 0.15, 0.36, 16), marbleM, fp.x, 1.10, fp.z, true);
    const upperBowlPts = [
      new THREE.Vector2(0.01, 0), new THREE.Vector2(0.16, 0.02),
      new THREE.Vector2(0.36 * FS, 0.08), new THREE.Vector2(0.45 * FS, 0.16),
      new THREE.Vector2(0.46 * FS, 0.19), new THREE.Vector2(0.40 * FS, 0.19),
      new THREE.Vector2(0.26 * FS, 0.11), new THREE.Vector2(0.01, 0.09)
    ];
    this._mk(new THREE.LatheGeometry(upperBowlPts, 28), marbleM, fp.x, 1.21, fp.z, true);
    this._mk(
      new THREE.CylinderGeometry(0.39 * FS, 0.39 * FS, 0.025, 28),
      this._stdM(0x4bc4d4, { roughness: 0.1, transparent: true, opacity: 0.86 }),
      fp.x, 1.36, fp.z, false
    );
    this._mk(new THREE.CylinderGeometry(0.05, 0.09, 0.22, 12), stoneM, fp.x, 1.46, fp.z, true);

    // Translucent cascading waterfall curtains from both tiers
    const veilMat = new THREE.MeshBasicMaterial({ color: 0xe0f6ff, transparent: true, opacity: 0.30, side: THREE.DoubleSide });
    this._mk(new THREE.CylinderGeometry(0.72 * FS, 0.75 * FS, 0.60, 32, 1, true), veilMat, fp.x, 0.65, fp.z, false);
    this._mk(new THREE.CylinderGeometry(0.41 * FS, 0.43 * FS, 0.42, 24, 1, true), veilMat, fp.x, 1.16, fp.z, false);

    // 16 graceful parabolic outer water jets + 8 upper spill arcs
    const arcMat = new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.62 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r0 = 1.08 * FS, r1 = 0.28 * FS;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(Math.cos(a) * r0, 0.35, Math.sin(a) * r0),
        new THREE.Vector3(Math.cos(a) * 0.68 * FS, 1.28, Math.sin(a) * 0.68 * FS),
        new THREE.Vector3(Math.cos(a) * r1, 0.94, Math.sin(a) * r1)
      );
      const jet = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.017, 6, false), arcMat);
      jet.position.set(fp.x, 0, fp.z);
      jet.userData.ph = i * 0.4;
      jet.userData.baseY = 1;
      this.scene.add(jet);
      this.jets.push(jet);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(Math.cos(a) * 0.42 * FS, 1.37, Math.sin(a) * 0.42 * FS),
        new THREE.Vector3(Math.cos(a) * 0.56 * FS, 1.46, Math.sin(a) * 0.56 * FS),
        new THREE.Vector3(Math.cos(a) * 0.62 * FS, 0.96, Math.sin(a) * 0.62 * FS)
      );
      const arc = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.014, 5, false), arcMat);
      arc.position.set(fp.x, 0, fp.z);
      arc.userData.ph = i * 0.7;
      this.scene.add(arc);
      this.jets.push(arc);
    }

    // Central high geyser plume + spray droplets
    const plume = this._mk(new THREE.CylinderGeometry(0.11, 0.04, 0.85, 12), arcMat, fp.x, 1.92, fp.z, false);
    plume.userData.ph = 99;
    this.jets.push(plume);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const rad = 0.08 + (i % 3) * 0.06;
      const drop = this._mk(
        new THREE.SphereGeometry(0.032, 6, 6),
        arcMat,
        fp.x + Math.cos(a) * rad, 2.22 + (i % 3) * 0.14, fp.z + Math.sin(a) * rad,
        false
      );
      drop.userData.baseY = drop.position.y;
      drop.userData.ph = i * 0.65;
      this.fountainMist.push(drop);
    }

    this.addLabel('Fountain', new THREE.Vector3(fp.x, 3.05, fp.z), '#1d6f9a');
  }

  _buildFacilitiesAndParking() {
    const foodCfg = {
      FOOD1: { ox: 0, oz: -1.30, pw: 2.6, pd: 1.7, pergola: true },
      FOOD2: { ox: -0.2, oz: 0.55, pw: 2.0, pd: 1.35, pergola: true },
      FOOD3: { ox: 0.8, oz: 1.0, pw: 1.95, pd: 1.35, pergola: false },
      FOOD4: { ox: 0.8, oz: -0.35, pw: 2.15, pd: 1.35, pergola: true },
      FOOD5: { ox: 0.8, oz: 0.9, pw: 2.6, pd: 1.85, pergola: true }
    };
    const deckM = this._stdM(0xd4c7ad), curbM = this._stdM(0x7c786e), woodM = this._stdM(0x7a4b2a);
    const wallM = this._stdM(0xf5efe6), counterM = this._stdM(0x3e2723), glassWinM = this._stdM(0x263238);
    const roofM = this._stdM(0xc2542d), stallRoofM = this._stdM(0x0f766e), menuGlowM = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 0.5 });
    const awningM = this._stdM(0xe06028), trimM = this._stdM(0xfff8f0), poleM = this._stdM(0x37474f);
    const umbCols = [this._stdM(0xd96b27), this._stdM(0x1d6f9a), this._stdM(0xd97706)];
    const tableM = this._stdM(0xfff3e0), hedgeM = this._stdM(0x2f6d31);

    const buildBistro = (bx, bz, uIdx) => {
      this._mk(new THREE.CylinderGeometry(0.015, 0.015, 0.44, 6), poleM, bx, 0.25, bz);
      this._mk(new THREE.CylinderGeometry(0.14, 0.14, 0.025, 10), tableM, bx, 0.21, bz);
      this._mk(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 8), woodM, bx - 0.14, 0.10, bz + 0.06);
      this._mk(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 8), woodM, bx + 0.14, 0.10, bz - 0.06);
      this._mk(new THREE.ConeGeometry(0.24, 0.12, 8), umbCols[uIdx % umbCols.length], bx, 0.49, bz);
    };

    const buildPergola = (px, pz) => {
      [-0.36, 0.36].forEach(dx => [-0.26, 0.26].forEach(dz => {
        this._mk(new THREE.BoxGeometry(0.04, 0.46, 0.04), woodM, px + dx, 0.25, pz + dz);
      }));
      this._mk(new THREE.BoxGeometry(0.82, 0.035, 0.04), woodM, px, 0.48, pz - 0.26);
      this._mk(new THREE.BoxGeometry(0.82, 0.035, 0.04), woodM, px, 0.48, pz + 0.26);
      [-0.30, -0.15, 0, 0.15, 0.30].forEach(sx => {
        this._mk(new THREE.BoxGeometry(0.03, 0.03, 0.60), woodM, px + sx, 0.51, pz);
      });
      // Picnic table & two benches inside pergola
      this._mk(new THREE.BoxGeometry(0.46, 0.03, 0.24), tableM, px, 0.22, pz);
      this._mk(new THREE.BoxGeometry(0.46, 0.03, 0.09), woodM, px, 0.13, pz + 0.17);
      this._mk(new THREE.BoxGeometry(0.46, 0.03, 0.09), woodM, px, 0.13, pz - 0.17);
    };

    ['FOOD1', 'FOOD2', 'FOOD3', 'FOOD4', 'FOOD5'].forEach((id, idx) => {
      const p = this.to3D(NODES[id][1], NODES[id][2]);
      const cfg = foodCfg[id];
      const cx = p.x + cfg.ox, cz = p.z + cfg.oz;

      // Plaza floor pad + subtle stone curb
      this._mk(new THREE.BoxGeometry(cfg.pw, 0.045, cfg.pd), deckM, cx, 0.022, cz);
      this._mk(new THREE.BoxGeometry(cfg.pw + 0.06, 0.03, 0.04), curbM, cx, 0.03, cz + cfg.pd / 2);

      // Main cafe kiosk pavilion (left-rear of plaza)
      const kx = cx - 0.34, kz = cz - 0.18;
      this._mk(new THREE.BoxGeometry(0.82, 0.22, 0.56), woodM, kx, 0.15, kz);
      this._mk(new THREE.BoxGeometry(0.82, 0.32, 0.56), wallM, kx, 0.42, kz);
      this._mk(new THREE.BoxGeometry(0.62, 0.18, 0.04), glassWinM, kx, 0.37, kz + 0.29);
      this._mk(new THREE.BoxGeometry(0.68, 0.04, 0.14), counterM, kx, 0.25, kz + 0.33);
      this._mk(new THREE.BoxGeometry(0.50, 0.11, 0.03), menuGlowM, kx, 0.52, kz + 0.29, false);
      const rf = this._mk(new THREE.CylinderGeometry(0.08, 0.64, 0.24, 4), roofM, kx, 0.70, kz);
      rf.rotation.y = Math.PI / 4;
      const aw = this._mk(new THREE.BoxGeometry(0.84, 0.035, 0.32), awningM, kx, 0.49, kz + 0.35);
      aw.rotation.x = 0.28;
      [-0.24, 0, 0.24].forEach(sx => {
        const st = this._mk(new THREE.BoxGeometry(0.11, 0.04, 0.31), trimM, kx + sx, 0.496, kz + 0.35);
        st.rotation.x = 0.28;
      });
      this._mk(new THREE.BoxGeometry(0.035, 0.44, 0.035), poleM, kx - 0.34, 0.25, kz + 0.42);
      this._mk(new THREE.BoxGeometry(0.035, 0.44, 0.035), poleM, kx + 0.34, 0.25, kz + 0.42);

      // Second snack & beverage stall (right-rear of plaza)
      const sx = cx + 0.46, sz = cz - 0.20;
      this._mk(new THREE.BoxGeometry(0.54, 0.46, 0.44), wallM, sx, 0.27, sz);
      this._mk(new THREE.BoxGeometry(0.56, 0.16, 0.46), woodM, sx, 0.12, sz);
      this._mk(new THREE.BoxGeometry(0.38, 0.16, 0.04), glassWinM, sx, 0.33, sz + 0.23);
      this._mk(new THREE.BoxGeometry(0.44, 0.035, 0.10), counterM, sx, 0.23, sz + 0.25);
      const rf2 = this._mk(new THREE.CylinderGeometry(0.06, 0.44, 0.20, 4), stallRoofM, sx, 0.60, sz);
      rf2.rotation.y = Math.PI / 4;

      // Outdoor bistro seating & planter boxes along plaza front
      buildBistro(cx - 0.56, cz + cfg.pd * 0.27, idx);
      buildBistro(cx + 0.56, cz + cfg.pd * 0.26, idx + 1);
      if (cfg.pergola) {
        buildPergola(cx + (id === 'FOOD5' ? 0.08 : 0.0), cz + cfg.pd * 0.23);
      } else {
        buildBistro(cx + 0.02, cz + cfg.pd * 0.27, idx + 2);
      }

      // Perimeter shrub planter boxes
      [-cfg.pw * 0.44, cfg.pw * 0.44].forEach(pxOff => {
        this._mk(new THREE.BoxGeometry(0.14, 0.12, 0.42), curbM, cx + pxOff, 0.08, cz - cfg.pd * 0.12);
        this._mk(new THREE.BoxGeometry(0.12, 0.14, 0.38), hedgeM, cx + pxOff, 0.19, cz - cfg.pd * 0.12);
      });

      this.addLabel('🍴 ' + this.graph.nameOf(id), new THREE.Vector3(cx, 1.55, cz), '#b4531f');
    });

    const mp = this.to3D(457, 706);
    this._mk(new THREE.BoxGeometry(0.7, 0.42, 0.5), this._stdM(0xf3f6f7), mp.x, 0.21, mp.z);
    this._mk(new THREE.BoxGeometry(0.72, 0.04, 0.52), this._stdM(0xc0392b), mp.x, 0.43, mp.z);
    this.addLabel('➕ Medical Room', new THREE.Vector3(mp.x, 1.35, mp.z), '#b02a37');

    [[371, 505], [371, 540], [571, 250], [571, 280]].forEach(([bx, by]) => {
      const p = this.to3D(bx, by);
      this._mk(new THREE.BoxGeometry(0.24, 0.24, 0.78), this._stdM(0xf4f4f1), p.x, 0.2, p.z);
      this._mk(new THREE.BoxGeometry(0.25, 0.06, 0.78), this._stdM(0x1d4f91), p.x, 0.12, p.z);
    });

    this.addLabel('📚 Library', this.to3D(418, 700).add(new THREE.Vector3(0, 1.9, 0)), '#6a2c91');
    this.addLabel('🏧 ATM', this.to3D(436, 700).add(new THREE.Vector3(0, 1.85, 0)), '#8a2a2a');
    this.addLabel('Football Court', this.to3D(298, 406).add(new THREE.Vector3(0, 1.9, 0)), '#2f6d2f');
    this.addLabel('Basketball Court', this.to3D(165, 585).add(new THREE.Vector3(0, 1.3, 0)), '#2f6d2f');
    this.addLabel('🚌 Bus Boarding', this.to3D(388, 520).add(new THREE.Vector3(0, 1.5, 0)), '#5b3f8c');

    this._buildParking();
  }

  /* shared lot layout: rows of bays back-to-back with aisles (used for ground paint AND vehicle placement) */
  _lotLayout(x, y, w, h, kind) {
    const bike = kind === 'bike';
    const bw = bike ? 1.55 : 3.5, bd = bike ? 3.3 : 6.2, aisle = bike ? 4.4 : 6.6, m = 2.2;
    const seq = ['A', 'aisle', 'B'];
    let rows = [], yy = y + m, k = 0;
    for (;;) {
      const t = seq[k % 3], dh = t === 'aisle' ? aisle : bd;
      if (yy + dh > y + h - m) break;
      rows.push({ t, y: yy, h: dh }); yy += dh; k++;
    }
    while (rows.length && rows[rows.length - 1].t !== 'B') rows.pop();
    const out = { bays: [], lines: [], arrows: [], rows, bw, bd };
    if (!rows.length) return out;
    const last = rows[rows.length - 1];
    const shift = ((y + h) - (last.y + last.h) - (rows[0].y - y)) / 2;
    rows.forEach(r => { r.y += shift; });
    const nb = Math.max(1, Math.floor((w - 2 * m) / bw)), x0 = x + (w - nb * bw) / 2;
    let ai = 0;
    rows.forEach(r => {
      if (r.t === 'aisle') {
        for (let ax = x0 + 8; ax < x0 + nb * bw - 6; ax += 22) out.arrows.push({ x: ax, y: r.y + r.h / 2, dir: ai % 2 ? 1 : -1 });
        ai++; return;
      }
      for (let i = 0; i <= nb; i++) out.lines.push([x0 + i * bw, r.y, x0 + i * bw, r.y + r.h]);
      for (let i = 0; i < nb; i++) out.bays.push({ x: x0 + (i + 0.5) * bw, y: r.y + r.h / 2, fz: r.t === 'A' ? 1 : -1 });
    });
    return out;
  }

  _mergeGeos(list) {
    const L = list.map(g => g.index ? g.toNonIndexed() : g);
    let n = 0; L.forEach(g => { n += g.attributes.position.count; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    let o = 0;
    L.forEach(g => {
      pos.set(g.attributes.position.array, o * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
      o += g.attributes.position.count;
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return out;
  }

  /* Realistic parked vehicles: sculpted car bodies (glass, arches, rims, lamps) and motorbikes, bay by bay */
  _buildParking() {
    const R = this._lcg(33);
    const ex = (shape, depth, bt, bs) => {
      const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 2, curveSegments: 8 });
      g.translate(0, 0, -depth / 2);
      return g;
    };
    const W = 0.23;

    // ---- car silhouette (x = length, y = height) ----
    const lower = new THREE.Shape();
    lower.moveTo(-0.268, 0.042); lower.lineTo(0.252, 0.042);
    lower.quadraticCurveTo(0.282, 0.046, 0.281, 0.078);
    lower.quadraticCurveTo(0.279, 0.104, 0.248, 0.109);
    lower.lineTo(0.135, 0.118); lower.lineTo(-0.205, 0.118);
    lower.quadraticCurveTo(-0.274, 0.113, -0.278, 0.084);
    lower.quadraticCurveTo(-0.28, 0.05, -0.268, 0.042);
    const cab = new THREE.Shape();
    cab.moveTo(-0.215, 0.115); cab.lineTo(-0.158, 0.186); cab.lineTo(0.058, 0.189); cab.lineTo(0.138, 0.118);
    const roof = new THREE.Shape();
    roof.moveTo(-0.162, 0.183); roof.lineTo(0.052, 0.186); roof.lineTo(0.05, 0.195); roof.lineTo(-0.152, 0.192);

    const carBodyG = this._mergeGeos([ex(lower, W - 0.02, 0.01, 0.008), ex(roof, W * 0.78, 0.003, 0.003)]);
    const carGlassG = ex(cab, W * 0.88, 0.002, 0.002);
    const tireG = new THREE.CylinderGeometry(0.038, 0.038, 0.026, 18).rotateX(Math.PI / 2);
    const rimG = new THREE.CylinderGeometry(0.024, 0.024, 0.028, 10).rotateX(Math.PI / 2);
    const archG = new THREE.CylinderGeometry(0.05, 0.05, 0.004, 18).rotateX(Math.PI / 2);
    const headG = new THREE.BoxGeometry(0.008, 0.014, 0.045);

    const paint = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, envMap: this.envMap, envMapIntensity: 1.15 });
    const glassM = this._stdM(0x0c141c, { roughness: 0.04, metalness: 0.85, envMap: this.envMap, envMapIntensity: 1.3 });
    const tireM = this._stdM(0x101113, { roughness: 0.92 });
    const rimM = this._stdM(0xbcc2ca, { roughness: 0.25, metalness: 0.9, envMap: this.envMap, envMapIntensity: 1.0 });
    const archM = this._stdM(0x060607, { roughness: 1 });
    const headM = this._stdM(0xf4f4e6, { roughness: 0.2, emissive: 0xfff2c8, emissiveIntensity: 0.25 });
    const tailM = this._stdM(0x8a0f0a, { roughness: 0.3, emissive: 0xff2010, emissiveIntensity: 0.55 });

    // ---- motorbike ----
    const place = (geo, x, y, z, rz = 0) => { if (rz) geo.rotateZ(rz); geo.translate(x, y, z); return geo; };
    const tank = new THREE.Shape();
    tank.moveTo(-0.075, 0.055); tank.lineTo(0.04, 0.052); tank.lineTo(0.062, 0.08); tank.lineTo(0.04, 0.108); tank.lineTo(-0.01, 0.112); tank.lineTo(-0.06, 0.092);
    const bikeBodyG = ex(tank, 0.045, 0.006, 0.005);
    const bikeDarkG = this._mergeGeos([
      place(new THREE.BoxGeometry(0.08, 0.016, 0.044), -0.055, 0.108, 0),
      place(new THREE.BoxGeometry(0.009, 0.085, 0.012), 0.09, 0.075, 0, -0.35),
      place(new THREE.BoxGeometry(0.01, 0.01, 0.11), 0.07, 0.123, 0),
      place(new THREE.BoxGeometry(0.05, 0.04, 0.045), -0.01, 0.05, 0),
      place(new THREE.CylinderGeometry(0.009, 0.009, 0.12, 8), -0.07, 0.04, 0.028, Math.PI / 2),
      place(new THREE.BoxGeometry(0.07, 0.006, 0.04), -0.095, 0.082, 0, 0.2)
    ]);
    const bTireG = new THREE.CylinderGeometry(0.036, 0.036, 0.016, 14).rotateX(Math.PI / 2);
    const bLightG = new THREE.SphereGeometry(0.014, 8, 6);
    const bikePaint = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.12, envMap: this.envMap, envMapIntensity: 1.0 });
    const bikeDarkM = this._stdM(0x1a1c20, { roughness: 0.45, metalness: 0.6, envMap: this.envMap, envMapIntensity: 0.8 });

    // ---- collect occupied bays ----
    const cars = [], bikes = [];
    PARKING_LOTS.forEach(([, x, y, w, h, kind, fill]) => {
      const L = this._lotLayout(x, y, w, h, kind);
      L.bays.forEach(b => {
        if (R() > fill) return;
        const p = this.to3D(b.x, b.y);
        const yaw = (b.fz > 0 ? -Math.PI / 2 : Math.PI / 2);
        if (kind === 'bike') bikes.push({ p, yaw: yaw + (R() - 0.5) * 0.22, jx: (R() - 0.5) * 0.02, jz: (R() - 0.5) * 0.03 });
        else cars.push({ p, yaw: yaw + (R() - 0.5) * 0.07, jx: (R() - 0.5) * 0.03, jz: (R() - 0.5) * 0.05 });
      });
    });

    const carCols = [0xf4f4f2, 0xf4f4f2, 0xf0f0ee, 0xeeeeea, 0xc4c8cc, 0xb3b8be, 0xa3a8ae, 0x6f757c, 0x4d5259, 0x121316, 0x1b1c20, 0x9c1d22, 0x1c3f7a, 0x14284d, 0x6e1620, 0xcbb99b, 0x2a5e3a];
    const bikeCols = [0x16171a, 0x16171a, 0xb8191f, 0x1f4fa3, 0xe8e8e6, 0xa9afb5, 0xe0731a, 0x2a6b3d, 0x4a4f57];
    const types = [[0.84, 0.94, 0.97], [1, 1, 1], [0.96, 1.14, 1.06]];

    const nC = Math.max(1, cars.length), nB = Math.max(1, bikes.length);
    const mkI = (geo, mat, n, shadow) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); return m; };
    const cBody = mkI(carBodyG, paint, nC, true), cGlass = mkI(carGlassG, glassM, nC, true);
    const cTire = mkI(tireG, tireM, nC * 4, true), cRim = mkI(rimG, rimM, nC * 4, false), cArch = mkI(archG, archM, nC * 4, false);
    const cHead = mkI(headG, headM, nC * 2, false), cTail = mkI(headG, tailM, nC * 2, false);
    const bBody = mkI(bikeBodyG, bikePaint, nB, true), bDark = mkI(bikeDarkG, bikeDarkM, nB, true);
    const bTire = mkI(bTireG, tireM, nB * 2, true), bLight = mkI(bLightG, headM, nB, false);

    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
    const v = new THREE.Vector3(), sv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
    const set = (mesh, i, x, y, z, qq, sc) => { m4.compose(v.set(x, y, z), qq, sc || one); mesh.setMatrixAt(i, m4); };

    cars.forEach((c, i) => {
      const [sx, sy, sz] = types[(R() < 0.45) ? 0 : (R() < 0.55 ? 1 : 2)];
      q.setFromEuler(eu.set(0, c.yaw, 0));
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      const px = c.p.x + c.jx, pz = c.p.z + c.jz;
      const off = (lx, lz) => [px + lx * cs + lz * sn, pz - lx * sn + lz * cs];
      sv.set(sx, sy, sz);
      set(cBody, i, px, 0, pz, q, sv); set(cGlass, i, px, 0, pz, q, sv);
      cBody.setColorAt(i, col.setHex(carCols[(R() * carCols.length) | 0]).convertSRGBToLinear());
      let w4 = i * 4;
      [-1, 1].forEach(fx => [-1, 1].forEach(fz => {
        const [wx, wz] = off(fx * 0.172 * sx, fz * 0.108 * sz);
        set(cTire, w4, wx, 0.038, wz, q); set(cRim, w4, wx, 0.038, wz, q);
        const [ax, az] = off(fx * 0.172 * sx, fz * 0.1165 * sz);
        set(cArch, w4, ax, 0.038, az, q);
        w4++;
      }));
      [-1, 1].forEach((fz, k) => {
        const [hx, hz] = off(0.281 * sx, fz * 0.075 * sz);
        set(cHead, i * 2 + k, hx, 0.085 * sy, hz, q);
        const [tx, tz] = off(-0.278 * sx, fz * 0.078 * sz);
        set(cTail, i * 2 + k, tx, 0.09 * sy, tz, q);
      });
    });

    bikes.forEach((b, i) => {
      q.setFromEuler(eu.set(0, b.yaw, 0));
      const cs = Math.cos(b.yaw), sn = Math.sin(b.yaw);
      const px = b.p.x + b.jx, pz = b.p.z + b.jz;
      set(bBody, i, px, 0, pz, q); set(bDark, i, px, 0, pz, q);
      bBody.setColorAt(i, col.setHex(bikeCols[(R() * bikeCols.length) | 0]).convertSRGBToLinear());
      [-1, 1].forEach((f, k) => set(bTire, i * 2 + k, px + f * 0.095 * cs, 0.036, pz - f * 0.095 * sn, q));
      set(bLight, i, px + 0.082 * cs, 0.108, pz - 0.082 * sn, q);
    });
    [cBody, cGlass, cTire, cRim, cArch, cHead, cTail].forEach(m => { m.count = cars.length; });
    [bBody, bDark, bTire, bLight].forEach(m => { m.count = bikes.length; });
    [cBody, cGlass, cTire, cRim, cArch, cHead, cTail, bBody, bDark, bTire, bLight].forEach(m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });

    // ---- covered 2-wheeler sheds (translucent roof, steel posts) + lot lighting ----
    const roofM = new THREE.MeshStandardMaterial({ color: 0x8fc0e0, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false, envMap: this.envMap, envMapIntensity: 1.0 });
    const steelM = this._stdM(0x69727d, { roughness: 0.4, metalness: 0.8, envMap: this.envMap, envMapIntensity: 0.8 });
    PARKING_LOTS.forEach(([, x, y, w, h, kind]) => {
      const L = this._lotLayout(x, y, w, h, kind);
      if (kind === 'bike' && L.rows.length) {
        const mods = [];
        for (let i = 0; i + 2 < L.rows.length + 1; i += 3) {
          const A = L.rows[i], B = L.rows[i + 2];
          if (A && B) mods.push([A.y, B.y + B.h]);
        }
        const posts = [];
        mods.forEach(([y0, y1]) => {
          const a = this.to3D(x + 2, y0 - 0.4), b = this.to3D(x + w - 2, y1 + 0.4);
          const roof = this._mk(new THREE.BoxGeometry(b.x - a.x, 0.012, b.z - a.z), roofM, (a.x + b.x) / 2, 0.31, (a.z + b.z) / 2, false);
          roof.renderOrder = 2;
          for (let px = x + 3; px < x + w - 2; px += 11) { posts.push([px, y0 - 0.3]); posts.push([px, y1 + 0.3]); }
          [0.08, 0.5, 0.92].forEach(f => this._mk(new THREE.BoxGeometry(b.x - a.x, 0.014, 0.012), steelM, (a.x + b.x) / 2, 0.30, a.z + (b.z - a.z) * f, false));
        });
        const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.31, 0.012), steelM, Math.max(1, posts.length));
        posts.forEach(([px, py], i) => { const pp = this.to3D(px, py); m4.compose(v.set(pp.x, 0.155, pp.z), q.set(0, 0, 0, 1), one); pm.setMatrixAt(i, m4); });
        pm.count = posts.length; pm.frustumCulled = false; pm.castShadow = false; this.scene.add(pm);
      }
      // lot lamp posts along the long edges
      for (let lx = x + 8; lx < x + w - 4; lx += 26) {
        this._lampList.push({ px: lx, py: y - 1.8, dx: 0, dz: 1 });
        this._lampList.push({ px: lx + 13, py: y + h + 1.8, dx: 0, dz: -1 });
      }
    });
  }

  /* ---------- shared spatial helpers (map-pixel space) ---------- */
  _inBuildingPx(x, y, pad = 0) {
    return BUILDINGS.some(([, bx, by, w, h]) => x > bx - pad && x < bx + w + pad && y > by - pad && y < by + h + pad);
  }
  _nearRoadPx(x, y, extra = 0) {
    for (const e of this.graph.edges) {
      const A = NODES[e.a], B = NODES[e.b];
      const dx = B[1] - A[1], dy = B[2] - A[2];
      const t = Math.max(0, Math.min(1, ((x - A[1]) * dx + (y - A[2]) * dy) / (dx * dx + dy * dy || 1)));
      const lim = (e.isAve ? 13.5 : e.kind === 'r' ? 7.5 : 4.5) + extra;
      if (Math.hypot(x - A[1] - t * dx, y - A[2] - t * dy) < lim) return true;
    }
    return false;
  }
  _inPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  _inLot(x, y) { return PARKING_LOTS.some(([, lx, ly, w, h]) => x > lx - 2 && x < lx + w + 2 && y > ly - 2 && y < ly + h + 2); }

  /* real grass blades (wind animated), flower beds and fountain-ring planting */
  _grassGeo() {
    const H = 0.07, blades = 3, segs = 3;
    const pos = [], col = [], nor = [], idx = [];
    const lo = new THREE.Color().setRGB(0.09, 0.2, 0.05).convertSRGBToLinear();
    const hi = new THREE.Color().setRGB(0.62, 0.8, 0.28).convertSRGBToLinear();
    const c = new THREE.Color();
    for (let b = 0; b < blades; b++) {
      const a = b * Math.PI / blades + 0.35, cx = Math.cos(a), cz = Math.sin(a);
      const lean = (b % 2 ? 1 : -1) * (0.008 + 0.004 * b);
      const base = pos.length / 3;
      for (let k = 0; k <= segs; k++) {
        const t = k / segs, w = 0.0085 * (1 - t) + 0.0004, bx = -cz * lean * t * t, bz = cx * lean * t * t;
        const ox = (b - 1) * 0.007;
        [-1, 1].forEach(sd => {
          pos.push(ox + cx * w * sd + bx, t * H, (b - 1) * 0.004 + cz * w * sd + bz);
          nor.push(0, 1, 0);
          c.copy(lo).lerp(hi, Math.pow(t, 0.8));
          col.push(c.r, c.g, c.b);
        });
      }
      for (let k = 0; k < segs; k++) {
        const i0 = base + k * 2;
        idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  }

  _buildGarden() {
    const R = this._lcg(77);
    const mainLawn = [[440, 282], [518, 300], [508, 470], [472, 600], [425, 622], [392, 600], [400, 500], [410, 400]];
    const fountainLawn = [[395, 600], [470, 600], [480, 640], [440, 662], [395, 640]];
    const pitch = [270, 349, 56, 114];
    const smallLawn = [206, 588, 62, 18];
    const inFountain = (x, y) => Math.hypot(x - 352, y - 630) < 25;
    const nearPitchLine = (x, y) => {
      const [px, py, pw, ph] = pitch;
      if (x > px - 1.5 && x < px + pw + 1.5 && y > py - 1.5 && y < py + ph + 1.5) {
        if (Math.abs(x - px) < 1.3 || Math.abs(x - (px + pw)) < 1.3 || Math.abs(y - py) < 1.3 || Math.abs(y - (py + ph)) < 1.3) return true;
        if (Math.abs(y - 406) < 1.3) return true;
        if (Math.abs(Math.hypot(x - 298, y - 406) - 8.5) < 1.3) return true;
      }
      return false;
    };
    const area = poly => Math.abs(poly.reduce((a, [x1, y1], i) => { const [x2, y2] = poly[(i + 1) % poly.length]; return a + (x1 * y2 - x2 * y1); }, 0)) / 2;

    const tufts = [];                       // [worldX, worldY, worldZ, scale, tint]
    const regions = [
      { test: (x, y) => this._inPoly(x, y, mainLawn), box: [392, 282, 126, 340], n: Math.min(17000, area(mainLawn) * 0.46), tint: 1.0 },
      { test: (x, y) => this._inPoly(x, y, fountainLawn), box: [395, 600, 85, 62], n: area(fountainLawn) * 0.5, tint: 1.04 },
      { test: (x, y) => x > pitch[0] + 1 && x < pitch[0] + pitch[2] - 1 && y > pitch[1] + 1 && y < pitch[1] + pitch[3] - 1, box: pitch, n: pitch[2] * pitch[3] * 0.5, tint: 0.9, pitch: true },
      { test: (x, y) => x > smallLawn[0] && x < smallLawn[0] + smallLawn[2] && y > smallLawn[1] && y < smallLawn[1] + smallLawn[3], box: smallLawn, n: smallLawn[2] * smallLawn[3] * 0.5, tint: 0.95 }
    ];
    regions.forEach(r => {
      let placed = 0, tries = 0;
      const [bx, by, bw, bh] = r.box;
      while (placed < r.n && tries < r.n * 4) {
        tries++;
        const x = bx + R() * bw, y = by + R() * bh;
        if (!r.test(x, y) || inFountain(x, y) || this._inBuildingPx(x, y, 1) || this._inLot(x, y)) continue;
        if (r.pitch ? nearPitchLine(x, y) : this._nearRoadPx(x, y)) continue;
        const w = this.to3D(x, y);
        tufts.push([w.x, 0, w.z, 0.75 + R() * 0.75, r.tint]);
        placed++;
      }
    });

    // flower beds scattered across the main lawn
    const palettes = [[0xe84a5f, 0xff8fa3, 0xffc2d1], [0xffd23f, 0xffe98a, 0xffb703], [0x9b5de5, 0xc77dff, 0xe0aaff], [0xffffff, 0xfff3d6, 0xffd6e0], [0xff7b00, 0xff9e3d, 0xffc971]];
    const flowers = [], beds = [];
    for (let i = 0, tries = 0; i < 26 && tries < 400; tries++) {
      const x = 400 + R() * 115, y = 295 + R() * 320;
      if (!this._inPoly(x, y, mainLawn) || this._nearRoadPx(x, y, 7) || this._inBuildingPx(x, y, 6) || inFountain(x, y)) continue;
      if (beds.some(b => Math.hypot(b[0] - x, b[1] - y) < 16)) continue;
      beds.push([x, y, 2.6 + R() * 2.4, palettes[i % palettes.length]]); i++;
    }
    const mulchG = new THREE.CylinderGeometry(1, 1, 0.014, 20);
    const mulch = new THREE.InstancedMesh(mulchG, this._stdM(0x4a3524, { roughness: 1 }), Math.max(1, beds.length));
    const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
    beds.forEach(([x, y, r, pal], i) => {
      const w = this.to3D(x, y), rr = r * this.S;
      m4.compose(new THREE.Vector3(w.x, 0.008, w.z), q0, new THREE.Vector3(rr, 1, rr * 0.8));
      mulch.setMatrixAt(i, m4);
      const nF = 26 + (R() * 28 | 0);
      for (let k = 0; k < nF; k++) {
        const a = R() * 6.283, d = Math.sqrt(R());
        flowers.push([w.x + Math.cos(a) * d * rr, 0.045 + R() * 0.04, w.z + Math.sin(a) * d * rr * 0.8, pal[(R() * pal.length) | 0]]);
        if (k % 2 === 0) tufts.push([w.x + Math.cos(a) * d * rr, 0.012, w.z + Math.sin(a) * d * rr * 0.8, 0.8 + R() * 0.5, 0.78]);
      }
    });
    mulch.count = beds.length; mulch.receiveShadow = true; mulch.frustumCulled = false;
    this.scene.add(mulch);

    // fountain-ring planting
    const fp = this.to3D(352, 630), FS = 0.84;
    [[1.5, 1.64, 0.16, 280], [1.95, 2.14, 0.07, 340]].forEach(([r0, r1, y0, n]) => {
      for (let k = 0; k < n; k++) {
        const a = R() * 6.283, rr = (r0 + R() * (r1 - r0)) * FS;
        const x = fp.x + Math.cos(a) * rr, z = fp.z + Math.sin(a) * rr;
        tufts.push([x, y0, z, 0.8 + R() * 0.6, 1.1]);
        if (R() < 0.42) flowers.push([x, y0 + 0.04 + R() * 0.03, z, palettes[(k % 5)][(R() * 3) | 0]]);
      }
    });

    // --- instanced grass ---
    const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    this._windify(grassMat, 'grass');
    const nT = Math.min(tufts.length, 34000);
    const grass = new THREE.InstancedMesh(this._grassGeo(), grassMat, Math.max(1, nT));
    const qq = new THREE.Quaternion(), eu = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    for (let i = 0; i < nT; i++) {
      const [x, y, z, sc, tint] = tufts[i];
      qq.setFromEuler(eu.set(0, R() * 6.283, 0));
      m4.compose(pv.set(x, y, z), qq, sv.set(sc * 1.1, sc, sc * 1.1));
      grass.setMatrixAt(i, m4);
      const v = tint * (0.82 + R() * 0.34);
      grass.setColorAt(i, col.setRGB(v * (0.92 + R() * 0.16), v, v * (0.78 + R() * 0.2)).convertSRGBToLinear());
    }
    grass.count = nT; grass.receiveShadow = true; grass.castShadow = false; grass.frustumCulled = false;
    this.scene.add(grass);

    // --- instanced flowers ---
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
    this._windify(flowerMat, 'flower');
    const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.02, 1), flowerMat, Math.max(1, flowers.length));
    flowers.forEach(([x, y, z, hex], i) => {
      qq.setFromEuler(eu.set(0, R() * 6.28, 0));
      m4.compose(pv.set(x, y, z), qq, sv.set(1, 0.75 + R() * 0.3, 1));
      fl.setMatrixAt(i, m4);
      fl.setColorAt(i, col.setHex(hex).convertSRGBToLinear());
    });
    fl.count = flowers.length; fl.frustumCulled = false; fl.castShadow = false; fl.receiveShadow = true;
    this.scene.add(fl);
  }

  /* ---------- night lighting: street lamps, glow halos, light pools, fountain light ---------- */
  _glowTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.18, 'rgba(255,255,255,0.6)');
    rg.addColorStop(0.5, 'rgba(255,255,255,0.14)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  _buildNightLighting() {
    const lamps = [];     // {x,z,hx,hz} world coords + unit head direction
    // walkway lamps
    const placed = [];
    const tryLamp = (px, py, dx, dz) => {
      if (this._inBuildingPx(px, py, 2) || Math.hypot(px - 352, py - 630) < 27 || this._inLot(px, py)) return;
      if (placed.some(([qx, qy]) => Math.hypot(qx - px, qy - py) < 19)) return;
      placed.push([px, py]);
      const w = this.to3D(px, py);
      lamps.push({ x: w.x, z: w.z, hx: dx, hz: dz });
    };
    this.graph.edges.forEach(e => {
      if (e.isAve) return;
      const A = NODES[e.a], B = NODES[e.b];
      const dx = B[1] - A[1], dy = B[2] - A[2], L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L, off = e.kind === 'r' ? 9.5 : 6.5;
      const n = Math.max(1, Math.round(L / 40));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, side = (i + e.i) % 2 ? 1 : -1;
        tryLamp(A[1] + dx * t + nx * off * side, A[2] + dy * t + ny * off * side, -nx * side, -ny * side);
      }
    });
    this._lampList.forEach(l => { const w = this.to3D(l.px, l.py); lamps.push({ x: w.x, z: w.z, hx: l.dx, hz: l.dz }); });

    const N = Math.max(1, lamps.length);
    const poleM = this._stdM(0x39414b, { roughness: 0.5, metalness: 0.7 });
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.011, 0.017, 0.62, 6), poleM, N);
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.018, 0.045), this.lampHeadMat, N);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    const headPts = [];
    lamps.forEach((l, i) => {
      m4.compose(v.set(l.x, 0.31, l.z), q.set(0, 0, 0, 1), one); poles.setMatrixAt(i, m4);
      const hx = l.x + l.hx * 0.045, hz = l.z + l.hz * 0.045;
      q.setFromEuler(eu.set(0, -Math.atan2(l.hz, l.hx), 0));
      m4.compose(v.set(hx, 0.63, hz), q, one); heads.setMatrixAt(i, m4);
      headPts.push(new THREE.Vector3(hx, 0.6, hz));
    });
    poles.count = heads.count = lamps.length;
    [poles, heads].forEach(m => { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); });
    this._lampPts.forEach(pt => headPts.push(pt.clone()));

    // glow halos (one Points draw call) + ground light pools (one instanced draw call)
    const gt = this._glowTex();
    const pg = new THREE.BufferGeometry();
    const arr = new Float32Array(headPts.length * 3);
    headPts.forEach((p, i) => { arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z; });
    pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.lampGlowMat = new THREE.PointsMaterial({ color: 0xffd596, size: 0.9, map: gt, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.lampGlow = new THREE.Points(pg, this.lampGlowMat);
    this.lampGlow.frustumCulled = false; this.lampGlow.visible = false;
    this.scene.add(this.lampGlow);

    this.poolMat = new THREE.MeshBasicMaterial({ color: 0xffc27a, map: gt, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.lampPools = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2), this.poolMat, Math.max(1, headPts.length));
    headPts.forEach((p, i) => { m4.compose(v.set(p.x, 0.062, p.z), q.set(0, 0, 0, 1), one); this.lampPools.setMatrixAt(i, m4); });
    this.lampPools.count = headPts.length; this.lampPools.frustumCulled = false; this.lampPools.visible = false; this.lampPools.renderOrder = 3;
    this.scene.add(this.lampPools);

    // fountain accent light
    const fp = this.to3D(352, 630);
    this.fountainLight = new THREE.PointLight(0x62d8ff, 0, 10, 2);
    this.fountainLight.position.set(fp.x, 1.0, fp.z);
    this.scene.add(this.fountainLight);

    // time-of-day state
    this.todCur = {
      sunI: 2.2, hemiI: 0.42, exp: 0.92, lamps: 0, win: 0, fogN: 170, fogF: 380,
      sunCol: this._lin(0xfff1d6), hemiSky: this._lin(0xdcecff), hemiGnd: this._lin(0x8a7a55),
      fog: this.fogCol.clone(), sunPos: new THREE.Vector3(-52, 85, 42)
    };
    this.todTarget = null;
  }

  /* ---------- Day / Dusk / Night ---------- */
  setTimeOfDay(mode) {
    const P = {
      day:   { sunCol: 0xfff1d6, sunI: 2.2, pos: [-52, 85, 42], hemiSky: 0xdcecff, hemiGnd: 0x8a7a55, hemiI: 0.42, exp: 0.92, fog: 0xdde8ef, fogN: 170, fogF: 380, lamps: 0, win: 0 },
      dusk:  { sunCol: 0xffa660, sunI: 1.75, pos: [-95, 22, 40], hemiSky: 0xf0b79a, hemiGnd: 0x5a4a55, hemiI: 0.34, exp: 1.0, fog: 0xdcae92, fogN: 150, fogF: 360, lamps: 0.7, win: 0.55 },
      night: { sunCol: 0x9db8ff, sunI: 0.75, pos: [40, 70, -30], hemiSky: 0x4a6296, hemiGnd: 0x161b2c, hemiI: 0.34, exp: 1.2, fog: 0x0c1528, fogN: 70, fogF: 290, lamps: 1, win: 1 }
    };
    const T = P[mode];
    if (!T || !this.todCur) return;
    this.todMode = mode;
    T._sun = this._lin(T.sunCol); T._hs = this._lin(T.hemiSky); T._hg = this._lin(T.hemiGnd);
    T._fog = this._lin(T.fog); T._pos = new THREE.Vector3(...T.pos);
    this.todTarget = T;

    const sky = this._skyFor(mode), env = this._envFor(mode);
    this.skyTex = sky;
    if (!this.graphOnly) this.scene.background = sky;
    this.envMap = env;
    this.scene.environment = env;
    this.scene.traverse(o => {
      const ms = o.material;
      if (!ms) return;
      (Array.isArray(ms) ? ms : [ms]).forEach(m => { if (m && m.envMap) m.envMap = env; });
    });
  }

  _applyTOD() {
    const C = this.todCur;
    this.sun.intensity = C.sunI; this.sun.color.copy(C.sunCol); this.sun.position.copy(C.sunPos);
    this.hemi.intensity = C.hemiI; this.hemi.color.copy(C.hemiSky); this.hemi.groundColor.copy(C.hemiGnd);
    this.renderer.toneMappingExposure = C.exp;
    this.fogCol.copy(C.fog);
    if (this.scene.fog) { this.scene.fog.near = C.fogN; this.scene.fog.far = C.fogF; }
    const on = C.lamps > 0.01;
    this.lampGlow.visible = on; this.lampPools.visible = on;
    this.lampGlowMat.opacity = C.lamps * 0.95;
    this.poolMat.opacity = C.lamps * 0.5;
    this.lampHeadMat.emissiveIntensity = C.lamps * 2.2;
    this.nightMats.forEach(({ m, k }) => { m.emissiveIntensity = C.win * k; });
    this.fountainLight.intensity = C.win * 1.8;
  }

  _stepTOD(dt) {
    const T = this.todTarget;
    if (!T) return;
    const C = this.todCur, k = 1 - Math.exp(-dt * 3.2);
    ['sunI', 'hemiI', 'exp', 'lamps', 'win', 'fogN', 'fogF'].forEach(n => { C[n] += (T[n] - C[n]) * k; });
    C.sunCol.lerp(T._sun, k); C.hemiSky.lerp(T._hs, k); C.hemiGnd.lerp(T._hg, k); C.fog.lerp(T._fog, k); C.sunPos.lerp(T._pos, k);
    const diff = Math.abs(T.win - C.win) + Math.abs(T.exp - C.exp) + Math.abs(T.sunI - C.sunI) + Math.abs(T.lamps - C.lamps);
    if (diff < 0.004) {
      ['sunI', 'hemiI', 'exp', 'lamps', 'win', 'fogN', 'fogF'].forEach(n => { C[n] = T[n]; });
      C.sunCol.copy(T._sun); C.hemiSky.copy(T._hs); C.hemiGnd.copy(T._hg); C.fog.copy(T._fog); C.sunPos.copy(T._pos);
      this.todTarget = null;
    }
    this._applyTOD();
  }

  _buildTreesAndClouds() {
    const inBuilding = (x, y) => BUILDINGS.some(([, bx, by, w, h]) => x > bx - 8 && x < bx + w + 8 && y > by - 8 && y < by + h + 8);
    const nearRoad = (x, y) => this.graph.edges.some(e => {
      const A = NODES[e.a], B = NODES[e.b];
      const dx = B[1] - A[1], dy = B[2] - A[2];
      const t = Math.max(0, Math.min(1, ((x - A[1]) * dx + (y - A[2]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - A[1] - t * dx, y - A[2] - t * dy) < 13;
    });

    const spots = [];
    this.graph.edges.filter(e => e.isAve).forEach(e => {
      const A = NODES[e.a], B = NODES[e.b];
      const dx = B[1] - A[1], dy = B[2] - A[2], L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L;
      for (let d = 6; d < L - 4; d += 12) {
        [-1, 1].forEach(s => {
          const x = A[1] + (dx / L) * d + nx * s * 20;
          const y = A[2] + (dy / L) * d + ny * s * 20;
          if (!inBuilding(x, y)) spots.push([x, y, 1.25]);
        });
      }
    });

    // Ornamental trees beside Fountain Circle lawns
    [
      [392, 604, 0.90], [396, 594, 0.96], [418, 588, 1.05], [444, 582, 1.02],
      [428, 636, 0.96], [448, 632, 0.92],
      [388, 678, 0.86], [396, 672, 0.88], [418, 678, 0.92],
      [300, 566, 0.92], [282, 620, 0.95], [272, 642, 0.90], [305, 684, 0.86]
    ].forEach(([x, y, s]) => {
      if (!inBuilding(x, y) && !nearRoad(x, y)) spots.push([x, y, s]);
    });

    const zones = [
      [412, 800, 230, 110, 85], [105, 520, 170, 100, 10],
      [545, 560, 140, 140, 18], [60, 640, 40, 340, 14], [245, 200, 120, 80, 10]
    ];
    zones.forEach(([zx, zy, zw, zh, n]) => {
      let k = 0;
      for (let t = 0; t < n * 12 && k < n; t++) {
        const x = zx + this.rnd() * zw, y = zy + this.rnd() * zh;
        if (inBuilding(x, y) || nearRoad(x, y) || Math.hypot(x - 352, y - 630) < 36) continue;
        spots.push([x, y, 0.8 + this.rnd() * 0.75]); k++;
      }
    });

    const n = Math.max(1, spots.length);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.1, 0.85, 8), this._stdM(0x5b4330, { roughness: 1 }), n);
    const crownGeo = this._crownGeo();
    const crownMat = new THREE.MeshStandardMaterial({ map: this._leafTex(), vertexColors: true, roughness: 0.95, metalness: 0 });
    this._windify(crownMat, 'crown');
    this._windify(trunks.material, 'trunk');
    const lumps = [[0, 0, 0, 1.2, 0.95], [0.34, -0.1, 0.12, 0.74, 0.7], [-0.3, -0.06, -0.2, 0.78, 0.72], [0.04, 0.34, -0.06, 0.7, 0.62]];
    const crownMeshes = lumps.map(() => new THREE.InstancedMesh(crownGeo, crownMat, n));
    const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), qq = new THREE.Quaternion(), eu = new THREE.Euler(), col = new THREE.Color();
    spots.forEach(([x, y, s], i) => {
      const p = this.to3D(x, y);
      m4.compose(new THREE.Vector3(p.x, 0.42 * s, p.z), q0, new THREE.Vector3(s, s, s));
      trunks.setMatrixAt(i, m4);
      col.setHSL(0.23 + this.rnd() * 0.08, 0.40 + this.rnd() * 0.22, 0.30 + this.rnd() * 0.14).convertSRGBToLinear();
      const rot = this.rnd() * 6.28, c2 = Math.cos(rot), s2 = Math.sin(rot);
      lumps.forEach(([ox, oy, oz, sx, sy], k) => {
        qq.setFromEuler(eu.set(0, rot + k * 1.7, 0));
        m4.compose(
          new THREE.Vector3(p.x + (ox * c2 - oz * s2) * s, 1.12 * s + oy * s, p.z + (ox * s2 + oz * c2) * s),
          qq, new THREE.Vector3(s * sx, s * sy, s * sx));
        crownMeshes[k].setMatrixAt(i, m4);
        crownMeshes[k].setColorAt(i, col);
      });
    });
    trunks.count = spots.length;
    trunks.castShadow = true; trunks.receiveShadow = true; trunks.frustumCulled = false;
    this.scene.add(trunks);
    crownMeshes.forEach(m => {
      m.count = spots.length; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      this.scene.add(m);
    });
  }

  /* organic foliage lump: noise-displaced sphere, darker underside via vertex colours */
  _crownGeo() {
    const g = new THREE.IcosahedronGeometry(0.68, 3);
    const pos = g.attributes.position, cols = [];
    const v = new THREE.Vector3(), d = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      d.fromBufferAttribute(pos, i).normalize();
      const nz = Math.sin(d.x * 7.1 + 1.3) * Math.sin(d.y * 6.3 + 0.4) * Math.sin(d.z * 8.2 + 2.1)
        + 0.5 * Math.sin(d.x * 15 + d.z * 13) * Math.sin(d.y * 17);
      v.copy(d).multiplyScalar(0.68 * (1 + 0.17 * nz));
      pos.setXYZ(i, v.x, v.y, v.z);
      const k = 0.42 + 0.58 * ((d.y + 1) / 2);
      c.setRGB(k, k, k * 0.92).convertSRGBToLinear();
      cols.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
  }

  _leafTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d'), R = this._lcg(9);
    g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const v = 120 + (R() * 135 | 0);
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.55)';
      g.save(); g.translate(R() * 256, R() * 256); g.rotate(R() * 6.28);
      g.beginPath(); g.ellipse(0, 0, 2 + R() * 4, 1 + R() * 2, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    return t;
  }

  _makePerson(shirtCol, scale = 1.0) {
    const g = new THREE.Group();
    const h = 0.22 * scale;
    const pick = a => a[(this.rnd() * a.length) | 0];
    const mS = this._cm(shirtCol, 0.85);
    const mP = this._cm(pick([0x20263a, 0x2d3036, 0x3b4252, 0x4a4036, 0x1d2a3b]), 0.9);
    const mK = this._cm(pick([0xf1c8a5, 0xd9a273, 0xb87b4f, 0x8d5a3a, 0x6b4129]), 0.6);
    const mH = this._cm(pick([0x15110e, 0x251a12, 0x3a2a1c, 0x0e0e10]), 0.7);
    const mSh = this._cm(0x15161a, 0.55);

    this._mk(new THREE.CylinderGeometry(h * 0.115, h * 0.095, h * 0.36, 10), mS, 0, h * 0.66, 0, true, g);   // torso
    this._mk(new THREE.CylinderGeometry(h * 0.035, h * 0.04, h * 0.05, 8), mK, 0, h * 0.86, 0, true, g);     // neck
    this._mk(new THREE.SphereGeometry(h * 0.085, 14, 12), mK, 0, h * 0.93, 0, true, g);                      // head
    const hair = this._mk(new THREE.SphereGeometry(h * 0.092, 14, 10), mH, 0, h * 0.955, -h * 0.008, true, g);
    hair.scale.set(1, 0.78, 1.02);

    const limb = (x, y, parts) => {
      const pv = new THREE.Group();
      pv.position.set(x, y, 0);
      g.add(pv);
      parts.forEach(([geo, mat, py, pz]) => this._mk(geo, mat, 0, py, pz || 0, true, pv));
      return pv;
    };
    const mkLeg = sx => limb(sx * h * 0.055, h * 0.47, [
      [new THREE.CylinderGeometry(h * 0.05, h * 0.04, h * 0.46, 8), mP, -h * 0.23, 0],
      [new THREE.BoxGeometry(h * 0.075, h * 0.04, h * 0.13), mSh, -h * 0.465, h * 0.02]
    ]);
    const mkArm = sx => limb(sx * h * 0.155, h * 0.81, [
      [new THREE.CylinderGeometry(h * 0.036, h * 0.032, h * 0.17, 8), mS, -h * 0.085, 0],
      [new THREE.CylinderGeometry(h * 0.03, h * 0.026, h * 0.16, 8), mK, -h * 0.25, 0],
      [new THREE.SphereGeometry(h * 0.03, 8, 6), mK, -h * 0.34, 0]
    ]);
    const legL = mkLeg(-1), legR = mkLeg(1), armL = mkArm(-1), armR = mkArm(1);
    g.userData.anim = ph => {
      const a = Math.sin(ph) * 0.6;
      legL.rotation.x = a; legR.rotation.x = -a;
      armL.rotation.x = -a * 0.8; armR.rotation.x = a * 0.8;
    };
    return g;
  }

  _buildCrowd() {
    const ids = Object.keys(NODES);
    const pal = [0xb23a48, 0x3b6ea5, 0xd9b44a, 0x2f7d6d, 0xe9e6df, 0x6b5b95, 0xc8642b, 0x4a4f57, 0x8aa1b1, 0x7a3b3b];
    for (let i = 0; i < 38; i++) {
      const g = this._makePerson(pal[i % pal.length], 0.95 + this.rnd() * 0.15);
      this.scene.add(g);
      this.people.push({
        g, a: ids[this.rnd() * ids.length | 0], b: null, prev: null,
        t: 1, len: 1, sp: 0.13 + this.rnd() * 0.05, ph: this.rnd() * 6
      });
    }
  }

  _stepCrowd(dt) {
    this.people.forEach(c => {
      if (c.t >= 1) {
        c.a = c.b || c.a;
        let opts = this.graph.adj[c.a].filter(n => !this.graph.edges[n.edgeIdx].closed && n.to !== c.prev);
        if (!opts.length) opts = this.graph.adj[c.a].filter(n => !this.graph.edges[n.edgeIdx].closed);
        if (!opts.length) return;
        const pick = opts[Math.floor(this.rnd() * opts.length)];
        c.prev = c.a; c.b = pick.to; c.t = 0;
        c.A = this.to3D(NODES[c.a][1], NODES[c.a][2]);
        c.B = this.to3D(NODES[c.b][1], NODES[c.b][2]);
        c.len = Math.max(0.1, c.A.distanceTo(c.B));
      }
      c.t = Math.min(1, c.t + c.sp * dt / c.len);
      c.ph += dt * 7;
      const dx = c.B.x - c.A.x, dz = c.B.z - c.A.z;
      c.g.position.set(c.A.x + dx * c.t, 0.05, c.A.z + dz * c.t);
      c.g.rotation.y = Math.atan2(dx, dz);
      c.g.userData.anim(c.ph);
    });
  }

  _seg(a, b, w, col, y, op = 1) {
    const A = this.to3D(NODES[a][1], NODES[a][2]);
    const B = this.to3D(NODES[b][1], NODES[b][2]);
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(A.distanceTo(B), 0.05, w),
      new THREE.MeshBasicMaterial({ color: col, transparent: op < 1, opacity: op })
    );
    m.position.set((A.x + B.x) / 2, y, (A.z + B.z) / 2);
    m.rotation.y = -Math.atan2(B.z - A.z, B.x - A.x);
    return m;
  }

  _pillSprite(text, bg, fg, border, fs, h, unit) {
    const m = document.createElement('canvas').getContext('2d');
    m.font = `700 ${fs}px Arial, sans-serif`;
    const w = Math.ceil(m.measureText(text).width) + 22;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.font = `700 ${fs}px Arial, sans-serif`;
    g.fillStyle = bg;
    const r = (h - 4) / 2;
    g.beginPath();
    g.moveTo(2 + r, 2); g.arcTo(w - 2, 2, w - 2, h - 2, r);
    g.arcTo(w - 2, h - 2, 2, h - 2, r); g.arcTo(2, h - 2, 2, 2, r);
    g.arcTo(2, 2, w - 2, 2, r); g.closePath(); g.fill();
    if (border) { g.strokeStyle = border; g.lineWidth = 2.5; g.stroke(); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 1);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c), depthTest: false, transparent: true
    }));
    s.scale.set(unit * (w / h), unit, 1);
    s.renderOrder = 30;
    return s;
  }

  _badge(text, bg, size) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
    g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = '700 62px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 64, 68);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c), depthTest: false, transparent: true
    }));
    s.scale.set(size, size, 1);
    s.renderOrder = 40;
    return s;
  }

  _initOverlays() {
    this.gGraph = new THREE.Group();
    this.gRoute = new THREE.Group();
    this.gExp = new THREE.Group();
    this.gGO = new THREE.Group();
    this.gGO.visible = false;
    this.goBase = new THREE.Group();
    this.goDyn = new THREE.Group();
    this.gGO.add(this.goBase, this.goDyn);

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 180).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xf3f6f5 })
    );
    bg.position.y = -0.02;
    this.goBase.add(bg);
    const pts = [];
    for (let x = -70; x <= 70; x += 10) pts.push(new THREE.Vector3(x, -0.015, -85), new THREE.Vector3(x, -0.015, 85));
    for (let z = -80; z <= 80; z += 10) pts.push(new THREE.Vector3(-75, -0.015, z), new THREE.Vector3(75, -0.015, z));
    this.goBase.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0xdfe7e5 })
    ));

    this.gGraph.visible = false;
    this.scene.add(this.gGraph, this.gRoute, this.gExp, this.gGO);
    this.chevGeo = new THREE.ConeGeometry(0.15, 0.34, 3).rotateX(Math.PI / 2).scale(1, 0.3, 1);
    this.chevMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.rebuildGraphOverlay();
  }

  _initLiveBeacon() {
    this.gLive = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x0284c7 })
    );
    core.position.y = 0.55;
    this.liveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.9, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
    );
    this.liveRing.position.y = 0.16;
    const tag = this._pillSprite('YOU', '#0284c7', '#ffffff', '#ffffff', 28, 42, 0.9);
    tag.position.y = 1.6;
    this.gLive.add(core, this.liveRing, tag);
    this.gLive.visible = false;
    this.scene.add(this.gLive);
  }

  setLiveBeacon(px, py, visible) {
    if (!visible) {
      this.gLive.visible = false;
      this.liveTarget = null;
      return;
    }
    const p = this.to3D(px, py);
    if (!this.gLive.visible || !this.liveTarget) {
      this.gLive.position.set(p.x, 0, p.z);
    }
    this.liveTarget = new THREE.Vector3(p.x, 0, p.z);
    this.gLive.visible = true;
  }

  rebuildGraphOverlay(showGoNames = true) {
    while (this.gGraph.children.length) this.gGraph.remove(this.gGraph.children[0]);
    while (this.goDyn.children.length) this.goDyn.remove(this.goDyn.children[0]);
    this.edgeMeshes = [];
    this.goNames = [];

    this.graph.edges.forEach(e => {
      const m = this._seg(e.a, e.b, e.closed ? 0.5 : 0.22, e.closed ? 0xdc2626 : 0x13a8c7, 0.1, e.closed ? 0.95 : 0.72);
      m.userData.edge = e.i;
      this.gGraph.add(m);
      this.edgeMeshes.push(m);

      const col = e.closed ? 0xdc2626 : (e.kind === 'f' ? 0x13a8c7 : 0x5d6b72);
      const gm = this._seg(e.a, e.b, e.closed ? 0.6 : 0.42, col, 0.02 + (e.i % 5) * 0.001);
      gm.userData.edge = e.i;
      this.goDyn.add(gm);
      const A = this.to3D(NODES[e.a][1], NODES[e.a][2]);
      const B = this.to3D(NODES[e.b][1], NODES[e.b][2]);
      const lbl = this._pillSprite(e.closed ? 'closed' : e.d + 'm', e.closed ? '#dc2626' : '#ffffff', e.closed ? '#fff' : '#0f2229', '#9fb0b5', 26, 40, 0.9);
      lbl.position.set((A.x + B.x) / 2, 0.22, (A.z + B.z) / 2);
      this.goDyn.add(lbl);
    });

    Object.keys(NODES).forEach(k => {
      const p = this.to3D(NODES[k][1], NODES[k][2]);
      const named = !!NODES[k][0];
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(named ? 0.3 : 0.16, 10, 8),
        new THREE.MeshBasicMaterial({ color: named ? 0xffffff : 0x13a8c7 })
      );
      dot.position.set(p.x, 0.22, p.z);
      this.gGraph.add(dot);

      const b = this._badge(String(this.graph.nodeNum[k]), named ? '#0f2229' : '#7d8f95', named ? 1.4 : 1.05);
      b.position.set(p.x, 0.3, p.z);
      this.goDyn.add(b);
      if (named) {
        const n = this._pillSprite(this.graph.nameOf(k), 'rgba(255,255,255,.92)', '#0f2229', null, 26, 40, 0.8);
        n.position.set(p.x + 0.9 + n.scale.x / 2, 0.25, p.z - 0.15);
        n.visible = showGoNames;
        this.goNames.push(n);
        this.goDyn.add(n);
      }
    });
  }

  drawRoutes(activeRoute, allRoutes, animateExp) {
    while (this.gRoute.children.length) this.gRoute.remove(this.gRoute.children[0]);
    while (this.gExp.children.length) this.gExp.remove(this.gExp.children[0]);
    this.walker = null;
    this.walkPath = [];
    this.routeAnim = { segs: [], len: 0, chev: null };
    if (!activeRoute) return;

    const ci = Math.max(0, allRoutes.indexOf(activeRoute));
    allRoutes.forEach((alt, idx) => {
      if (alt === activeRoute) return;
      for (let i = 0; i < alt.path.length - 1; i++) {
        this.gRoute.add(this._seg(alt.path[i], alt.path[i + 1], 0.26, this.routeColorsHex[idx] || 0x2563eb, 0.06 + idx * 0.002));
      }
    });

    for (let i = 0; i < activeRoute.path.length - 1; i++) {
      this.gRoute.add(this._seg(activeRoute.path[i], activeRoute.path[i + 1], 0.62, 0xffffff, 0.075));
      this.gRoute.add(this._seg(activeRoute.path[i], activeRoute.path[i + 1], 0.42, this.routeColorsHex[ci] || 0xff6a1a, 0.085));
    }

    [0, activeRoute.path.length - 1].forEach(idx => {
      const k = activeRoute.path[idx];
      const p = this.to3D(NODES[k][1], NODES[k][2]);
      const pin = this._badge(idx ? 'B' : 'A', idx ? '#dc2626' : '#0f766e', 1.35);
      pin.position.set(p.x, 1.55, p.z);
      this.gRoute.add(pin);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 1.25, 6),
        new THREE.MeshBasicMaterial({ color: idx ? 0xdc2626 : 0x0f766e })
      );
      pole.position.set(p.x, 0.62, p.z);
      this.gRoute.add(pole);
    });

    let totalLen = 0;
    const segs = [];
    for (let i = 0; i < activeRoute.path.length - 1; i++) {
      const a = this.to3D(NODES[activeRoute.path[i]][1], NODES[activeRoute.path[i]][2]);
      const b = this.to3D(NODES[activeRoute.path[i + 1]][1], NODES[activeRoute.path[i + 1]][2]);
      a.y = b.y = 0.13;
      const len = a.distanceTo(b);
      segs.push({ a, b, len });
      totalLen += len;
    }
    const chev = new THREE.InstancedMesh(this.chevGeo, this.chevMat, 300);
    chev.count = Math.min(300, Math.floor(totalLen / 0.95));
    chev.frustumCulled = false;
    this.gRoute.add(chev);
    this.routeAnim = { segs, len: totalLen, chev };

    this.walker = this._makePerson(0xff6a1a, 1.65);
    this.gRoute.add(this.walker);
    this.walkPath = activeRoute.path.map(k => this.to3D(NODES[k][1], NODES[k][2]));
    this.walkT = 0;
    this.walkDist = 0;
    this.walkPause = 0;
    if (this.walkPath.length) {
      this.walker.position.copy(this.walkPath[0]);
      this.walker.position.y = 0.05;
    }

    activeRoute.visitedOrder.forEach((k, i) => {
      const p = this.to3D(NODES[k][1], NODES[k][2]);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.85, 0.04, 20),
        new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.52 })
      );
      disc.position.set(p.x, 0.14, p.z);
      disc.visible = !animateExp;
      this.gExp.add(disc);
      if (animateExp) setTimeout(() => { disc.visible = true; }, i * 60);
    });

    this.flyToRoute(activeRoute);
  }

  setGraphOnly(on) {
    this.graphOnly = on;
    const keep = new Set([this.gGO, this.gRoute, this.gExp, this.gLive]);
    if (on) {
      this.scene.background = new THREE.Color(0xf3f6f5);
      this.scene.fog = null;
      this.hiddenForGO = [];
      this.scene.children.forEach(o => {
        if (!keep.has(o) && !o.isLight && o.visible) {
          o.visible = false;
          this.hiddenForGO.push(o);
        }
      });
      this.gGO.visible = true;
      this.tweenTo(new THREE.Vector3(0, 138, 0.01), new THREE.Vector3(0, 0, 0));
    } else {
      this.hiddenForGO.forEach(o => { o.visible = true; });
      this.hiddenForGO = [];
      this.scene.background = this.skyTex;
      this.scene.fog = new THREE.Fog(this.fogCol, this.todCur ? this.todCur.fogN : 170, this.todCur ? this.todCur.fogF : 380);
      this.gGO.visible = false;
      this.tweenTo(new THREE.Vector3(-5, 78, 108), new THREE.Vector3(0, 0, 8));
    }
  }

  setGoNamesVisible(on) { this.goNames.forEach(n => { n.visible = on; }); }
  setGraphVisible(on) { this.gGraph.visible = on; }
  setPaused(on) { this.paused = on; if (!on) { this.clock.getDelta(); } }
  setLabelsVisible(on) { this.labels.forEach(l => { l.visible = on; }); }
  setOfficialMapGround(on) {
    this.ground.material.map = on ? this.gTexMap : this.gTexReal;
    this.ground.material.needsUpdate = true;
  }

  tweenTo(pos, target) {
    this.camMode = 'aerial';
    this.tween = { t: 0, p0: this.cam.position.clone(), p1: pos, t0: this.ctl.target.clone(), t1: target };
  }

  flyToRoute(route) {
    const box = new THREE.Box3();
    route.path.forEach(k => box.expandByPoint(this.to3D(NODES[k][1], NODES[k][2])));
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const rad = Math.max(size.x, size.z, 14) * 0.5;
    if (this.graphOnly) {
      this.tweenTo(new THREE.Vector3(c.x, Math.max(40, rad * 2.6), c.z + 0.01), c);
    } else {
      this.tweenTo(new THREE.Vector3(c.x, Math.max(26, rad * 1.7), c.z + Math.max(18, rad * 1.15)), c);
    }
  }

  setCameraPreset(mode, instant = false) {
    this.camMode = mode;
    let p = new THREE.Vector3(-5, 78, 108);
    let t = new THREE.Vector3(0, 0, 8);
    if (mode === 'top') { p.set(0, 148, 1); t.set(0, 0, 0); }
    else if (mode === 'front') { const o = this.to3D(335, 705); p.set(o.x + 6, 2.5, o.z - 9); t.set(o.x - 0.5, 1.6, o.z); }
    else if (mode === 'gate') { const gp = this.to3D(420, 275); p.set(gp.x - 2.2, 2.7, gp.z + 12.2); t.set(gp.x, 2.5, gp.z - 0.5); }
    else if (mode === 'avenue') { const a = this.to3D(414, 320); p.set(a.x, 1.7, a.z); t.set(a.x - 0.6, 1.3, a.z + 22); }
    else if (mode === 'fountain') { const f = this.to3D(352, 630); p.set(f.x + 6, 4.5, f.z - 7); t.set(f.x, 0.8, f.z); }
    else if (mode === 'walk' && this.walker) {
      this.tween = null;
      const wp = this.walker.position;
      this.ctl.target.set(wp.x, 1, wp.z);
      this.cam.position.set(wp.x - 3.5, 5.5, wp.z + 8.5);
      return;
    }
    else if (mode === 'live' && this.gLive.visible) {
      this.tween = null;
      const lp = this.gLive.position;
      this.ctl.target.set(lp.x, 1, lp.z);
      this.cam.position.set(lp.x - 4, 8, lp.z + 10);
      return;
    }

    if (instant) { this.cam.position.copy(p); this.ctl.target.copy(t); }
    else { this.tweenTo(p, t); this.camMode = mode; }
  }

  _initPicking() {
    const ray = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let downAt = null;
    this.renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
    this.renderer.domElement.addEventListener('pointerup', e => {
      if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
      const r = this.renderer.domElement.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, this.cam);

      if (this.cb.isCloseMode && this.cb.isCloseMode()) {
        const hit = ray.intersectObjects(this.edgeMeshes)[0];
        if (hit && this.cb.onToggleEdge) this.cb.onToggleEdge(hit.object.userData.edge);
        return;
      }
      const hit = ray.intersectObjects(this.bMeshes.filter(m => m.visible))[0];
      if (hit && this.cb.onPickBuilding) this.cb.onPickBuilding(hit.object.userData.id);
    });
  }

  _resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  _startLoop() {
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const yAxis = new THREE.Vector3(0, 1, 0);
    let last = 0;

    const tick = () => {
      requestAnimationFrame(tick);
      if (this.paused) return;
      const t = this.clock.getElapsedTime();
      const dt = Math.min(0.1, t - last);
      last = t;

      this._stepCrowd(dt);
      this.windU.value = t;
      this._stepTOD(dt);
      this.cabins.forEach(cb => {
        const u = cb.userData;
        cb.position.y = u.base + (0.5 + 0.5 * Math.sin(t * u.sp + u.ph)) * u.range;
      });
      if (this.cb.onTick) this.cb.onTick(t, dt);

      this.jets.forEach(j => {
        const ph = j.userData.ph || 0;
        if (ph === 99) {
          j.scale.set(1 + Math.sin(t * 5) * 0.12, 1.0 + Math.sin(t * 4.2) * 0.18, 1 + Math.sin(t * 5) * 0.12);
        } else {
          j.scale.y = 0.96 + Math.sin(t * 4.5 + ph) * 0.08;
        }
      });
      if (this.waterRipples) {
        this.waterRipples.forEach(rp => {
          const p = (t * 0.35 + rp.userData.ph) % 1;
          const sc = 0.7 + p * 1.45;
          rp.scale.set(sc, sc, 1);
          rp.material.opacity = (1 - p) * 0.55;
        });
      }
      if (this.fountainMist) {
        this.fountainMist.forEach(d => {
          d.position.y = d.userData.baseY + Math.sin(t * 6 + d.userData.ph) * 0.11;
        });
      }
      if (this.water) this.water.rotation.y = t * 0.3;

      if (this.gLive.visible) {
        if (this.liveTarget) {
          this.gLive.position.lerp(this.liveTarget, Math.min(1, dt * 10));
        }
        const s = 1 + Math.sin(t * 4.5) * 0.35;
        this.liveRing.scale.set(s, s, 1);
        this.liveRing.material.opacity = 0.85 - (s - 0.65) * 0.8;
        if (this.camMode === 'live') {
          this.tween = null;
          const p = this.gLive.position, old = this.ctl.target.clone();
          this.ctl.target.lerp(new THREE.Vector3(p.x, 1, p.z), 0.14);
          this.cam.position.add(this.ctl.target.clone().sub(old));
        }
      }

      if (this.routeAnim.chev && this.routeAnim.len > 0) {
        const n = this.routeAnim.chev.count;
        const ph = (t * 0.85) % 0.95;
        for (let i = 0; i < n; i++) {
          let a = (i * 0.95 + ph) % this.routeAnim.len;
          let k = 0;
          while (k < this.routeAnim.segs.length - 1 && a > this.routeAnim.segs[k].len) {
            a -= this.routeAnim.segs[k].len; k++;
          }
          const sg = this.routeAnim.segs[k];
          v.lerpVectors(sg.a, sg.b, a / (sg.len || 1));
          q.setFromAxisAngle(yAxis, Math.atan2(sg.b.x - sg.a.x, sg.b.z - sg.a.z));
          mm.compose(v, q, one);
          this.routeAnim.chev.setMatrixAt(i, mm);
        }
        this.routeAnim.chev.instanceMatrix.needsUpdate = true;
      }

      // Smooth arc-length route walker that reaches exact destination B cleanly and pauses 1.5s
      if (this.walker && this.routeAnim.segs.length > 0 && this.routeAnim.len > 0) {
        const total = this.routeAnim.len;
        if (this.walkPause > 0) {
          this.walkPause -= dt;
          if (this.walkPause <= 0) this.walkDist = 0;
          this.walker.userData.anim(0);
        } else {
          const walkSpeed = Math.max(2.6, total / 14);
          this.walkDist += dt * walkSpeed;
          if (this.walkDist >= total) {
            this.walkDist = total;
            this.walkPause = 1.5;
          }
          let rem = this.walkDist;
          let k = 0;
          while (k < this.routeAnim.segs.length - 1 && rem > this.routeAnim.segs[k].len) {
            rem -= this.routeAnim.segs[k].len;
            k++;
          }
          const sg = this.routeAnim.segs[k];
          const frac = Math.max(0, Math.min(1, rem / (sg.len || 1)));
          this.walker.position.lerpVectors(sg.a, sg.b, frac);
          this.walker.position.y = 0.05;
          this.walker.rotation.y = Math.atan2(sg.b.x - sg.a.x, sg.b.z - sg.a.z);
          this.walker.userData.anim(this.walkDist * 4.5);
        }
        if (this.camMode === 'walk') {
          this.tween = null;
          const p = this.walker.position, old = this.ctl.target.clone();
          this.ctl.target.lerp(new THREE.Vector3(p.x, 1, p.z), 0.14);
          this.cam.position.add(this.ctl.target.clone().sub(old));
        }
      }

      if (this.tween) {
        this.tween.t = Math.min(1, this.tween.t + dt / 1.2);
        const e = this.tween.t * this.tween.t * (3 - 2 * this.tween.t);
        this.cam.position.lerpVectors(this.tween.p0, this.tween.p1, e);
        this.ctl.target.lerpVectors(this.tween.t0, this.tween.t1, e);
        if (this.tween.t >= 1) this.tween = null;
      }

      this.ctl.update();
      if ((this._fxN = (this._fxN || 0) + 1) % 20 === 0) this._fixMaterials();
      this.renderer.render(this.scene, this.cam);
    };
    tick();
  }
}
