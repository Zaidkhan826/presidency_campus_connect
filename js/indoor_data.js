/* ===== Indoor Navigation Model: floors, rooms, stairs, lifts + indoor graph (Dijkstra) =====
   Pure logic (no THREE dependency). Reuses the MinHeap from graph.js.
   Every block in BUILDINGS gets a generated floor plan:
     - a central corridor with classrooms/labs/cabins on both sides
     - a U-shaped staircase core at the WEST end (every block with 2+ floors)
     - a lift core at the EAST end (blocks with LIFT_MIN_FLOORS+ floors)
     - the main entrance lobby on the ground floor (south side, middle)
   Coordinates are in metres: x = along the corridor (west -> east), z = across (north -> south). */

const INDOOR_CFG = {
  FH: 3.2,                 // floor-to-floor height (m)
  corrW: 2.4,              // corridor width (m)
  roomW: 4.4,              // room width along corridor (m)
  roomD: 5.4,              // room depth (m)
  coreW: 4.4,              // stair core width (west end)
  coreE: 3.2,              // lift core width (east end)
  LIFT_MIN_FLOORS: 4,      // blocks with fewer floors only get stairs
  walkSpeed: 1.3,          // m/s
  stairUpSec: 15,          // seconds to climb one floor by stairs
  stairDownSec: 12,        // seconds to descend one floor by stairs
  stairDist: 9.5,          // metres walked per floor on stairs (both flights + landing)
  liftWaitSec: 9,          // average wait + boarding time for the lift
  liftPerFloorSec: 3.2,    // lift travel time per floor
  liftExitSec: 1.5,
  stairLaneA: 3.3,         // x offset (from west wall) where flight 1 starts
  stairLaneB: 1.1          // x offset where flight 2 arrives
};

const FLOOR_NAMES = ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor', '5th Floor', '6th Floor', '7th Floor'];
const floorLabel = f => FLOOR_NAMES[f] || (f + 'th Floor');
const floorShort = f => (f === 0 ? 'G' : String(f));

// Friendly names for the ground-floor rooms of special blocks
const GROUND_SPECIAL = {
  ADM: ['Admission Enquiry Desk', 'Counselling Room', 'Document Verification', 'Cashier / Fee Desk', 'Director of Admissions', 'Waiting Lounge'],
  REG: ["Registrar's Cabin", 'Examination Section', 'Records Room', 'Certificates Counter', 'Deputy Registrar', 'Student Help Desk'],
  HR: ['HR Reception', 'HR Manager Cabin', 'Payroll Section', 'Recruitment Cell', 'Admin Office', 'Conference Room'],
  FEE: ['Fee Counter 1', 'Fee Counter 2', 'Accounts Office', 'Scholarship Desk', 'Finance Head', 'Receipts Room'],
  COE: ['Controller of Exams', 'Exam Cell', 'Result Processing', 'Question Paper Vault', 'Revaluation Desk', 'Exam Records'],
  DSA: ['Dean Student Affairs', 'Student Clubs Office', 'Counselling Cell', 'Events Desk', 'Mentoring Room', 'Notice Room'],
  MBA: ['School of Management Office', 'Dean Cabin', 'Placement Cell', 'Case Study Room', 'Seminar Hall', 'Faculty Lounge'],
  AUD: ['Green Room', 'Stage Entrance', 'Box Office', 'AV Control Room', 'VIP Lounge', 'Backstage Store'],
  HM: ['Mess Hall', 'Kitchen', 'Store Room', 'Warden Office', 'Billing Counter', 'Serving Area']
};

const GENERIC_GROUND = ['Department Office', 'Faculty Room', 'Seminar Room', 'Reading Room', 'Student Help Desk', 'Meeting Room', 'Lab Store', 'Notice Room'];

const pad2 = n => String(n).padStart(2, '0');

