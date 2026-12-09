/* ===== Indoor 3D View: cutaway block, U-stairs, animated lift, guided walker =====
   Own WebGL renderer/scene (PBR materials, ACES tone mapping, soft shadows, sky reflections).
   Route comes from IndoorBuilding.route() (Dijkstra) in indoor_data.js. */
class IndoorView {
  constructor(host, hooks = {}) {
    this.host = host;
    this.hooks = hooks;
    this.isOpen = false;
    this.bld = null;
    this.route = null;
    this.mode = 'auto';
    this.camMode = 'follow';
    this.showAll = false;
    this.xray = false;
    this.raf = 0;
    this.threeReady = false;
    this.root = null;
    this.floorGroups = [];
    this.visibleTop = 99;
    this.seq = [];
    this.seqI = 0;
    this.state = 'idle';
    this.texCache = {};
    this._buildUI();
  }

  /* ------------------------------------------------------------------ UI */
  _buildUI() {
    const el = document.createElement('div');
    el.id = 'indoor';
    el.className = 'indoor';
    el.innerHTML = `
      <div class="in-canvas" id="inCanvas"></div>
      <div class="in-top">
        <button id="inBack" class="in-btn">← Campus</button>
        <div class="in-title"><b id="inTitle">Inside Block</b><small id="inSub"></small></div>
        <div class="in-cams">
          <button data-cam="follow" class="active">🎥 Follow</button>
          <button data-cam="overview">🏢 Cutaway</button>
          <button data-cam="plan">🗺️ Plan</button>
        </div>
      </div>
      <div class="in-hud" id="inHud"></div>
      <div class="in-floors" id="inFloors"></div>
      <aside class="in-panel">
        <div class="in-row"><label for="inBld">Block</label><select id="inBld"></select></div>
        <div class="in-row"><label for="inFrom">From</label><select id="inFrom"></select></div>
        <div class="in-row"><label for="inTo">To (room / class)</label><select id="inTo"></select></div>
        <div class="in-modes" id="inModes">
          <button data-m="auto" class="on">⚡ Best</button>
          <button data-m="stairs">🪜 Stairs</button>
          <button data-m="lift">🛗 Lift</button>
        </div>
        <button id="inGo" class="in-go">▶ Show me the way</button>
        <div id="inCmp" class="in-cmp"></div>
        <label class="in-chk"><input type="checkbox" id="inAll"> Show whole building (all floors)</label>
        <label class="in-chk"><input type="checkbox" id="inXray"> X-ray walls</label>
        <ol id="inSteps" class="in-steps"></ol>
      </aside>`;
    this.host.appendChild(el);
    this.el = el;
    const $ = s => el.querySelector(s);
    this.ui = {
      canvas: $('#inCanvas'), title: $('#inTitle'), sub: $('#inSub'), hud: $('#inHud'), floors: $('#inFloors'),
      bld: $('#inBld'), from: $('#inFrom'), to: $('#inTo'), cmp: $('#inCmp'), steps: $('#inSteps'),
      all: $('#inAll'), xray: $('#inXray'), go: $('#inGo')
    };
    this.ui.bld.innerHTML = IndoorRegistry.ids().map(id => `<option value="${id}">${IndoorRegistry.get(id).name}</option>`).join('');
    $('#inBack').onclick = () => this.close();
    this.ui.bld.onchange = () => this.setBuilding(this.ui.bld.value);
    this.ui.go.onclick = () => this.start();
    this.ui.to.onchange = () => this.start();
    this.ui.from.onchange = () => this.start();
    this.ui.all.onchange = () => { this.showAll = this.ui.all.checked; this._applyFocus(true); };
    this.ui.xray.onchange = () => { this.xray = this.ui.xray.checked; this._applyXray(); };
    el.querySelectorAll('#inModes button').forEach(b => {
      b.onclick = () => {
        this.mode = b.dataset.m;
        el.querySelectorAll('#inModes button').forEach(x => x.classList.toggle('on', x === b));
        this.start();
      };
    });
    el.querySelectorAll('.in-cams button').forEach(b => {
      b.onclick = () => {
        this.camMode = b.dataset.cam;
        el.querySelectorAll('.in-cams button').forEach(x => x.classList.toggle('active', x === b));
        this.controls.enabled = this.camMode !== 'follow';
        this._camModeApplied = null;
        this._applyFocus(true);
      };
    });
  }

  /* ---------------------------------------------------------- public API */
  open(buildingId, roomId, mode) {
    if (!IndoorRegistry.has(buildingId)) return false;
    this.el.classList.add('open');
    this.isOpen = true;
    if (this.hooks.onOpen) this.hooks.onOpen();
    this._ensureThree();
    this._resize();
    if (mode) {
      this.mode = mode;
      this.el.querySelectorAll('#inModes button').forEach(x => x.classList.toggle('on', x.dataset.m === mode));
    }
    this.setBuilding(buildingId, roomId);
    if (!this.raf) this._loop();
    return true;
  }

