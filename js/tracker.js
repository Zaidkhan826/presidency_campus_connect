/* ===== Real-Time Location Tracker (Live GPS + Distance-Accurate Route Walk Simulator) ===== */
class LiveTracker {
  constructor(graph, onPositionUpdate) {
    this.graph = graph;
    this.onPositionUpdate = onPositionUpdate;
    this.gpsWatchId = null;
    this.simActive = false;
    this.simArrived = false;
    this.simRoute = ['MG', 'AJ', 'N1', 'FBj', 'BB', 'FRN', 'FR1', 'FRE', 'RJ', 'AUD'];
    this.segLens = [];
    this.totalPx = 0;
    this.simDist = 0;
    this.currentNode = null;
    this.mode = 'off'; // 'off' | 'gps' | 'sim'
  }

  startGPS(onStatus) {
    this.stop();
    if (!navigator.geolocation) {
      onStatus('Geolocation not supported in this browser. Use Simulate Walk for demo.', 'off');
      return;
    }
    this.mode = 'gps';
    onStatus('Acquiring GPS signal…', 'gps');
    const b = CAMPUS_CONFIG.gpsBounds;

    this.gpsWatchId = navigator.geolocation.watchPosition(
      pos => {
        const { latitude: lat, longitude: lon, accuracy } = pos.coords;
        const u = (lon - b.lonW) / (b.lonE - b.lonW);
        const v = (b.latN - lat) / (b.latN - b.latS);
        let px, py, label;
        if (u < -0.2 || u > 1.2 || v < -0.2 || v > 1.2) {
          // Graceful off-campus fallback so indoor/off-campus demos never break
          px = NODES.MG[1]; py = NODES.MG[2];
          label = `Off-campus GPS (±${Math.round(accuracy)}m) → Pinned to Main Gate`;
        } else {
          px = Math.max(40, Math.min(CAMPUS_CONFIG.mapWidth - 40, u * CAMPUS_CONFIG.mapWidth));
          py = Math.max(40, Math.min(CAMPUS_CONFIG.mapHeight - 40, v * CAMPUS_CONFIG.mapHeight));
          label = `Live GPS (±${Math.round(accuracy)}m)`;
        }
        this._emit(px, py, label, null);
      },
      err => {
        this.stop();
        onStatus(`GPS unavailable (${err.message}). Try Simulate Walk.`, 'off');
      },
      { enableHighAccuracy: true, maximumAge: 3000 }
    );
  }

  startSimulation(customPath = null) {
    this.stop();
    if (customPath && customPath.length >= 2) {
      this.simRoute = customPath.slice();
    } else {
      this.simRoute = ['MG', 'AJ', 'N1', 'FBj', 'BB', 'FRN', 'FR1', 'FRE', 'RJ', 'AUD'];
    }

    this.segLens = [];
    this.totalPx = 0;
    for (let i = 0; i < this.simRoute.length - 1; i++) {
      const A = NODES[this.simRoute[i]];
      const B = NODES[this.simRoute[i + 1]];
      const len = (A && B) ? Math.hypot(B[1] - A[1], B[2] - A[2]) : 0;
      this.segLens.push(len);
      this.totalPx += len;
    }

    this.simDist = 0;
    this.simArrived = false;
    this.simActive = this.totalPx > 0;
    this.mode = 'sim';

    const startNode = NODES[this.simRoute[0]];
    if (startNode) {
      const dstId = this.simRoute[this.simRoute.length - 1];
      const remM = Math.round(this.totalPx * CAMPUS_CONFIG.metersPerPixel);
      this._emit(startNode[1], startNode[2], 'Simulated Walk', {
        dstId,
        remainingM: remM,
        arrived: false
      });
    }
  }

  stop() {
    if (this.gpsWatchId !== null) {
      navigator.geolocation.clearWatch(this.gpsWatchId);
      this.gpsWatchId = null;
    }
    this.simActive = false;
    this.simArrived = false;
    this.mode = 'off';
    this.currentNode = null;
  }

  tick(dt) {
    if (!this.simActive || this.simRoute.length < 2 || this.totalPx <= 0) return;

    // Constant smooth demo speed so any route completes cleanly in ~10-14s
    const speedPxPerSec = Math.max(28, this.totalPx / 12);
    this.simDist = Math.min(this.totalPx, this.simDist + dt * speedPxPerSec);

    let rem = this.simDist;
    let segIdx = 0;
    while (segIdx < this.segLens.length - 1 && rem > this.segLens[segIdx]) {
      rem -= this.segLens[segIdx];
      segIdx++;
    }

    const A = NODES[this.simRoute[segIdx]];
    const B = NODES[this.simRoute[segIdx + 1]];
    if (!A || !B) return;

    const segLen = this.segLens[segIdx] || 1;
    const t = Math.max(0, Math.min(1, rem / segLen));
    const px = A[1] + (B[1] - A[1]) * t;
    const py = A[2] + (B[2] - A[2]) * t;
    const dstId = this.simRoute[this.simRoute.length - 1];
    const remainingM = Math.max(0, Math.round((this.totalPx - this.simDist) * CAMPUS_CONFIG.metersPerPixel));
    const arrived = this.simDist >= this.totalPx - 1e-4;

    if (arrived) {
      this.simActive = false;
      this.simArrived = true;
      const dstNode = NODES[dstId];
      this._emit(dstNode[1], dstNode[2], `Arrived at ${this.graph.nameOf(dstId)}`, {
        dstId,
        remainingM: 0,
        arrived: true
      });
      return;
    }

    this._emit(px, py, 'Simulated Walk', {
      dstId,
      remainingM,
      arrived: false
    });
  }

  _emit(px, py, statusText, simInfo) {
    const near = simInfo && simInfo.arrived
      ? simInfo.dstId
      : this.graph.nearestNamedNode(px, py);
    const nodeChanged = near !== this.currentNode;
    this.currentNode = near;
    this.onPositionUpdate({
      px,
      py,
      near,
      nodeChanged,
      statusText,
      mode: this.mode,
      dstId: simInfo ? simInfo.dstId : null,
      remainingM: simInfo ? simInfo.remainingM : null,
      arrived: simInfo ? simInfo.arrived : false
    });
  }
}