class IndoorBuilding {
  constructor(id, fpW, fpH, floors) {
    const C = INDOOR_CFG;
    this.id = id;
    this.floors = floors;
    this.hasLift = floors >= C.LIFT_MIN_FLOORS;
    const nm = (typeof NODES !== 'undefined' && NODES[id] && NODES[id][0]) ? NODES[id][0] : id;
    this.name = id.length <= 2 ? id + ' Block' : nm.split(' / ')[0];

    this.n = Math.max(3, Math.min(7, Math.round(Math.max(fpW, fpH) / 11)));
    this.Lx = C.coreW + this.n * C.roomW + C.coreE;
    this.D = C.corrW + 2 * C.roomD;
    this.x0 = -this.Lx / 2;
    this.roomsStart = this.x0 + C.coreW;
    this.roomsEnd = this.roomsStart + this.n * C.roomW;
    this.xe = this.Lx / 2;
    this.entranceSlot = Math.floor(this.n / 2);

    // stair + lift geometry anchors
    this.stair = {
      laneAx: this.x0 + C.stairLaneA,
      laneBx: this.x0 + C.stairLaneB,
      x: this.x0 + C.stairLaneA,
      z: -0.8
    };
    this.lift = this.hasLift ? {
      x: this.roomsEnd + C.coreE / 2,
      zc: -2.55,          // cabin centre z
      w: 2.2, d: 2.5      // shaft footprint
    } : null;

    this.rooms = [];
    this.roomById = {};
    this.nodes = {};
    this.adj = {};
    this._buildRooms();
    this._buildGraph();
  }

  /* ---------- rooms ---------- */
  _roomInfo(f, k, side, i) {
    // k = 1..2n number on this floor
    if (f === 0) {
      const names = GROUND_SPECIAL[this.id] || GENERIC_GROUND;
      const nm = names[(k - 1) % names.length];
      const type = /Hall|Auditorium|Mess|Serving/i.test(nm) ? 'hall' : (/Lab|Store|Vault|Kitchen/i.test(nm) ? 'lab' : 'office');
      return { name: nm, type };
    }
    if (k % 7 === 0) return { name: 'Faculty Cabin', type: 'office' };
    if (k % 5 === 0) return { name: 'Computer Lab', type: 'lab' };
    return { name: 'Classroom', type: 'classroom' };
  }

  _addRoom(r) {
    this.rooms.push(r);
    this.roomById[r.id] = r;
  }

  _buildRooms() {
    const C = INDOOR_CFG;
    for (let f = 0; f < this.floors; f++) {
      for (let i = 0; i < this.n; i++) {
        ['N', 'S'].forEach(side => {
          const k = i * 2 + (side === 'N' ? 1 : 2);
          const xc = this.roomsStart + (i + 0.5) * C.roomW;
          const sgn = side === 'N' ? -1 : 1;
          const isEntrance = f === 0 && side === 'S' && i === this.entranceSlot;
          const info = isEntrance ? { name: 'Main Entrance Lobby', type: 'entrance' } : this._roomInfo(f, k, side, i);
          this._addRoom({
            id: isEntrance ? `${this.id}-ENT` : `${this.id}-${f}${pad2(k)}`,
            floor: f, slot: i, side, k,
            name: info.name, type: info.type, isEntrance,
            x: xc,
            rect: { x0: this.roomsStart + i * C.roomW, x1: this.roomsStart + (i + 1) * C.roomW,
                    z0: sgn > 0 ? C.corrW / 2 : -(C.corrW / 2 + C.roomD),
                    z1: sgn > 0 ? C.corrW / 2 + C.roomD : -C.corrW / 2 },
            doorZ: sgn * C.corrW / 2,
            nodeZ: sgn * (C.corrW / 2 + 1.5)
          });
        });
      }
      // washrooms in the south corners of both cores
      const wcW = { x0: this.x0, x1: this.roomsStart }, wcE = { x0: this.roomsEnd, x1: this.xe };
      [[wcW, 'Washroom (Gents)', 'WM'], [wcE, 'Washroom (Ladies)', 'WL']].forEach(([b, nm, code]) => {
        this._addRoom({
          id: `${this.id}-${f}${code}`, floor: f, slot: -1, side: 'S', k: 0,
          name: nm, type: 'service', isEntrance: false,
          x: (b.x0 + b.x1) / 2,
          rect: { x0: b.x0, x1: b.x1, z0: C.corrW / 2, z1: C.corrW / 2 + C.roomD },
          doorZ: C.corrW / 2, nodeZ: C.corrW / 2 + 1.5
        });
      });
    }
    this.rooms.forEach(r => { r.label = r.isEntrance ? r.name : `${r.name} ${r.id}`; });
  }

