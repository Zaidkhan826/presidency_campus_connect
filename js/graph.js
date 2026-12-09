/* ===== Core DSA Engine: MinHeap, Weighted Adjacency List, Dijkstra, A*, K-Shortest Routes ===== */
class MinHeap {
  constructor() {
    this.heap = [];
  }
  get size() { return this.heap.length; }

  push(key, priority) {
    this.heap.push([priority, key]);
    let i = this.heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heap[parent][0] <= this.heap[i][0]) break;
      [this.heap[parent], this.heap[i]] = [this.heap[i], this.heap[parent]];
      i = parent;
    }
  }

  pop() {
    if (!this.heap.length) return null;
    const top = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length) {
      this.heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let smallest = i;
        if (l < this.heap.length && this.heap[l][0] < this.heap[smallest][0]) smallest = l;
        if (r < this.heap.length && this.heap[r][0] < this.heap[smallest][0]) smallest = r;
        if (smallest === i) break;
        [this.heap[smallest], this.heap[i]] = [this.heap[i], this.heap[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

class CampusGraph {
  constructor(nodes, rawEdges, roadGroups, avenuePairs, mlPredictor) {
    this.nodes = nodes;
    this.ml = mlPredictor;
    this.adj = {};
    this.nodeNum = {};
    Object.keys(nodes).forEach((k, idx) => {
      this.adj[k] = [];
      this.nodeNum[k] = idx + 1;
    });

    const isAve = (a, b) => avenuePairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

    this.edges = rawEdges.map(([a, b, kind], i) => {
      const A = nodes[a], B = nodes[b];
      const d = Math.round(Math.hypot(A[1] - B[1], A[2] - B[2]) * CAMPUS_CONFIG.metersPerPixel);
      this.adj[a].push({ to: b, edgeIdx: i });
      this.adj[b].push({ to: a, edgeIdx: i });
      return {
        i, a, b, d,
        kind: kind || 'r',
        isAve: isAve(a, b),
        road: null,
        closed: false
      };
    });

    // Attach human-readable road names
    Object.entries(roadGroups).forEach(([roadName, pairs]) => {
      pairs.forEach(pair => {
        const [a, b] = pair.split('-');
        const e = this.edges.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
        if (e) e.road = roadName;
      });
    });
    this.edges.forEach(e => {
      if (!e.road) e.road = e.kind === 'f' ? 'Campus Footpath' : 'Campus Road';
    });
  }

  nameOf(id) {
    return (this.nodes[id] && this.nodes[id][0]) ? this.nodes[id][0] : id;
  }

  edgeWeight(edge, ctx) {
    if (ctx.weightMode === 'time') {
      return this.ml.predictEdgeSeconds(edge, ctx);
    }
    return edge.d;
  }

  // Dijkstra (heuristic = 0) or A* (straight-line admissible heuristic)
  shortestPath(src, dst, ctx, bannedSet = null) {
    const dist = {};
    const prev = {};
    const visited = new Set();
    const visitedOrder = [];
    let relaxations = 0;

    Object.keys(this.nodes).forEach(k => { dist[k] = Infinity; });
    dist[src] = 0;

    const maxSpeed = 1.45; // optimistic upper bound so A* stays admissible in time mode
    const heuristic = k => {
      if (ctx.algo !== 'astar') return 0;
      const straightM = Math.hypot(
        this.nodes[k][1] - this.nodes[dst][1],
        this.nodes[k][2] - this.nodes[dst][2]
      ) * CAMPUS_CONFIG.metersPerPixel;
      return ctx.weightMode === 'time' ? straightM / maxSpeed : straightM;
    };

    const pq = new MinHeap();
    pq.push(src, heuristic(src));

    while (pq.size > 0) {
      const [, u] = pq.pop();
      if (visited.has(u)) continue;
      visited.add(u);
      visitedOrder.push(u);
      if (u === dst) break;

      for (const { to, edgeIdx } of this.adj[u]) {
        const E = this.edges[edgeIdx];
        if (E.closed || (bannedSet && bannedSet.has(edgeIdx))) continue;
        const nd = dist[u] + this.edgeWeight(E, ctx);
        if (nd < dist[to]) {
          dist[to] = nd;
          prev[to] = [u, edgeIdx];
          relaxations++;
          pq.push(to, nd + heuristic(to));
        }
      }
    }

    if (dist[dst] === Infinity) return null;

    const path = [dst];
    const edgeIndices = [];
    let cur = dst;
    while (cur !== src) {
      const [p, ei] = prev[cur];
      edgeIndices.push(ei);
      path.push(p);
      cur = p;
    }
    path.reverse();
    edgeIndices.reverse();

    // Always compute both physical distance (m) and AI-predicted walking time (sec)
    let distanceM = 0;
    let timeSec = 0;
    edgeIndices.forEach(ei => {
      const E = this.edges[ei];
      distanceM += E.d;
      timeSec += this.ml.predictEdgeSeconds(E, ctx);
    });

    return {
      path,
      edgeIndices,
      cost: dist[dst],
      distanceM: Math.round(distanceM),
      timeSec,
      footsteps: Math.round(distanceM / 0.75),
      visitedOrder,
      relaxations
    };
  }

  // Generates up to 3 genuinely distinct routes (Route 1, Route 2, Route 3)
  findRoutes(src, dst, ctx) {
    const best = this.shortestPath(src, dst, ctx);
    if (!best) return [];

    const candidates = [];
    const tryBan = idxList => {
      const r = this.shortestPath(src, dst, ctx, new Set(idxList));
      if (r) candidates.push(r);
    };

    // Ban individual edges
    best.edgeIndices.forEach(ei => tryBan([ei]));

    // Ban contiguous road segments to discover genuinely distinct macro-routes
    for (let i = 0; i < best.edgeIndices.length;) {
      let j = i;
      while (j + 1 < best.edgeIndices.length &&
             this.edges[best.edgeIndices[j + 1]].road === this.edges[best.edgeIndices[i]].road) {
        j++;
      }
      if (j > i) tryBan(best.edgeIndices.slice(i, j + 1));
      i = j + 1;
    }

    const overlapRatio = (a, b) => {
      const setA = new Set(a.edgeIndices);
      const shared = b.edgeIndices.filter(x => setA.has(x)).length;
      return shared / Math.max(a.edgeIndices.length, b.edgeIndices.length);
    };

    candidates.sort((a, b) => a.cost - b.cost);
    const results = [best];
    [0.70, 0.999].forEach(threshold => {
      candidates.forEach(c => {
        if (results.length < 3 &&
            results.every(o => o.path.join() !== c.path.join() && overlapRatio(o, c) < threshold)) {
          results.push(c);
        }
      });
    });

    return results;
  }

  getTurnType(a, b, c) {
    const v1 = [this.nodes[b][1] - this.nodes[a][1], this.nodes[b][2] - this.nodes[a][2]];
    const v2 = [this.nodes[c][1] - this.nodes[b][1], this.nodes[c][2] - this.nodes[b][2]];
    const ang = Math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]) * 180 / Math.PI;
    const m = Math.abs(ang);
    if (m < 20) return 'straight';
    if (m > 150) return 'uturn';
    if (m < 55) return ang > 0 ? 'slightR' : 'slightL';
    return ang > 0 ? 'right' : 'left';
  }

  getDirections(route, ctx) {
    const steps = [];
    let grp = null;
    route.edgeIndices.forEach((ei, idx) => {
      const e = this.edges[ei];
      const a = route.path[idx];
      const b = route.path[idx + 1];
      const turn = idx === 0 ? 'start' : this.getTurnType(route.path[idx - 1], a, b);
      const isSharpTurn = turn === 'left' || turn === 'right' || turn === 'uturn';
      if (!grp || grp.road !== e.road || isSharpTurn) {
        grp = {
          road: e.road,
          distanceM: 0,
          timeSec: 0,
          from: a,
          to: b,
          turn,
          passes: []
        };
        steps.push(grp);
      }
      grp.distanceM += e.d;
      grp.timeSec += this.ml.predictEdgeSeconds(e, ctx);
      grp.to = b;
      if (idx < route.edgeIndices.length - 1 && this.nodes[b][0]) {
        grp.passes.push(this.nameOf(b));
      }
    });
    return steps;
  }

  viaSummary(route, best) {
    const landmarks = route.path.filter(k => this.nodes[k][0] && !best.path.includes(k)).map(k => this.nameOf(k));
    if (landmarks.length) return 'via ' + landmarks.slice(0, 3).join(', ');
    const roads = [...new Set(route.edgeIndices.map(i => this.edges[i].road))]
      .filter(r => !best.edgeIndices.some(i => this.edges[i].road === r));
    return roads.length ? 'along ' + roads.slice(0, 2).join(', ') : 'alternate campus link';
  }

  nearestNamedNode(px, py) {
    let best = 'MG', bestD = Infinity;
    Object.keys(this.nodes).forEach(k => {
      if (!this.nodes[k][0]) return;
      const d = Math.hypot(this.nodes[k][1] - px, this.nodes[k][2] - py);
      if (d < bestD) { bestD = d; best = k; }
    });
    return best;
  }

  getAdjacencyText() {
    return Object.keys(this.adj)
      .map(k => `${this.nameOf(k)}: ` + this.adj[k].map(n => `${this.nameOf(n.to)}(${this.edges[n.edgeIdx].d}m)`).join(', '))
      .join('\n');
  }
}