  close() {
    this.isOpen = false;
    this.el.classList.remove('open');
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.hooks.onClose) this.hooks.onClose();
  }

  setBuilding(id, roomId) {
    this.bld = IndoorRegistry.get(id);
    this.ui.bld.value = id;
    const b = this.bld;
    this.ui.title.textContent = b.name;
    this.ui.sub.textContent = `${b.floors} floors · ${b.hasLift ? 'Stairs + Lift' : 'Stairs only'}`;
    this.el.querySelectorAll('#inModes button[data-m="lift"]').forEach(x => { x.disabled = !b.hasLift; x.style.opacity = b.hasLift ? 1 : 0.4; });
    if (!b.hasLift && this.mode === 'lift') {
      this.mode = 'auto';
      this.el.querySelectorAll('#inModes button').forEach(x => x.classList.toggle('on', x.dataset.m === 'auto'));
    }
    const byFloor = b.roomsByFloor();
    const roomOpts = byFloor.map((rs, f) =>
      `<optgroup label="${floorLabel(f)}">${rs.map(r => `<option value="${r.id}">${r.label}</option>`).join('')}</optgroup>`).join('');
    this.ui.from.innerHTML = `<option value="ENT">🚪 Main Entrance</option>${roomOpts}`;
    this.ui.to.innerHTML = roomOpts;
    this.ui.from.value = 'ENT';
    let target = roomId;
    if (!target || !b.roomById[target]) {
      const top = b.floors - 1;
      const rm = b.rooms.find(r => r.floor === Math.min(top, 2) && r.side === 'N' && r.slot === 1) || byFloor[top][0];
      target = rm.id;
    }
    this.ui.to.value = target;
    this._camModeApplied = null;
    this._buildBuilding();
    this.start();
  }

  /* compute route + start the guided walk */
  start() {
    const b = this.bld;
    if (!b) return;
    const from = this.ui.from.value, to = this.ui.to.value;
    if (from === 'ENT' ? false : from === to) { this.ui.steps.innerHTML = '<li>Choose two different rooms.</li>'; return; }
    const cmp = b.compare(from, to);
    const r = cmp[this.mode] || null;
    if (!r) { this.ui.steps.innerHTML = '<li>No route with that option in this block.</li>'; return; }
    this.route = r;
    const f = x => x ? `${Math.round(x.timeSec)} s · ${Math.round(x.distM)} m` : 'n/a';
    this.ui.cmp.innerHTML = `
      <div class="${r.mode === 'stairs' ? 'hi' : ''}">🪜 Stairs<b>${f(cmp.stairs)}</b></div>
      <div class="${r.mode === 'lift' ? 'hi' : ''}">🛗 Lift<b>${b.hasLift ? f(cmp.lift) : 'no lift'}</b></div>
      <small>Dijkstra over the indoor graph · ${r.visited} nodes visited${this.mode === 'auto' ? ' · best = ' + (cmp.auto.mode === 'lift' ? 'Lift' : 'Stairs') : ''}</small>`;
    this.steps = b.directions(r);
    this.ui.steps.innerHTML = this.steps.map((s, i) => `<li data-i="${i}"><span>${s.icon}</span><div>${s.text}</div></li>`).join('');
    this.destRoom = b.roomById[to];
    this.destFloor = b.nodes[b.nodeOf(to)].f;
    this.srcFloor = b.nodes[b.nodeOf(from)].f;
    this._markDestination();
    this._buildRouteVisuals();
    this._buildSequence();
    this._applyFocus(true);
    this._buildFloorIndicator();
  }

  /* ----------------------------------------------------------- three init */
  _ensureThree() {
    if (this.threeReady) return;
    this.threeReady = true;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.ui.canvas.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this._skyTexture();
    this.scene.fog = new THREE.Fog(this._col(0xcfe0ec), 70, 190);
    this.cam = new THREE.PerspectiveCamera(48, 1, 0.1, 400);
    this.controls = new THREE.OrbitControls(this.cam, r.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = 1.52;
    this.controls.enabled = false;

    // sky reflections for glass / metal
    try {
      const envScene = new THREE.Scene();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16),
        new THREE.MeshBasicMaterial({ map: this._skyTexture(true), side: THREE.BackSide }));
      envScene.add(dome);
      const sun = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff2d0 }));
      sun.position.set(-20, 30, 25);
      envScene.add(sun);
      const pm = new THREE.PMREMGenerator(r);
      this.envMap = pm.fromScene(envScene, 0.03).texture;
      pm.dispose();
    } catch (e) { this.envMap = null; }

    this.hemi = new THREE.HemisphereLight(this._col(0xdbeaff), this._col(0x8b8470), 0.95);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(this._col(0xfff1d6), 1.9);
    this.sun.position.set(-18, 34, 26);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.fill = new THREE.DirectionalLight(this._col(0xbcd4ff), 0.45);
    this.fill.position.set(22, 14, -20);
    this.scene.add(this.fill);

    this.clock = new THREE.Clock();
    window.addEventListener('resize', () => { if (this.isOpen) this._resize(); });
  }

  _skyTexture(forEnv) {
    const c = document.createElement('canvas');
    c.width = 4; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#3f7fc4'); gr.addColorStop(0.55, '#9cc6e8'); gr.addColorStop(1, '#eaf2f6');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  _resize() {
    if (!this.renderer) return;
    const w = this.ui.canvas.clientWidth || 800, h = this.ui.canvas.clientHeight || 500;
    this.renderer.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  /* ----------------------------------------------------------- helpers */
  _col(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  _mat(hex, o = {}) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: this._col(hex), roughness: 0.8, metalness: 0 }, o));
  }
  _basic(hex, o = {}) {
    return new THREE.MeshBasicMaterial(Object.assign({ color: this._col(hex), toneMapped: false }, o));
  }
  _tex(key, w, h, draw, rx = 1, ry = 1) {
    const k = key;
    if (!this.texCache[k]) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.encoding = THREE.sRGBEncoding;
      t.anisotropy = 8;
      this.texCache[k] = t;
    }
    const t = this.texCache[k].clone();
    t.needsUpdate = true;
    t.repeat.set(rx, ry);
    return t;
  }
  _tileDraw(base, grout) {
    return (g, w, h) => {
      g.fillStyle = grout; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
        const k = 0.94 + ((x * 7 + y * 13) % 5) * 0.015;
        g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
        g.fillRect(x * w / 2 + 2, y * h / 2 + 2, w / 2 - 4, h / 2 - 4);
      }
    };
  }
  _label(text, opt = {}) {
    const key = 'lbl:' + text + (opt.bg || '') + (opt.fg || '');
    if (!this.texCache[key]) {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 128;
      const g = c.getContext('2d');
      const bg = opt.bg || '#0f2229', fg = opt.fg || '#ffffff';
      g.fillStyle = bg;
      g.beginPath();
      const r = 26; g.moveTo(r, 6); g.arcTo(506, 6, 506, 122, r); g.arcTo(506, 122, 6, 122, r); g.arcTo(6, 122, 6, 6, r); g.arcTo(6, 6, 506, 6, r);
      g.fill();
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = 54;
      g.font = `700 ${fs}px sans-serif`;
      while (g.measureText(text).width > 470 && fs > 22) { fs -= 3; g.font = `700 ${fs}px sans-serif`; }
      g.fillText(text, 256, 68);
      const t = new THREE.CanvasTexture(c);
      t.encoding = THREE.sRGBEncoding;
      this.texCache[key] = t;
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texCache[key], transparent: true, toneMapped: false, depthWrite: false }));
    const sc = opt.scale || 1.5;
    s.scale.set(sc, sc / 4, 1);
    return s;
  }
  /* many boxes -> one InstancedMesh. list: [x,y,z,w,h,d] (centre based) */
  _boxes(list, mat, parent, cast = true, recv = true) {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length);
    const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    list.forEach((b, i) => {
      p.set(b[0], b[1], b[2]); s.set(b[3], b[4], b[5]);
      mx.compose(p, q, s);
      m.setMatrixAt(i, mx);
    });
    m.instanceMatrix.needsUpdate = true;
    m.castShadow = cast; m.receiveShadow = recv;
    parent.add(m);
    return m;
  }
  _mesh(geo, mat, x, y, z, parent, cast = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast; m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /* --------------------------------------------------- building geometry */
  _clearRoot() {
    if (this.root) {
      this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      this.scene.remove(this.root);
    }
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.floorGroups = [];
    this.walker = null;
    this.routeGroup = null;
    this.lift = null;
    this.cabin = null;
    this.liftGroupFloors = [];
    this.chev = null;
    this.destRing = null;
    this._hlStep = -1;
  }

  _buildBuilding() {
    const b = this.bld, C = INDOOR_CFG;
    this._clearRoot();
    const FH = C.FH, H = FH - 0.3;
    const Lx = b.Lx, D = b.D;
    const M = this.mats = {
      wall: this._mat(0xf1eee6, { roughness: 0.92 }),
      wallExt: this._mat(0xe6e0d2, { roughness: 0.9 }),
      trim: this._mat(0x8a8f96, { roughness: 0.4, metalness: 0.7, envMap: this.envMap, envMapIntensity: 0.8 }),
      wood: this._mat(0xa9764a, { roughness: 0.55 }),
      woodDark: this._mat(0x6b4a32, { roughness: 0.6 }),
      chair: this._mat(0x30445a, { roughness: 0.7 }),
      board: this._mat(0xfafafa, { roughness: 0.3 }),
      screen: this._mat(0x0e1722, { roughness: 0.2, metalness: 0.3, emissive: this._col(0x1b5fa8), emissiveIntensity: 0.6 }),
      stair: this._mat(0xd9d4c8, { roughness: 0.75 }),
      nosing: this._mat(0xf2b01e, { roughness: 0.6 }),
      rail: this._mat(0x9aa3ab, { roughness: 0.3, metalness: 0.85, envMap: this.envMap, envMapIntensity: 1.0 }),
      glass: this._mat(0xa8d6ea, { roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.2, envMap: this.envMap, envMapIntensity: 1.3, depthWrite: false }),
      glassShaft: this._mat(0x9ad0e2, { roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.25, envMap: this.envMap, envMapIntensity: 1.2, depthWrite: false }),
      steel: this._mat(0xc3c9cf, { roughness: 0.28, metalness: 0.9, envMap: this.envMap, envMapIntensity: 1.2 }),
      door: this._mat(0xb68a5c, { roughness: 0.5 }),
      accent: this._mat(this._accent(b.id), { roughness: 0.6 }),
      plant: this._mat(0x3f8a45, { roughness: 0.9 }),
      pot: this._mat(0x7b5a44, { roughness: 0.8 })
    };
    this.glassMats = [M.glass];
    this.wallMats = [M.wallExt];

    // ground, forecourt, plinth
    const gtex = this._tex('grass', 128, 128, (g, w, h) => {
      g.fillStyle = '#6a9a50'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${40 + Math.random() * 40 | 0},${110 + Math.random() * 60 | 0},${40 + Math.random() * 30 | 0},.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    }, 40, 40);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: gtex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.42; ground.receiveShadow = true;
    this.root.add(ground);
    const paveT = this._tex('pave', 128, 128, this._tileDraw([196, 188, 172], '#8f877a'), Lx / 3, 4);
    const pave = new THREE.Mesh(new THREE.PlaneGeometry(Lx + 8, 9), new THREE.MeshStandardMaterial({ map: paveT, roughness: 0.85 }));
    pave.rotation.x = -Math.PI / 2; pave.position.set(0, -0.395, D / 2 + 4.8); pave.receiveShadow = true;
    this.root.add(pave);
    this._mesh(new THREE.BoxGeometry(Lx + 0.6, 0.5, D + 0.6), this._mat(0xb8b2a6), 0, -0.2, 0, this.root, false);
    // entrance steps
    const xm = b.nodes['ENT'].x;
    for (let s = 0; s < 2; s++) this._mesh(new THREE.BoxGeometry(4.6, 0.16, 0.5), this._mat(0xcfc9bd), xm, -0.32 + s * 0.16, D / 2 + 0.75 - s * 0.45, this.root, false);
    // lawn trees / shrubs
    for (let i = 0; i < 9; i++) {
      const tx = -Lx / 2 - 3 + (i / 8) * (Lx + 6), tz = -D / 2 - 5 - (i % 3) * 2;
      this._tree(tx, tz);
    }
    [-1, 1].forEach(sd => this._tree(sd * (Lx / 2 + 4), D / 2 + 3));

    // per floor
    for (let f = 0; f < b.floors; f++) {
      const g = new THREE.Group();
      this.root.add(g);
      this.floorGroups.push(g);
      this._buildFloor(g, f, H);
    }
    // stairs between floors
    for (let f = 0; f < b.floors - 1; f++) this._buildStairFlight(this.floorGroups[f], f);
    // rails around stair void on every floor except the ground
    for (let f = 1; f < b.floors; f++) this._buildVoidRail(this.floorGroups[f], f);
    // lift
    if (b.hasLift) this._buildLift();

    // entrance signage
    const sign = this._label(b.name + ' · Main Entrance', { bg: '#0f2229', scale: 4.2 });
    sign.position.set(xm, 3.4, D / 2 + 0.3);
    this.floorGroups[0].add(sign);

    // shadow frustum
    const R = Math.max(Lx, D) * 0.75;
    Object.assign(this.sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 140 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.target.position.set(0, 4, 0);
    this._applyXray();
  }

  _accent(id) { const a = [0xe8590c, 0x1e6fe0, 0x2a9d8f, 0xd62828, 0x7c3aed]; return a[id.charCodeAt(0) % a.length]; }

  _tree(x, z) {
    const g = new THREE.Group();
    this._mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.8, 8), this._mat(0x6a4b35), 0, 0.5, 0, g);
    const m = this._mat(0x3c8a43, { roughness: 0.95 });
    this._mesh(new THREE.SphereGeometry(1.2, 12, 10), m, 0, 2.1, 0, g);
    this._mesh(new THREE.SphereGeometry(0.9, 12, 10), m, 0.5, 2.7, 0.2, g);
    g.position.set(x, -0.42, z);
    this.root.add(g);
  }

  _buildFloor(g, f, H) {
    const b = this.bld, C = INDOOR_CFG, M = this.mats;
    const FH = C.FH, Lx = b.Lx, D = b.D, y = f * FH;
    const hw = 0.075;      // half thickness of partitions
    const cz = C.corrW / 2;

    /* ---- slab with stair void + lift shaft opening ---- */
    const ox = 0.15;
    const shape = new THREE.Shape();
    const X0 = -Lx / 2 - ox, X1 = Lx / 2 + ox, Z0 = -D / 2 - ox, Z1 = D / 2 + ox;
    // shape y = -world z (see rotateX below)
    shape.moveTo(X0, -Z0); shape.lineTo(X1, -Z0); shape.lineTo(X1, -Z1); shape.lineTo(X0, -Z1); shape.lineTo(X0, -Z0);
    const hole = (x0, x1, z0, z1) => {
      const p = new THREE.Path();
      p.moveTo(x0, -z0); p.lineTo(x0, -z1); p.lineTo(x1, -z1); p.lineTo(x1, -z0); p.lineTo(x0, -z0);
      shape.holes.push(p);
    };
    if (f >= 1) {
      hole(b.x0 + 0.25, b.x0 + C.coreW - 0.1, -D / 2 + 0.2, -1.45);
      if (b.hasLift) hole(b.lift.x - b.lift.w / 2, b.lift.x + b.lift.w / 2, b.lift.zc - b.lift.d / 2, b.lift.zc + b.lift.d / 2);
    }
    const thick = f === 0 ? 0.3 : 0.3;
    const sg = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
    sg.rotateX(-Math.PI / 2);
    const slabTex = this._tex('slab' + b.id, 128, 128, this._tileDraw([228, 222, 210], '#b9b2a4'), 0.5, 0.5);
    const slab = new THREE.Mesh(sg, [this._mat(0xe4ded2, { map: slabTex, roughness: 0.35, metalness: 0.02 }), this._mat(0xcfc9bd)]);
    // ExtrudeGeometry groups: 0 = caps (top/bottom), 1 = sides
    slab.position.y = y - thick;
    slab.castShadow = true; slab.receiveShadow = true;
    g.add(slab);

    // corridor floor strip
    const cT = this._tex('corr' + b.id, 128, 128, this._tileDraw([206, 198, 184], '#8c8578'), Lx / 2.0, C.corrW / 2.0);
    const corr = new THREE.Mesh(new THREE.PlaneGeometry(Lx - 0.3, C.corrW), new THREE.MeshStandardMaterial({ map: cT, roughness: 0.28, metalness: 0.05, envMap: this.envMap, envMapIntensity: 0.25 }));
    corr.rotation.x = -Math.PI / 2; corr.position.set(0, y + 0.006, 0); corr.receiveShadow = true;
    g.add(corr);
    // accent skirting stripe along corridor edges
    this._boxes([[0, y + 0.012, cz - 0.07, Lx - 0.3, 0.012, 0.1], [0, y + 0.012, -cz + 0.07, Lx - 0.3, 0.012, 0.1]], M.accent, g, false, true);

    /* ---- exterior walls (west/east solid, north/south glazed) ---- */
    const ext = [];
    ext.push([-Lx / 2, y + H / 2, 0, 0.2, H, D + 0.2]);
    ext.push([Lx / 2, y + H / 2, 0, 0.2, H, D + 0.2]);
    // spandrels (opaque band) under windows on N/S
    [-D / 2, D / 2].forEach(z => ext.push([0, y + 0.45, z, Lx, 0.9, 0.2]));
    this._boxes(ext, M.wallExt, g);
    // upper band + mullions
    const mull = [];
    for (let x = b.x0; x <= b.xe + 0.01; x += C.roomW) {
      const xx = Math.min(x, b.xe);
      [-D / 2, D / 2].forEach(z => mull.push([xx, y + H / 2 + 0.45, z, 0.1, H - 0.9, 0.12]));
    }
    this._boxes(mull, M.trim, g);
    const glassList = [];
    [-D / 2, D / 2].forEach(z => glassList.push([0, y + 0.9 + (H - 0.9) / 2, z, Lx, H - 0.9, 0.03]));
    // leave the entrance open on ground floor south side
    if (f === 0) {
      glassList.pop();
      const xm = b.nodes['ENT'].x, gw = 2.6;
      const left = [b.x0, xm - gw / 2], right = [xm + gw / 2, b.xe];
      [left, right].forEach(([a, c]) => glassList.push([(a + c) / 2, y + 0.9 + (H - 0.9) / 2, D / 2, c - a, H - 0.9, 0.03]));
      // entrance door frame + glass doors (open)
      this._boxes([[xm - gw / 2, y + 1.1, D / 2, 0.12, 2.2, 0.16], [xm + gw / 2, y + 1.1, D / 2, 0.12, 2.2, 0.16], [xm, y + 2.25, D / 2, gw + 0.1, 0.12, 0.16]], M.steel, g);
    }
    const gl = this._boxes(glassList, M.glass, g, false, false);
    if (gl) gl.renderOrder = 2;
    // south spandrel gap at entrance (cut visually with a floor-level marker)
    if (f === 0) {
      const xm = b.nodes['ENT'].x;
      this._mesh(new THREE.BoxGeometry(2.6, 0.02, 0.9), this._mat(0x3a4650, { roughness: 0.6 }), xm, 0.012, D / 2 + 0.3, g, false); // door mat
    }

    /* ---- partitions with door gaps ---- */
    const walls = [], lintels = [];
    const dw = 1.1;
    const slots = this.bld.rooms.filter(r => r.floor === f);
    slots.forEach(r => {
      const z = r.doorZ;
      const a = r.rect.x0, c = r.rect.x1;
      if (r.isEntrance) {
        // lobby is open to the corridor: no door wall; keep half-height reception counter instead
        return;
      }
      walls.push([(a + (r.x - dw / 2)) / 2, y + H / 2, z, (r.x - dw / 2) - a, H, hw * 2]);
      walls.push([((r.x + dw / 2) + c) / 2, y + H / 2, z, c - (r.x + dw / 2), H, hw * 2]);
      lintels.push([r.x, y + (2.1 + H) / 2, z, dw, H - 2.1, hw * 2]);
    });
    // dividers between slots
    const bounds = [];
    for (let i = 0; i <= b.n; i++) bounds.push(b.roomsStart + i * C.roomW);
    bounds.push(b.x0 + C.coreW === b.roomsStart ? b.roomsStart : b.roomsStart);
    [...new Set(bounds)].forEach(x => {
      // north dividers (stair/lift cores bounded by the first/last)
      walls.push([x, y + H / 2, -(cz + C.roomD / 2), hw * 2, H, C.roomD]);
      // south dividers (entrance lobby gets full-width lobby - keep dividers anyway)
      walls.push([x, y + H / 2, (cz + C.roomD / 2), hw * 2, H, C.roomD]);
    });
    // south washroom blocks bounded
    const wm = this._boxes(walls, M.wall, g);
    this._boxes(lintels, M.wall, g);

    // doors (open leaves) + name signs
    const doorGeo = new THREE.BoxGeometry(0.9, 2.05, 0.045); doorGeo.translate(0.45, 1.025, 0);
    slots.forEach(r => {
      if (r.isEntrance) return;
      const sgn = r.doorZ > 0 ? 1 : -1;
      const d = new THREE.Mesh(doorGeo, M.door);
      d.position.set(r.x - 0.45, y, r.doorZ);
      d.rotation.y = sgn * -1.35;
      d.castShadow = true;
      g.add(d);
      const sign = this._label(r.id, { bg: '#13313d', scale: 1.15 });
      sign.position.set(r.x, y + 2.42, r.doorZ - sgn * 0.12);
      sign.userData.roomId = r.id;
      g.add(sign);
    });

    /* ---- furniture ---- */
    const desks = [], chairs = [], boards = [], screens = [], woodDark = [], greens = [], pots = [];
    slots.forEach(r => {
      const zc = (r.rect.z0 + r.rect.z1) / 2, xa = r.rect.x0;
      if (r.type === 'classroom') {
        boards.push([xa + 0.2, y + 1.55, zc, 0.04, 1.1, 3.4]);
        woodDark.push([xa + 0.6, y + 0.4, zc, 0.6, 0.8, 1.4]);
        for (let rx = 0; rx < 3; rx++) for (let k = 0; k < 4; k++) {
          const dx = xa + 1.5 + rx * 1.0, dz = zc - 1.65 + k * 1.1;
          desks.push([dx, y + 0.72, dz, 0.5, 0.05, 0.9]);
          woodDark.push([dx, y + 0.36, dz, 0.46, 0.7, 0.05]);
          chairs.push([dx + 0.5, y + 0.45, dz, 0.4, 0.06, 0.4]);
          chairs.push([dx + 0.68, y + 0.75, dz, 0.05, 0.55, 0.4]);
        }
      } else if (r.type === 'lab') {
        [-1.3, 1.3].forEach(dz => {
          desks.push([(r.rect.x0 + r.rect.x1) / 2, y + 0.75, zc + dz, 3.4, 0.06, 0.8]);
          for (let k = 0; k < 4; k++) {
            screens.push([r.rect.x0 + 0.9 + k * 0.85, y + 1.0, zc + dz, 0.5, 0.35, 0.05]);
            chairs.push([r.rect.x0 + 0.9 + k * 0.85, y + 0.45, zc + dz + (dz > 0 ? 0.65 : -0.65), 0.4, 0.06, 0.4]);
          }
        });
      } else if (r.type === 'office' || r.type === 'hall') {
        desks.push([r.x, y + 0.74, zc, 1.6, 0.06, 0.8]);
        woodDark.push([r.x, y + 0.37, zc, 1.5, 0.7, 0.06]);
        chairs.push([r.x, y + 0.45, zc + (r.side === 'S' ? 0.9 : -0.9), 0.5, 0.07, 0.5]);
        woodDark.push([xa + 0.4, y + 1.0, zc + 1.6, 0.4, 2.0, 1.0]);
      } else if (r.type === 'service') {
        for (let k = 0; k < 3; k++) woodDark.push([r.rect.x0 + 0.7 + k * 1.0, y + 1.0, r.rect.z0 + 2.8, 0.06, 2.0, 1.4]);
      } else if (r.type === 'entrance') {
        woodDark.push([r.x + 1.4, y + 0.55, r.rect.z0 + 2.2, 2.2, 1.1, 0.7]);   // reception desk
        pots.push([r.x - 1.6, y + 0.3, r.rect.z1 - 0.7, 0.5, 0.6, 0.5]);
        greens.push([r.x - 1.6, y + 0.95, r.rect.z1 - 0.7, 0.7, 0.8, 0.7]);
      }
    });
    this._boxes(desks, M.wood, g);
    this._boxes(woodDark, M.woodDark, g);
    this._boxes(chairs, M.chair, g);
    this._boxes(boards, M.board, g, false);
    this._boxes(screens, M.screen, g, false);
    this._boxes(pots, M.pot, g);
    this._boxes(greens, M.plant, g);
    // corridor benches + plants
    const benches = [];
    for (let i = 1; i < b.n - 1; i += 2) benches.push([b.roomsStart + (i + 0.5) * C.roomW + 1.4, y + 0.22, 0.95, 1.5, 0.08, 0.35]);
    this._boxes(benches, M.chair, g);
    // fire extinguisher style accent + floor number on east wall
    const fl = this._label(floorLabel(f), { bg: '#' + this._accent(b.id).toString(16).padStart(6, '0'), scale: 2.2 });
    fl.position.set(b.xe - 0.3, y + 2.3, 0.0);
    g.add(fl);
  }

  /* U-shaped staircase between floor f and f+1 (two flights + mid landing) */
  _buildStairFlight(g, f) {
    const b = this.bld, C = INDOOR_CFG, M = this.mats, FH = C.FH;
    const y0 = f * FH, nSt = 10, rise = FH / 2 / nSt, run = 0.27;
    const zS = -1.45;                       // flight start edge (south)
    const steps = [], nos = [], stringers = [];
    const ax = b.stair.laneAx, bx = b.stair.laneBx, wFl = 1.35;
    for (let i = 0; i < nSt; i++) {
      // flight 1: lane A heading north (-z)
      const z1 = zS - run * (i + 0.5), yy1 = y0 + rise * (i + 1);
      steps.push([ax, yy1 - 0.08, z1, wFl, 0.16, run]);
      nos.push([ax, yy1 + 0.003, z1 - run / 2 + 0.025, wFl, 0.012, 0.05]);
      // flight 2: lane B heading south (+z), climbing from the landing
      const z2 = zS - run * (nSt - 0.5 - i), yy2 = y0 + FH / 2 + rise * (i + 1);
      steps.push([bx, yy2 - 0.08, z2, wFl, 0.16, run]);
      nos.push([bx, yy2 + 0.003, z2 + run / 2 - 0.025, wFl, 0.012, 0.05]);
    }
    this._boxes(steps, M.stair, g);
    this._boxes(nos, M.nosing, g, false);
    // mid landing
    const zL0 = zS - run * nSt, zL1 = -b.D / 2 + 0.2;
    const lz = (zL0 + zL1) / 2;
    this._mesh(new THREE.BoxGeometry(C.coreW - 0.4, 0.2, Math.abs(zL1 - zL0)), M.stair, b.x0 + C.coreW / 2, y0 + FH / 2 - 0.1, lz, g);
    // side rails (outer + central)
    const rails = [], posts = [];
    [[ax, -1], [bx, 1]].forEach(([x, s], idx) => {
      [-1, 1].forEach(side => {
        const rx = x + side * (wFl / 2 - 0.03);
        const len = run * nSt;
        const slope = Math.atan2(FH / 2, len);
        const r = this._mesh(new THREE.BoxGeometry(0.04, 0.04, Math.hypot(len, FH / 2)), M.rail, rx,
          idx === 0 ? y0 + FH / 4 + 0.95 : y0 + FH * 0.75 + 0.95, zS - len / 2, g, false);
        r.rotation.x = idx === 0 ? slope : -slope;
        for (let i = 0; i <= 5; i++) {
          const t = i / 5, zz = zS - len * t;
          const yy = idx === 0 ? y0 + (FH / 2) * t : y0 + FH / 2 + (FH / 2) * (1 - t);
          posts.push([rx, yy + 0.47, idx === 0 ? zz : zS - len * (1 - t), 0.03, 0.95, 0.03]);
        }
      });
    });
    this._boxes(posts, M.rail, g, false);
    // mid-landing wall rail
    this._mesh(new THREE.BoxGeometry(C.coreW - 0.5, 0.04, 0.04), M.rail, b.x0 + C.coreW / 2, y0 + FH / 2 + 0.95, zL0 - 0.05, g, false);
    // sign
    if (f === 0) {
      const s = this._label('🪜 STAIRS', { bg: '#14532d', scale: 1.7 });
      s.position.set(b.stair.laneAx - 0.4, 2.7, -1.3);
      g.add(s);
    }
  }

  _buildVoidRail(g, f) {
    const b = this.bld, C = INDOOR_CFG, M = this.mats, y = f * C.FH;
    const x0 = b.x0 + 0.25, x1 = b.x0 + C.coreW - 0.1, z = -1.45;
    const list = [[(x0 + x1) / 2, y + 0.95, z, x1 - x0, 0.04, 0.04], [(x0 + x1) / 2, y + 0.5, z, x1 - x0, 0.03, 0.03]];
    for (let x = x0; x <= x1 + 0.01; x += 0.7) list.push([x, y + 0.48, z, 0.03, 0.96, 0.03]);
    this._boxes(list, M.rail, g, false);
    // glass balustrade look
    this._mesh(new THREE.BoxGeometry(x1 - x0, 0.9, 0.02), M.glass, (x0 + x1) / 2, y + 0.5, z, g, false).renderOrder = 2;
  }

  /* ------------------------------------------------------------- lift */
  _buildLift() {
    const b = this.bld, C = INDOOR_CFG, M = this.mats, FH = C.FH;
    const L = b.lift, F = b.floors;
    this.liftGroupFloors = [];
    const lx = L.x, lz = L.zc, w = L.w, d = L.d;
    // shaft walls per floor: glass N/E/W + frame; door wall south with gap
    for (let f = 0; f < F; f++) {
      const g = this.floorGroups[f], y = f * FH;
      const H = FH - 0.3;
      this._mesh(new THREE.BoxGeometry(w, H, 0.03), M.glassShaft, lx, y + H / 2, lz - d / 2, g, false).renderOrder = 2;
      this._mesh(new THREE.BoxGeometry(0.03, H, d), M.glassShaft, lx - w / 2, y + H / 2, lz, g, false).renderOrder = 2;
      this._mesh(new THREE.BoxGeometry(0.03, H, d), M.glassShaft, lx + w / 2, y + H / 2, lz, g, false).renderOrder = 2;
      const fr = [];
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => fr.push([lx + sx * w / 2, y + H / 2, lz + sz * d / 2, 0.08, H, 0.08]));
      this._boxes(fr, M.steel, g);
      // south door wall: jambs + lintel
      const gap = 1.0, zS = lz + d / 2;
      const jw = (w - gap) / 2;
      this._boxes([
        [lx - (w / 2 + gap / 2) / 2, y + 1.05, zS, jw, 2.1, 0.12],
        [lx + (w / 2 + gap / 2) / 2, y + 1.05, zS, jw, 2.1, 0.12],
        [lx, y + (2.1 + H) / 2, zS, w, H - 2.1, 0.12]
      ], M.steel, g);
      // sliding outer doors
      const mk = () => this._mesh(new THREE.BoxGeometry(gap / 2, 2.1, 0.04), M.steel, lx, y + 1.05, zS, g);
      const dl = mk(), dr = mk();
      // call buttons (glow when called)
      const btn = this._mesh(new THREE.BoxGeometry(0.1, 0.2, 0.04), this._mat(0x222a30, { emissive: this._col(0xff5a1a), emissiveIntensity: 0 }), lx + w / 2 + 0.25, y + 1.1, zS + 0.07, g, false);
      this.liftGroupFloors.push({ dl, dr, btn, gap, zS, y });
      // floor-indicator above door
      const ind = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: this._indicatorTex(), toneMapped: false }));
      ind.position.set(lx, y + 2.28, zS + 0.065);
      g.add(ind);
      // floor name board next to lift
      const lab = this._label(`🛗 LIFT · ${floorShort(f)}`, { bg: '#1e3a8a', scale: 1.5 });
      lab.position.set(lx, y + 2.7, zS + 0.5);
      g.add(lab);
    }
    // cabin
    const cab = this.cabin = new THREE.Group();
    const cw = w - 0.35, cd = d - 0.35, ch = 2.35;
    this._mesh(new THREE.BoxGeometry(cw, 0.08, cd), this._mat(0x4a4f56, { roughness: 0.3, metalness: 0.3 }), 0, 0.04, 0, cab);
    this._mesh(new THREE.BoxGeometry(cw, 0.06, cd), this._mat(0xf4f1ea, { roughness: 0.5, emissive: this._col(0xfff3d8), emissiveIntensity: 0.5 }), 0, ch, 0, cab);
    const cabWall = this._mat(0xb8bec4, { roughness: 0.3, metalness: 0.85, envMap: this.envMap, envMapIntensity: 1.1 });
    this._mesh(new THREE.BoxGeometry(cw, ch, 0.05), cabWall, 0, ch / 2, -cd / 2, cab);
    this._mesh(new THREE.BoxGeometry(0.05, ch, cd), cabWall, -cw / 2, ch / 2, 0, cab);
    this._mesh(new THREE.BoxGeometry(0.05, ch, cd), cabWall, cw / 2, ch / 2, 0, cab);
    // cabin front: jambs + lintel + sliding doors
    const gap = 1.0, fz = cd / 2;
    this._mesh(new THREE.BoxGeometry((cw - gap) / 2, ch, 0.05), cabWall, -(cw + gap) / 4, ch / 2, fz, cab);
    this._mesh(new THREE.BoxGeometry((cw - gap) / 2, ch, 0.05), cabWall, (cw + gap) / 4, ch / 2, fz, cab);
    this.cabDL = this._mesh(new THREE.BoxGeometry(gap / 2, 2.1, 0.04), M.steel, 0, 1.05, fz, cab);
    this.cabDR = this._mesh(new THREE.BoxGeometry(gap / 2, 2.1, 0.04), M.steel, 0, 1.05, fz, cab);
    // inside floor display + handrail
    this.indTex = this._indicatorTex();
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: this.indTex, toneMapped: false }));
    disp.position.set(0, ch - 0.25, -cd / 2 + 0.04);
    cab.add(disp);
    this._mesh(new THREE.BoxGeometry(cw - 0.2, 0.04, 0.04), M.rail, 0, 0.95, -cd / 2 + 0.1, cab, false);
    const light = new THREE.PointLight(this._col(0xfff0d0), 0.55, 4.5);
    light.position.set(0, ch - 0.2, 0);
    cab.add(light);
    cab.position.set(lx, 0, lz);
    this.root.add(cab);
    // guide rails
    const rails = [];
    [-1, 1].forEach(sx => rails.push([lx + sx * (w / 2 - 0.1), (F * FH) / 2, lz - d / 2 + 0.12, 0.05, F * FH, 0.05]));
    this._boxes(rails, M.rail, this.root, false);
    this.lift = { y: 0, dest: null, doorsOpenFloor: -1, doorOpen: new Array(F).fill(0), cabDoor: 0, dir: 0, speedV: 0, floorShown: 0 };
    this._drawIndicator(0, 0);
  }

  _indicatorTex() {
    if (!this._indCanvas) {
      const c = this._indCanvas = document.createElement('canvas');
      c.width = 128; c.height = 64;
      this._indTexShared = new THREE.CanvasTexture(c);
      this._indTexShared.encoding = THREE.sRGBEncoding;
    }
    return this._indTexShared;
  }
  _drawIndicator(floor, dir) {
    const c = this._indCanvas;
    if (!c) return;
    const g = c.getContext('2d');
    g.fillStyle = '#05080b'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#ff7a2a'; g.font = '700 44px monospace'; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillText((dir > 0 ? '▲' : dir < 0 ? '▼' : '■') + ' ' + (floor === 0 ? 'G' : floor), 64, 34);
    this._indTexShared.needsUpdate = true;
  }

  /* --------------------------------------------------- stair waypoints */
  /* world points climbing from floor f -> f+1 (start at SW node, end at SW node above) */
  _stairPts(f) {
    const b = this.bld, C = INDOOR_CFG, FH = C.FH;
    const nSt = 10, rise = FH / 2 / nSt, run = 0.27, zS = -1.45;
    const y0 = f * FH, ax = b.stair.laneAx, bx = b.stair.laneBx;
    const P = [new THREE.Vector3(b.stair.x, y0, b.stair.z), new THREE.Vector3(ax, y0, zS + 0.2)];
    for (let i = 0; i < nSt; i++) P.push(new THREE.Vector3(ax, y0 + rise * (i + 1), zS - run * (i + 0.5)));
    const zL = zS - run * nSt - 0.6;
    P.push(new THREE.Vector3(ax, y0 + FH / 2, zL));
    P.push(new THREE.Vector3(bx, y0 + FH / 2, zL));
    for (let i = 0; i < nSt; i++) P.push(new THREE.Vector3(bx, y0 + FH / 2 + rise * (i + 1), zS - run * (nSt - 0.5 - i)));
    P.push(new THREE.Vector3(bx, y0 + FH, zS + 0.2));
    P.push(new THREE.Vector3(b.stair.x, y0 + FH, b.stair.z));
    return P;
  }

  /* ---------------------------------------------------- route visuals */
  _nodePos(id) {
    const n = this.bld.nodes[id];
    return new THREE.Vector3(n.x, n.f * INDOOR_CFG.FH, n.z);
  }

  _buildSequence() {
    const b = this.bld, R = this.route, FH = INDOOR_CFG.FH;
    this.seq = [];
    const steps = this.steps;
    const stepOf = ei => {
      let k = 0;
      steps.forEach((s, i) => { if (s.edgeStart <= ei && (s.edgeEnd === undefined || ei <= s.edgeEnd)) k = i; });
      return k;
    };
    let pts = [this._nodePos(R.nodes[0])];
    let walkStep = 0;
    const flush = (step, msg) => {
      if (pts.length > 1) this.seq.push({ type: 'walk', pts, speed: 1.7, step, msg });
      pts = [pts[pts.length - 1]];
    };
    for (let i = 0; i < R.edges.length; i++) {
      const e = R.edges[i];
      const fa = b.nodes[e.from], fb = b.nodes[e.to];
      if (e.kind === 'walk') {
        if (pts.length === 1) walkStep = stepOf(i);
        pts.push(this._nodePos(e.to));
      } else if (e.kind === 'stairs') {
        flush(walkStep, 'Walk to the staircase');
        const up = fb.f > fa.f;
        const lo = Math.min(fa.f, fb.f);
        let sp = this._stairPts(lo);
        if (!up) sp = sp.slice().reverse();
        this.seq.push({ type: 'stairs', pts: sp, speed: 1.15, step: stepOf(i), up, from: fa.f, to: fb.f, msg: `Taking the stairs ${up ? 'up ▲' : 'down ▼'}` });
        pts = [sp[sp.length - 1]];
        walkStep = stepOf(i);
      } else if (e.kind === 'lift') {
        if (fa.kind === 'lobby') {         // boarding
          flush(walkStep, 'Walk to the lift lobby');
          this.seq.push({ type: 'call', floor: fa.f, step: stepOf(i), msg: 'Pressing the call button… waiting for the lift' });
          this.seq.push({ type: 'enter', pts: [this._nodePos(e.from), this._nodePos(e.to)], speed: 1.1, step: stepOf(i), msg: 'Stepping into the lift' });
          pts = [this._nodePos(e.to)];
        } else if (fa.kind === 'cabin' && fb.kind === 'cabin') {
          const last = this.seq[this.seq.length - 1];
          if (last && last.type === 'ride' && last.open) { last.to = fb.f; }
          else this.seq.push({ type: 'ride', from: fa.f, to: fb.f, step: stepOf(i), open: true, msg: '' });
        } else {                              // exit
          const last = this.seq[this.seq.length - 1];
          if (last && last.type === 'ride') last.msg = `Lift going ${last.to > last.from ? 'up ▲' : 'down ▼'}`;
          this.seq.push({ type: 'exit', pts: [this._nodePos(e.from), this._nodePos(e.to)], speed: 1.1, step: stepOf(i), msg: 'Stepping out of the lift' });
          pts = [this._nodePos(e.to)];
          walkStep = stepOf(i);
        }
      }
    }
    flush(this.steps.length - 2 >= 0 ? this.steps.length - 2 : 0, `Walking to ${this.destRoom ? this.destRoom.label : 'the room'}`);
    // patch walk messages
    this.seq.forEach(a => {
      if (a.type === 'walk' && a.pts.length > 1) {
        const nextKind = null;
      }
    });
    this._replay();
  }

  _replay() {
    const b = this.bld;
    this.seqI = 0; this.actT = 0; this.actD = 0;
    this.state = 'run';
    this.arrivedAt = 0;
    this.holdT = 0.6;
    if (!this.walker) {
      this.walker = this._makePerson(0xff6a1a);
      this.root.add(this.walker);
    }
    const p0 = this._nodePos(this.route.nodes[0]);
    this.walker.position.copy(p0);
    this.walker.visible = true;
    this.heading = new THREE.Vector3(0, 0, -1);
    this.camPos = null;
    if (b.hasLift && this.lift) {
      const pf = Math.min(this._topFloorNeeded(), b.floors - 1);
      this.lift.y = pf * INDOOR_CFG.FH;
      this.lift.dest = null;
      this.lift.doorsOpenFloor = -1;
      this.lift.doorOpen.fill(0);
      this.lift.cabDoor = 0;
      this.liftGroupFloors.forEach(o => { o.btn.material.emissiveIntensity = 0; });
    }
    this.ringT = 0;
    this._walkedLen = 0;
    this._setHud('Starting…');
    this._highlightStep(0);
    this._applyFocus(true);
  }
  _topFloorNeeded() { return Math.max(this.destFloor, this.srcFloor, 1); }

  _buildRouteVisuals() {
    if (this.routeGroup) {
      this.routeGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      this.root.remove(this.routeGroup);
    }
    const g = this.routeGroup = new THREE.Group();
    this.root.add(g);
    // polyline of the whole trip
    const R = this.route, b = this.bld;
    const poly = [this._nodePos(R.nodes[0])];
    for (let i = 0; i < R.edges.length; i++) {
      const e = R.edges[i], fa = b.nodes[e.from], fb = b.nodes[e.to];
      if (e.kind === 'stairs') {
        let sp = this._stairPts(Math.min(fa.f, fb.f));
        if (fb.f < fa.f) sp = sp.slice().reverse();
        sp.slice(1).forEach(p => poly.push(p));
      } else {
        poly.push(this._nodePos(e.to));
      }
    }
    this.poly = poly;
    const orange = this._basic(0xff6a1a), white = this._basic(0xffffff);
    const lift = [];
    this.polySeg = [];
    let total = 0;
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i], c = poly[i + 1];
      const len = a.distanceTo(c);
      if (len < 1e-4) continue;
      this.polySeg.push({ a, b: c, len, start: total });
      total += len;
      const vertical = Math.abs(a.x - c.x) < 1e-4 && Math.abs(a.z - c.z) < 1e-4;
      if (vertical) {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, len, 12, 1, true), this._basic(0xff6a1a, { transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
        cyl.position.copy(a).lerp(c, 0.5); cyl.position.y += 1.2 * 0 + 0.0;
        g.add(cyl);
        continue;
      }
      [[0.5, white, 0.022], [0.34, orange, 0.028]].forEach(([wd, m, off]) => {
        const rb = new THREE.Mesh(new THREE.BoxGeometry(wd, 0.012, len), m);
        const mid = a.clone().lerp(c, 0.5); mid.y += off + 0.012;
        rb.position.copy(mid);
        rb.lookAt(new THREE.Vector3(c.x, c.y + off + 0.012, c.z));
        g.add(rb);
      });
    }
    this.polyLen = total;
    // animated chevrons
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.26); sh.lineTo(0.22, -0.06); sh.lineTo(0.22, -0.2); sh.lineTo(0, 0.0); sh.lineTo(-0.22, -0.2); sh.lineTo(-0.22, -0.06); sh.lineTo(0, 0.26);
    const cg = new THREE.ShapeGeometry(sh);
    cg.rotateX(Math.PI / 2);
    const n = Math.max(2, Math.min(260, Math.floor(total / 0.8)));
    this.chev = new THREE.InstancedMesh(cg, this._basic(0xffffff, { side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.95 }), n);
    this.chev.frustumCulled = false;
    this.chev.renderOrder = 5;
    g.add(this.chev);
    // start & end pins
    const mkPin = (p, txt, col) => {
      const s = this._label(txt, { bg: col, scale: 0.9 });
      s.position.set(p.x, p.y + 3.0, p.z);
      g.add(s);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 6), this._basic(parseInt(col.slice(1), 16)));
      post.position.set(p.x, p.y + 1.7, p.z);
      g.add(post);
    };
    mkPin(poly[0], R.from === 'ENT' ? 'A · Entrance' : 'A · Start', '#0f766e');
    const pe = poly[poly.length - 1];
    mkPin(pe, 'B · ' + (this.destRoom ? this.destRoom.id : ''), '#dc2626');
    // destination glow pad + ring
    this.destPad = new THREE.Mesh(new THREE.CircleGeometry(0.75, 32), this._basic(0xff3b30, { transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
    this.destPad.rotation.x = -Math.PI / 2;
    this.destPad.position.set(pe.x, pe.y + 0.03, pe.z);
    g.add(this.destPad);
    this.destRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 0.95, 40), this._basic(0xff3b30, { transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    this.destRing.rotation.x = -Math.PI / 2;
    this.destRing.position.set(pe.x, pe.y + 0.035, pe.z);
    g.add(this.destRing);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.6, 20, 1, true), this._basic(0xff3b30, { transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.set(pe.x, pe.y + 1.3, pe.z);
    g.add(beam);
  }

  _markDestination() {
    // recolour room signs: destination highlighted
    this.floorGroups.forEach(fg => fg.children.forEach(ch => {
      if (ch.isSprite && ch.userData.roomId) {
        const isDest = this.destRoom && ch.userData.roomId === this.destRoom.id;
        const nm = ch.userData.roomId;
        const repl = this._label(nm, isDest ? { bg: '#dc2626', scale: 1.6 } : { bg: '#13313d', scale: 1.15 });
        ch.material = repl.material; ch.scale.copy(repl.scale);
      }
    }));
  }

  /* --------------------------------------------------------- the walker */
  _makePerson(shirt) {
    const g = new THREE.Group();
    const skin = this._mat(0xe0b08a, { roughness: 0.7 }), cloth = this._mat(shirt, { roughness: 0.7 }), pants = this._mat(0x2b3a52, { roughness: 0.8 });
    const hip = 0.92;
    const legL = new THREE.Group(), legR = new THREE.Group();
    [[legL, -0.1], [legR, 0.1]].forEach(([l, x]) => {
      l.position.set(x, hip, 0);
      this._mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.9, 8), pants, 0, -0.45, 0, l);
      g.add(l);
    });
    this._mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.62, 12), cloth, 0, hip + 0.33, 0, g);
    const armL = new THREE.Group(), armR = new THREE.Group();
    [[armL, -0.25], [armR, 0.25]].forEach(([a, x]) => {
      a.position.set(x, hip + 0.58, 0);
      this._mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.58, 8), cloth, 0, -0.27, 0, a);
      g.add(a);
    });
    this._mesh(new THREE.SphereGeometry(0.13, 14, 12), skin, 0, hip + 0.8, 0, g);
    this._mesh(new THREE.SphereGeometry(0.135, 14, 12, 0, Math.PI * 2, 0, Math.PI / 2), this._mat(0x1c1c1c), 0, hip + 0.83, 0, g);
    const bag = this._mesh(new THREE.BoxGeometry(0.26, 0.34, 0.12), this._mat(0x1e6fe0), 0, hip + 0.4, -0.2, g);
    g.userData.anim = ph => {
      const s = Math.sin(ph) * 0.6;
      legL.rotation.x = s; legR.rotation.x = -s;
      armL.rotation.x = -s * 0.8; armR.rotation.x = s * 0.8;
    };
    g.userData.pose = (p) => { // 0 stand
      legL.rotation.x = legR.rotation.x = armL.rotation.x = armR.rotation.x = 0;
    };
    return g;
  }

  /* ---------------------------------------------------- floor focus etc */
  _applyXray() {
    const o = this.xray ? 0.12 : 1;
    if (this.mats) {
      this.mats.wall.transparent = this.xray; this.mats.wall.opacity = this.xray ? 0.22 : 1; this.mats.wall.depthWrite = !this.xray;
      this.mats.wallExt.transparent = this.xray; this.mats.wallExt.opacity = this.xray ? 0.2 : 1; this.mats.wallExt.depthWrite = !this.xray;
      this.mats.wall.needsUpdate = true; this.mats.wallExt.needsUpdate = true;
    }
  }

  _currentFloorOfWalker() {
    if (!this.walker) return 0;
    const f = Math.floor((this.walker.position.y + 0.05) / INDOOR_CFG.FH);
    return Math.max(0, Math.min(this.bld.floors - 1, f));
  }

  _applyFocus(force) {
    if (!this.bld) return;
    let top;
    if (this.showAll) top = this.bld.floors - 1;
    else if (this.camMode === 'follow' && this.state !== 'idle') top = this._currentFloorOfWalker();
    else top = Math.max(this.destFloor || 0, this.srcFloor || 0);
    if (!force && top === this.visibleTop) return;
    this.visibleTop = top;
    this.floorGroups.forEach((g, f) => { g.visible = f <= top; });
    this._updateFloorIndicator(top);
  }

  _buildFloorIndicator() {
    const b = this.bld;
    let h = '';
    for (let f = b.floors - 1; f >= 0; f--) h += `<div data-f="${f}"><b>${floorShort(f)}</b><small>${floorLabel(f)}</small></div>`;
    this.ui.floors.innerHTML = h;
    this._updateFloorIndicator(this._currentFloorOfWalker());
  }
  _updateFloorIndicator(top) {
    const cur = this._currentFloorOfWalker();
    this.ui.floors.querySelectorAll('div').forEach(d => {
      const f = Number(d.dataset.f);
      d.classList.toggle('cur', f === cur);
      d.classList.toggle('dest', this.destRoom && f === this.destRoom.floor);
    });
  }

  _setHud(t) { if (this._hudText !== t) { this._hudText = t; this.ui.hud.textContent = t; } }
  _highlightStep(i) {
    if (this._hlStep === i) return;
    this._hlStep = i;
    this.ui.steps.querySelectorAll('li').forEach(li => li.classList.toggle('on', Number(li.dataset.i) === i));
    const li = this.ui.steps.querySelector(`li[data-i="${i}"]`);
    if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* --------------------------------------------------------- animation */
  _updateLift(dt) {
    const L = this.lift, FH = INDOOR_CFG.FH;
    if (!L || !this.bld.hasLift) return;
    // doors
    const rate = dt * 1.1;
    for (let f = 0; f < L.doorOpen.length; f++) {
      const tgt = L.doorsOpenFloor === f ? 1 : 0;
      L.doorOpen[f] += Math.sign(tgt - L.doorOpen[f]) * Math.min(Math.abs(tgt - L.doorOpen[f]), rate);
      const o = this.liftGroupFloors[f];
      const sl = o.gap / 2 * L.doorOpen[f] * 0.98;
      o.dl.position.x = this.bld.lift.x - o.gap / 4 - sl;
      o.dr.position.x = this.bld.lift.x + o.gap / 4 + sl;
    }
    const ctgt = L.doorsOpenFloor >= 0 ? 1 : 0;
    L.cabDoor += Math.sign(ctgt - L.cabDoor) * Math.min(Math.abs(ctgt - L.cabDoor), rate);
    const cs = this.liftGroupFloors[0].gap / 2 * L.cabDoor * 0.98;
    this.cabDL.position.x = -this.liftGroupFloors[0].gap / 4 - cs;
    this.cabDR.position.x = this.liftGroupFloors[0].gap / 4 + cs;

    // motion (doors must be closed first)
    L.dir = 0;
    if (L.dest != null) {
      const anyOpen = L.cabDoor > 0.03 || L.doorOpen.some(v => v > 0.03);
      if (anyOpen) L.doorsOpenFloor = -1;
      else {
        const ty = L.dest * FH, dy = ty - L.y;
        const dist = Math.abs(dy);
        const vmax = 2.6, acc = 3.0;
        const vWant = Math.min(vmax, Math.sqrt(2 * acc * dist) + 0.25);
        L.speedV += (vWant - L.speedV) * Math.min(1, dt * 5);
        const step = Math.min(dist, L.speedV * dt);
        L.y += Math.sign(dy) * step;
        L.dir = Math.sign(dy);
        if (dist - step < 0.005) {
          L.y = ty; L.dest = null; L.speedV = 0; L.doorsOpenFloor = Math.round(L.y / FH);
        }
      }
    }
    this.cabin.position.y = L.y;
    const fl = Math.max(0, Math.min(this.bld.floors - 1, Math.round(L.y / FH)));
    const key = fl + ':' + L.dir;
    if (this._indKey !== key) { this._indKey = key; this._drawIndicator(fl, L.dir); }
    this.cabin.visible = (L.y / FH) <= this.visibleTop + 0.98;
  }

  _liftIdleAt() {
    const L = this.lift, FH = INDOOR_CFG.FH;
    return L && L.dest == null && Math.abs(L.y - Math.round(L.y / FH) * FH) < 0.01 ? Math.round(L.y / FH) : -1;
  }

  _moveAlong(a, dt) {
    // a.pts polyline, a.speed m/s along the 3D path
    if (!a._len) {
      a._seg = []; a._len = 0;
      for (let i = 0; i < a.pts.length - 1; i++) {
        const l = a.pts[i].distanceTo(a.pts[i + 1]);
        a._seg.push(l); a._len += l;
      }
      a._d = 0;
    }
    a._d = Math.min(a._len, a._d + a.speed * dt);
    let rem = a._d, k = 0;
    while (k < a._seg.length - 1 && rem > a._seg[k]) { rem -= a._seg[k]; k++; }
    const p0 = a.pts[k], p1 = a.pts[k + 1];
    const t = a._seg[k] > 1e-6 ? Math.min(1, rem / a._seg[k]) : 1;
    this.walker.position.lerpVectors(p0, p1, t);
    const dx = p1.x - p0.x, dz = p1.z - p0.z;
    if (Math.hypot(dx, dz) > 1e-4) {
      const h = new THREE.Vector3(dx, 0, dz).normalize();
      this.heading.lerp(h, Math.min(1, dt * 7)).normalize();
      this.walker.rotation.y = Math.atan2(this.heading.x, this.heading.z);
    }
    this.walker.userData.anim(a._d * 5.2);
    return a._d >= a._len - 1e-6;
  }

  _updateSequence(dt) {
    if (this.state === 'arrived') {
      this.walker.userData.anim(0);
      return;
    }
    if (this.holdT > 0) { this.holdT -= dt; this.walker.userData.anim(0); return; }
    const a = this.seq[this.seqI];
    if (!a) { this._arrive(); return; }
    this._highlightStep(a.step);
    if (a.msg) this._setHud(a.msg);
    const L = this.lift, FH = INDOOR_CFG.FH;
    let done = false;
    if (a.type === 'walk') {
      done = this._moveAlong(a, dt);
      const nxt = this.seq[this.seqI + 1];
      this._setHud(nxt && nxt.type === 'stairs' ? 'Walking to the staircase…' : nxt && nxt.type === 'call' ? 'Walking to the lift lobby…' : `Walking to ${this.destRoom ? this.destRoom.label : 'the room'}…`);
    } else if (a.type === 'stairs') {
      done = this._moveAlong(a, dt);
      const fl = (this.walker.position.y / FH);
      this._setHud(`${a.up ? '▲ Climbing' : '▼ Going down'} the stairs · ${floorLabel(Math.max(0, Math.min(this.bld.floors - 1, a.up ? Math.floor(fl + 0.02) : Math.ceil(fl - 0.02))))} → ${floorLabel(a.to)}`);
    } else if (a.type === 'call') {
      this.walker.userData.anim(0);
      const o = this.liftGroupFloors[a.floor];
      if (!a._started) {
        a._started = true;
        o.btn.material.emissiveIntensity = 2.2;
        if (this._liftIdleAt() === a.floor) { L.doorsOpenFloor = a.floor; }
        else L.dest = a.floor;
      }
      this._setHud(L.dest != null ? `🛗 Lift is coming to ${floorLabel(a.floor)}…` : '🛗 Lift arrived — doors opening');
      if (L.dest == null && L.doorOpen[a.floor] > 0.85) { o.btn.material.emissiveIntensity = 0; done = true; }
    } else if (a.type === 'enter') {
      done = this._moveAlong(a, dt);
      this.walker.position.y = L.y;
    } else if (a.type === 'ride') {
      this.walker.userData.anim(0);
      this.walker.position.set(this.bld.lift.x, L.y, this.bld.lift.zc + 0.15);
      this.walker.rotation.y = 0;
      if (!a._started) {
        a._started = true;
        L.doorsOpenFloor = -1;
        L.dest = a.to;
        this.heading.set(0, 0, 1);
      }
      const fl = Math.max(0, Math.min(this.bld.floors - 1, Math.round(L.y / FH)));
      this._setHud(L.dest != null ? `🛗 Lift going ${a.to > a.from ? '▲ up' : '▼ down'} · Floor ${floorLabel(fl)}` : `🛗 Arrived at ${floorLabel(a.to)} — doors opening`);
      if (L.dest == null && L.doorOpen[a.to] > 0.85) done = true;
    } else if (a.type === 'exit') {
      done = this._moveAlong(a, dt);
      this.walker.position.y = a.pts[0].y;
    }
    if (done) { this.seqI++; if (a.type === 'enter') this.heading.set(0, 0, 1); }
  }

  _arrive() {
    this.state = 'arrived';
    this._highlightStep(this.steps.length - 1);
    this._setHud(`✅ Arrived: ${this.destRoom ? this.destRoom.label : ''} · ${floorLabel(this.destFloor)}`);
    this.arrivedAt = this.clock.getElapsedTime();
    if (this.lift) this.lift.doorsOpenFloor = this._liftIdleAt() >= 0 ? this._liftIdleAt() : -1;
  }

  _flowChevrons(t) {
    if (!this.chev || !this.polyLen) return;
    const n = this.chev.count, sp = this.polySeg;
    const mx = this._mx || (this._mx = new THREE.Matrix4());
    const q = this._q || (this._q = new THREE.Quaternion());
    const p = this._p || (this._p = new THREE.Vector3());
    const one = this._one || (this._one = new THREE.Vector3(1, 1, 1));
    const fwd = this._fwd || (this._fwd = new THREE.Vector3(0, 0, 1));
    const dir = this._dir || (this._dir = new THREE.Vector3());
    const gap = this.polyLen / n;
    const ph = (t * 0.9) % gap;
    // progress cutoff: hide chevrons behind the walker (already walked)
    let walked = 0;
    if (this.state === 'run' && this.seq.length) walked = this._walkedLen || 0;
    for (let i = 0; i < n; i++) {
      const d = (i * gap + ph) % this.polyLen;
      let k = 0;
      while (k < sp.length - 1 && d > sp[k].start + sp[k].len) k++;
      const s = sp[k];
      const tt = Math.max(0, Math.min(1, (d - s.start) / (s.len || 1)));
      p.lerpVectors(s.a, s.b, tt);
      dir.subVectors(s.b, s.a).normalize();
      q.setFromUnitVectors(fwd, dir);
      const vertical = Math.abs(dir.y) > 0.99;
      p.y += vertical ? 0 : 0.07;
      const sc = (d < walked - 0.5) ? 0.0001 : 1;
      one.set(sc, sc, sc);
      mx.compose(p, q, one);
      this.chev.setMatrixAt(i, mx);
    }
    this.chev.instanceMatrix.needsUpdate = true;
  }

  _projectWalked() {
    // nearest polyline distance to the walker (for hiding walked chevrons)
    if (!this.walker || !this.polySeg) return 0;
    const w = this.walker.position;
    let best = Infinity, bd = 0;
    this.polySeg.forEach(s => {
      const ab = s.b.clone().sub(s.a), t = Math.max(0, Math.min(1, w.clone().sub(s.a).dot(ab) / (ab.lengthSq() || 1)));
      const c = s.a.clone().addScaledVector(ab, t);
      const dd = c.distanceTo(w) + (s.start > (this._walkedLen || 0) + 12 ? 100 : 0);
      if (dd < best) { best = dd; bd = s.start + t * s.len; }
    });
    return Math.max(this._walkedLen || 0, bd);
  }

  _updateCamera(dt, t) {
    const b = this.bld, cam = this.cam, FH = INDOOR_CFG.FH;
    const topY = (this.visibleTop + 1) * FH;
    if (this.camMode === 'follow' && this.walker) {
      const w = this.walker.position;
      const a = this.seq[this.seqI];
      const inLift = a && (a.type === 'call' || a.type === 'ride' || a.type === 'enter' || a.type === 'exit') && b.hasLift;
      let tgt, pos;
      if (inLift) {
        const cy = a.type === 'ride' ? this.lift.y : w.y;
        tgt = new THREE.Vector3(b.lift.x - 0.8, cy + 1.2, b.lift.zc + 1.2);
        pos = new THREE.Vector3(b.lift.x - 4.2, cy + 7.0, b.D / 2 + 3.0);
      } else {
        const h = this.heading.clone(); h.y = 0; if (h.lengthSq() < 1e-4) h.set(0, 0, -1); h.normalize();
        tgt = new THREE.Vector3(w.x, w.y + 1.0, w.z);
        pos = new THREE.Vector3(w.x - h.x * 4.6, w.y + 5.6, w.z - h.z * 4.6 + 1.2);
        // keep camera on the building's front half so walls rarely block
        pos.z = Math.max(pos.z, w.z + 1.5);
      }
      if (!this.camPos) { this.camPos = pos.clone(); this.camTgt = tgt.clone(); }
      const k = 1 - Math.exp(-dt * (inLift ? 2.6 : 3.2));
      this.camPos.lerp(pos, k); this.camTgt.lerp(tgt, k);
      cam.position.copy(this.camPos);
      cam.lookAt(this.camTgt);
    } else {
      const midY = Math.max(0, (Math.max(this.destFloor || 0, this.srcFloor || 0) + 0.5) * FH * 0.5);
      if (this._camModeApplied !== this.camMode + this.bld.id) {
        this._camModeApplied = this.camMode + this.bld.id;
        const R = Math.max(b.Lx, b.D);
        if (this.camMode === 'plan') { cam.position.set(0, R * 1.05, 0.01); this.controls.target.set(0, 0, 0); }
        else { cam.position.set(R * 0.1, midY + R * 0.5, b.D / 2 + R * 0.72); this.controls.target.set(0, midY * 0.9, 0); }
        this.camPos = null;
      }
      this.controls.update();
    }
  }

  _loop() {
    const tick = () => {
      if (!this.isOpen) { this.raf = 0; return; }
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.06, this.clock.getDelta());
      const t = this.clock.elapsedTime;
      if (this.bld && this.walker && this.route) {
        this._updateSequence(dt);
        this._updateLift(dt);
        this._walkedLen = this._projectWalked();
        this._flowChevrons(t);
        // pulse destination
        if (this.destRing) {
          const s = 1 + 0.35 * Math.sin(t * 4);
          this.destRing.scale.set(s, s, 1);
          this.destPad.material.opacity = 0.35 + 0.25 * Math.sin(t * 4);
        }
        this._applyFocus(false);
        this._updateCamera(dt, t);
      }
      this.renderer.render(this.scene, this.cam);
    };
    tick();
  }
}