  /* ---------- graph ---------- */
  _addNode(id, x, z, f, kind) { this.nodes[id] = { id, x, z, f, kind }; this.adj[id] = []; }
  _edge(a, b, kind, dist, cost, bidir = true, costBack = cost) {
    this.adj[a].push({ to: b, kind, dist, cost });
    if (bidir) this.adj[b].push({ to: a, kind, dist, cost: costBack });
  }
  _hDist(a, b) { return Math.hypot(this.nodes[a].x - this.nodes[b].x, this.nodes[a].z - this.nodes[b].z); }
  _walk(a, b) { const d = this._hDist(a, b); this._edge(a, b, 'walk', d, d / INDOOR_CFG.walkSpeed); }

  _buildGraph() {
    const C = INDOOR_CFG;
    const xm = this.roomsStart + (this.entranceSlot + 0.5) * C.roomW;
    this._addNode('ENT', xm, this.D / 2 + 1.0, 0, 'entrance');
    this._addNode('ED', xm, this.D / 2 - 0.5, 0, 'door');

    for (let f = 0; f < this.floors; f++) {
      this._addNode(`SW${f}`, this.stair.x, this.stair.z, f, 'stair');
      for (let i = 0; i < this.n; i++) {
        this._addNode(`C${f}_${i}`, this.roomsStart + (i + 0.5) * C.roomW, 0, f, 'corr');
      }
      if (this.hasLift) {
        this._addNode(`LB${f}`, this.lift.x, -0.45, f, 'lobby');
        this._addNode(`LC${f}`, this.lift.x, this.lift.zc, f, 'cabin');
      }
    }
    this.rooms.forEach(r => {
      this._addNode(`R:${r.id}`, r.x, r.nodeZ, r.floor, 'room');
    });

    // corridor chain per floor
    for (let f = 0; f < this.floors; f++) {
      this._walk(`SW${f}`, `C${f}_0`);
      for (let i = 0; i < this.n - 1; i++) this._walk(`C${f}_${i}`, `C${f}_${i + 1}`);
      if (this.hasLift) this._walk(`C${f}_${this.n - 1}`, `LB${f}`);
    }
    // rooms hang off the corridor
    this.rooms.forEach(r => {
      const f = r.floor;
      let cn;
      if (r.slot >= 0) cn = `C${f}_${r.slot}`;
      else if (r.x < this.roomsStart) cn = `SW${f}`;
      else cn = this.hasLift ? `LB${f}` : `C${f}_${this.n - 1}`;
      // washrooms in cores: route through the corridor end nodes
      this._walk(cn, `R:${r.id}`);
    });
    // entrance
    this._walk('ENT', 'ED');
    this._walk('ED', `C0_${this.entranceSlot}`);

    // vertical links
    for (let f = 0; f < this.floors - 1; f++) {
      this._edge(`SW${f}`, `SW${f + 1}`, 'stairs', C.stairDist, C.stairUpSec, true, C.stairDownSec);
      if (this.hasLift) {
        this._edge(`LC${f}`, `LC${f + 1}`, 'lift', C.FH, C.liftPerFloorSec);
      }
    }
    if (this.hasLift) {
      for (let f = 0; f < this.floors; f++) {
        this._edge(`LB${f}`, `LC${f}`, 'lift', 1.8, C.liftWaitSec, false);
        this._edge(`LC${f}`, `LB${f}`, 'lift', 1.8, C.liftExitSec, false);
      }
    }
  }

  nodeOf(roomOrEnt) { return roomOrEnt === 'ENT' ? 'ENT' : `R:${roomOrEnt}`; }

  /* Dijkstra over the indoor graph. mode: 'auto' | 'stairs' | 'lift' */
  route(fromId, toId, mode = 'auto') {
    if (mode === 'lift' && !this.hasLift) return null;
    const src = this.nodeOf(fromId), dst = this.nodeOf(toId);
    if (!this.nodes[src] || !this.nodes[dst]) return null;
    const ban = mode === 'stairs' ? 'lift' : (mode === 'lift' ? 'stairs' : null);

    const dist = {}, prev = {};
    Object.keys(this.nodes).forEach(k => { dist[k] = Infinity; });
    dist[src] = 0;
    const pq = new MinHeap();
    pq.push(src, 0);
    const done = new Set();
    let visited = 0;
    while (pq.size) {
      const [, u] = pq.pop();
      if (done.has(u)) continue;
      done.add(u); visited++;
      if (u === dst) break;
      for (const e of this.adj[u]) {
        if (e.kind === ban) continue;
        const nd = dist[u] + e.cost;
        if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = { from: u, e }; pq.push(e.to, nd); }
      }
    }
    if (dist[dst] === Infinity) return null;

    const nodes = [dst], edges = [];
    let cur = dst;
    while (cur !== src) {
      const p = prev[cur];
      edges.push({ from: p.from, to: cur, kind: p.e.kind, dist: p.e.dist, cost: p.e.cost });
      nodes.push(p.from);
      cur = p.from;
    }
    nodes.reverse(); edges.reverse();
    const usesLift = edges.some(e => e.kind === 'lift');
    const usesStairs = edges.some(e => e.kind === 'stairs');
    return {
      mode: usesLift ? 'lift' : (usesStairs ? 'stairs' : 'none'),
      requested: mode, from: fromId, to: toId,
      nodes, edges,
      timeSec: dist[dst],
      distM: edges.reduce((s, e) => s + e.dist, 0),
      floorsMoved: Math.abs(this.nodes[dst].f - this.nodes[src].f),
      visited
    };
  }

  compare(fromId, toId) {
    return {
      auto: this.route(fromId, toId, 'auto'),
      stairs: this.route(fromId, toId, 'stairs'),
      lift: this.route(fromId, toId, 'lift')
    };
  }

  /* Human-readable turn-by-turn steps for an indoor route */
  directions(route) {
    const steps = [];
    const N = this.nodes;
    const dst = this.roomById[route.to] || null;
    const dstLabel = dst ? dst.label : route.to;
    const first = N[route.nodes[0]];
    let i = 0;
    const E = route.edges;

    const heading = (a, b) => ({ x: Math.sign(N[b].x - N[a].x), z: Math.sign(N[b].z - N[a].z) });
    const turnWord = (face, h) => {
      const cross = face.x * h.z - face.z * h.x;
      if (Math.abs(cross) < 0.5) return face.x * h.x + face.z * h.z >= 0 ? 'straight' : 'back';
      return cross > 0 ? 'right' : 'left';
    };

    if (route.from === 'ENT') {
      steps.push({ icon: '🚪', kind: 'walk', text: 'Enter through the <b>Main Entrance</b> (Ground Floor)', edgeStart: 0 });
    } else if (this.roomById[route.from]) {
      const fr = this.roomById[route.from];
      steps.push({ icon: 'A', kind: 'walk', text: `Start at <b>${fr.label}</b> (${floorLabel(fr.floor)}) and step out into the corridor`, edgeStart: 0 });
    }

    let face = { x: 0, z: -1 };   // entering from the south -> facing north
    if (route.from !== 'ENT') face = { x: 0, z: first.z > 0 ? -1 : 1 };

    while (i < E.length) {
      const e = E[i];
      if (e.kind === 'walk') {
        let j = i, d = 0, startIdx = i;
        while (j < E.length && E[j].kind === 'walk') { d += E[j].dist; j++; }
        const endNode = E[j - 1].to;
        const nextKind = j < E.length ? E[j].kind : null;
        const lastH = heading(E[j - 1].from, endNode);
        // direction the walker is going along the corridor
        let lastCorrH = null;
        for (let k = j - 1; k >= i; k--) {
          const h = heading(E[k].from, E[k].to);
          if (h.x !== 0) { lastCorrH = h; break; }
        }
        // first corridor heading of this group
        let firstCorrH = null;
        for (let k = i; k < j; k++) {
          const h = heading(E[k].from, E[k].to);
          if (h.x !== 0) { firstCorrH = h; break; }
        }
        let text;
        const dm = Math.max(1, Math.round(d));
        if (firstCorrH && !(i === 0 && route.from === 'ENT' && E.length && E[0].to === 'ED' && j <= 2 && !firstCorrH)) {
          const t = turnWord(face, firstCorrH);
          const dirName = firstCorrH.x > 0 ? 'east (towards the lift end)' : 'west (towards the staircase end)';
          const turnTxt = t === 'straight' ? 'Continue' : (t === 'back' ? 'Turn around and walk' : `Turn ${t} and walk`);
          const showDir = this.hasLift ? ` ${dirName}` : (firstCorrH.x > 0 ? ' east' : ' west (towards the staircase)');
          if (nextKind === 'stairs') text = `${turnTxt}${firstCorrH.x < 0 ? ' west' : ' east'} along the corridor for ~${dm} m to the <b>staircase</b> at the west end`;
          else if (nextKind === 'lift') text = `${turnTxt} east along the corridor for ~${dm} m to the <b>lift lobby</b> at the east end`;
          else {
            const side = dst ? dst.side : 'N';
            const rel = (side === 'S') === (lastCorrH ? lastCorrH.x > 0 : firstCorrH.x > 0) ? 'right' : 'left';
            text = `${turnTxt}${showDir} along the corridor for ~${dm} m. <b>${dstLabel}</b> is on your <b>${rel}</b>`;
          }
          face = lastCorrH || firstCorrH;
        } else if (nextKind === 'stairs') {
          text = `Walk ~${dm} m to the <b>staircase</b>`;
        } else if (nextKind === 'lift') {
          text = `Walk ~${dm} m to the <b>lift lobby</b>`;
        } else {
          text = `Walk ~${dm} m to <b>${dstLabel}</b>`;
        }
        if (!(i === 0 && route.from === 'ENT' && steps.length && j === i + 2 && false)) {
          steps.push({ icon: nextKind === 'stairs' ? '🪜' : (nextKind === 'lift' ? '🛗' : '➡️'), kind: 'walk', text, edgeStart: startIdx, edgeEnd: j - 1 });
        }
        i = j;
      } else if (e.kind === 'stairs') {
        let j = i; const fa = N[E[i].from].f;
        while (j < E.length && E[j].kind === 'stairs') j++;
        const fb = N[E[j - 1].to].f;
        const up = fb > fa, n = Math.abs(fb - fa);
        steps.push({
          icon: up ? '🪜' : '🪜', kind: 'stairs',
          text: `Take the <b>stairs ${up ? 'up' : 'down'}</b> ${n} floor${n > 1 ? 's' : ''} (${floorLabel(fa)} → ${floorLabel(fb)})`,
          edgeStart: i, edgeEnd: j - 1, floorFrom: fa, floorTo: fb
        });
        face = { x: 0, z: 1 };       // arrive at the stair landing facing south into the corridor
        if (j < E.length) {
          const h = heading(E[j - 1].to, E[j].to);
          // stair arrival is facing south; corridor leads east
          face = { x: 0, z: 1 };
        }
        i = j;
      } else {
        // lift: board (LB->LC), ride (LC->LC...), exit (LC->LB)
        let j = i;
        while (j < E.length && E[j].kind === 'lift') j++;
        const fa = N[E[i].from].f, fb = N[E[j - 1].to].f;
        const up = fb > fa, n = Math.abs(fb - fa);
        steps.push({
          icon: '🛗', kind: 'lift',
          text: `Press <b>${up ? '▲ Up' : '▼ Down'}</b> and wait for the <b>lift</b>. Ride ${up ? 'up' : 'down'} ${n} floor${n > 1 ? 's' : ''} to the <b>${floorLabel(fb)}</b>`,
          edgeStart: i, edgeEnd: j - 1, floorFrom: fa, floorTo: fb
        });
        face = { x: 0, z: 1 };        // cabin doors face south
        i = j;
      }
    }
    steps.push({ icon: '📍', kind: 'end', text: `You have arrived at <b>${dstLabel}</b> (${floorLabel(dst ? dst.floor : first.f)})`, edgeStart: E.length });
    return steps;
  }

  roomsByFloor() {
    const out = [];
    for (let f = 0; f < this.floors; f++) out.push(this.rooms.filter(r => r.floor === f && !r.isEntrance));
    return out;
  }
}

const IndoorRegistry = {
  _cache: {},
  has(id) { return typeof BUILDINGS !== 'undefined' && BUILDINGS.some(b => b[0] === id); },
  get(id) {
    if (!this._cache[id]) {
      const b = BUILDINGS.find(x => x[0] === id);
      if (!b) return null;
      this._cache[id] = new IndoorBuilding(b[0], b[3], b[4], b[5]);
    }
    return this._cache[id];
  },
  ids() { return BUILDINGS.map(b => b[0]); }
};
