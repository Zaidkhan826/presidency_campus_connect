/* ===== Main Application Controller (v2 Tabbed UI) ===== */
(function () {
  const $ = id => document.getElementById(id);

  if (typeof THREE === 'undefined') {
    $('load').textContent = 'Could not load Three.js. Please check your internet connection and reload.';
    return;
  }

  const RCOL = ['#ff6a1a', '#2563eb', '#7c3aed'];
  const RNAME = ['Route 1 (Best)', 'Route 2', 'Route 3'];
  const ARROW = { straight: '↑', left: '↰', right: '↱', slightL: '↖', slightR: '↗', uturn: '↩' };
  const TURN = {
    straight: 'Continue on', left: 'Turn left onto', right: 'Turn right onto',
    slightL: 'Bear left onto', slightR: 'Bear right onto', uturn: 'Turn back onto'
  };

  function formatTime(sec) {
    if (sec < 60) return Math.max(1, Math.round(sec)) + ' sec';
    return (sec / 60).toFixed(1) + ' min';
  }

  const ml = new WalkingTimePredictor();
  const graph = new CampusGraph(NODES, RAW_EDGES, ROAD_GROUPS, AVENUE_PAIRS, ml);

  let currentRoutes = [];
  let selectedRoute = null;
  let pickStart3D = null;
  let pickStartMini = null;

  const optionsHtml = PLACE_GROUPS.map(([group, ids]) =>
    `<optgroup label="${group}">${ids.filter(k => NODES[k]).map(k => `<option value="${k}">${graph.nameOf(k)}</option>`).join('')}</optgroup>`
  ).join('');
  $('from').innerHTML = optionsHtml;
  $('to').innerHTML = optionsHtml;
  $('from').value = 'MG';
  $('to').value = 'AUD';

  $('nodeKey').innerHTML = Object.keys(NODES).filter(k => NODES[k][0])
    .map(k => `<span><b>${graph.nodeNum[k]}</b> ${graph.nameOf(k)}</span>`).join('');

  const bm = ml.getBenchmarkSummary();
  $('mlStats').innerHTML =
    `<b>${bm.model}</b>: MAE ±${bm.rfMaeSec}s, R² = ${bm.rfR2} · Baseline (${bm.baseline}): MAE ±${bm.lrMaeSec}s, R² = ${bm.lrR2}`;

  const SVGNS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs) => {
    const el = document.createElementNS(SVGNS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  };
  const mapHref = (typeof MAP_IMG !== 'undefined') ? MAP_IMG : '';
  $('miniWrap').innerHTML = `
    <svg id="mini" viewBox="0 0 755 1065" role="img" aria-label="Interactive Campus Guide Map">
      ${mapHref ? `<image href="${mapHref}" width="755" height="1065"/>` : '<rect width="755" height="1065" fill="#e6ecea"/>'}
      <rect width="755" height="1065" fill="#fff" opacity=".38"/>
      <g id="mE"></g><g id="mR"></g><g id="mN"></g><g id="mLive"></g>
    </svg>`;

  function renderMiniEdges() {
    const g = $('mE'); g.innerHTML = '';
    graph.edges.forEach(e => {
      const A = NODES[e.a], B = NODES[e.b];
      g.appendChild(sv('line', {
        x1: A[1], y1: A[2], x2: B[1], y2: B[2],
        stroke: e.closed ? '#dc2626' : '#13a8c7',
        'stroke-width': e.closed ? 5 : 2.2,
        'stroke-opacity': e.closed ? 0.95 : 0.52,
        'stroke-dasharray': e.closed ? '6 4' : ''
      }));
    });
  }

  function initMiniNodes() {
    const g = $('mN');
    Object.keys(NODES).filter(k => NODES[k][0]).forEach(k => {
      const c = sv('circle', {
        cx: NODES[k][1], cy: NODES[k][2], r: 5.5,
        fill: '#fff', stroke: '#0f2229', 'stroke-width': 1.6, style: 'cursor:pointer'
      });
      const title = sv('title'); title.textContent = `${graph.nameOf(k)} (node ${graph.nodeNum[k]})`;
      c.appendChild(title);
      c.addEventListener('click', () => {
        if (!pickStartMini) {
          pickStartMini = k; $('from').value = k;
          $('miniHint').textContent = `From: ${graph.nameOf(k)}. Now tap the destination dot.`;
        } else {
          $('to').value = k; pickStartMini = null;
          $('miniHint').textContent = 'Tap any white dot to set From, then To. Blue dot = Live Location.';
          runRouteSearch();
        }
      });
      g.appendChild(c);
    });
  }

  function renderMiniRoutes(selected, allRoutes) {
    const g = $('mR'); g.innerHTML = '';
    if (!selected) return;
    const drawPoly = (rt, col, w, op) => {
      g.appendChild(sv('polyline', {
        points: rt.path.map(k => `${NODES[k][1]},${NODES[k][2]}`).join(' '),
        fill: 'none', stroke: col, 'stroke-width': w, 'stroke-opacity': op,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round'
      }));
    };
    allRoutes.forEach((rt, idx) => { if (rt !== selected) drawPoly(rt, RCOL[idx] || '#2563eb', 5, 0.58); });
    const ci = Math.max(0, allRoutes.indexOf(selected));
    drawPoly(selected, '#fff', 13, 1);
    drawPoly(selected, RCOL[ci] || '#ff6a1a', 7, 1);

    selected.path.forEach((k, i) => {
      const N = NODES[k], isEnd = i === 0 || i === selected.path.length - 1;
      g.appendChild(sv('circle', {
        cx: N[1], cy: N[2], r: isEnd ? 12 : 6.5,
        fill: isEnd ? (i ? '#dc2626' : '#0f766e') : '#0f2229',
        stroke: '#fff', 'stroke-width': 2
      }));
      const txt = sv('text', {
        x: N[1], y: N[2] + (isEnd ? 4.5 : 3),
        'text-anchor': 'middle', fill: '#fff',
        'font-size': isEnd ? 13 : 8.5, 'font-weight': 700
      });
      txt.textContent = isEnd ? (i ? 'B' : 'A') : graph.nodeNum[k];
      g.appendChild(txt);
    });
  }

  function updateMiniLiveDot(px, py, visible) {
    const g = $('mLive'); g.innerHTML = '';
    if (!visible) return;
    g.appendChild(sv('circle', { cx: px, cy: py, r: 15, fill: '#0284c7', opacity: '0.30' }));
    g.appendChild(sv('circle', { cx: px, cy: py, r: 7, fill: '#0284c7', stroke: '#fff', 'stroke-width': 2.5 }));
  }

  let tracker = null;
  const scene3d = new CampusScene3D($('view'), graph, {
    isCloseMode: () => $('tc').checked,
    onToggleEdge: edgeIdx => {
      graph.edges[edgeIdx].closed = !graph.edges[edgeIdx].closed;
      scene3d.rebuildGraphOverlay($('tn').checked);
      renderMiniEdges(); renderDSATables(); runRouteSearch();
    },
    onPickBuilding: id => {
      if (!NODES[id]) return;
      if (!pickStart3D) {
        pickStart3D = id; $('from').value = id;
        $('result').innerHTML = `<b>From:</b> ${graph.nameOf(id)}. Click another building to set destination.`;
      } else {
        $('to').value = id; pickStart3D = null; runRouteSearch();
      }
    },
    onTick: (t, dt) => { if (tracker) tracker.tick(dt); }
  });

  tracker = new LiveTracker(graph, info => {
    scene3d.setLiveBeacon(info.px, info.py, true);
    updateMiniLiveDot(info.px, info.py, true);
    if (info.mode === 'sim') {
      const dstName = info.dstId ? graph.nameOf(info.dstId) : graph.nameOf($('to').value);
      if (info.arrived) {
        $('liveStatus').textContent = `✅ Arrived at ${dstName}! (0 m remaining)`;
        $('btnSim').textContent = '🚶 Simulate Again';
      } else {
        $('liveStatus').textContent = `Walking to ${dstName} · ${info.remainingM} m left · Near ${graph.nameOf(info.near)}`;
      }
      return;
    }
    $('liveStatus').textContent = `${info.statusText} · Near: ${graph.nameOf(info.near)}`;
    if (info.mode === 'gps' && info.nodeChanged && $('from').value !== info.near && $('to').value !== info.near) {
      $('from').value = info.near;
      runRouteSearch(true);
    }
  });

  function setTrackerUi(mode, msg) {
    $('liveDot').classList.toggle('on', mode !== 'off');
    $('liveModeTag').textContent = mode === 'gps' ? 'Live GPS' : (mode === 'sim' ? 'Simulated' : 'Off');
    $('btnGps').textContent = mode === 'gps' ? '⏹ Stop GPS' : '📍 Track GPS';
    $('btnSim').textContent = (mode === 'sim' && tracker.simActive) ? '⏹ Stop Sim' : '🚶 Simulate Walk';
    if (msg) $('liveStatus').textContent = msg;
    if (mode === 'off') { scene3d.setLiveBeacon(0, 0, false); updateMiniLiveDot(0, 0, false); }
  }

  function startSimOnActiveRoute() {
    if (!currentRoutes.length) runRouteSearch(true);
    const active = selectedRoute || currentRoutes[0];
    const path = active && active.path ? active.path : null;
    tracker.startSimulation(path);
    const fromName = graph.nameOf((path && path[0]) || $('from').value);
    const toName = graph.nameOf((path && path[path.length - 1]) || $('to').value);
    setTrackerUi('sim', `Simulating walk: ${fromName} → ${toName}…`);
  }

  $('btnGps').onclick = () => {
    if (tracker.mode === 'gps') { tracker.stop(); setTrackerUi('off', 'GPS tracking stopped.'); }
    else tracker.startGPS((msg, mode) => setTrackerUi(mode, msg));
  };
  $('btnSim').onclick = () => {
    if (tracker.mode === 'sim' && tracker.simActive) {
      tracker.stop();
      setTrackerUi('off', 'Simulation stopped.');
    } else {
      startSimOnActiveRoute();
    }
  };

  function getContext() {
    return {
      algo: $('algo').value,
      weightMode: $('wmode').value,
      congestion: Number($('cong').value),
      weather: $('weather').value,
      timeSlot: $('tslot').value
    };
  }

  function showRoute(route, label, skipFly = false) {
    selectedRoute = route;
    if (!skipFly && tracker.mode === 'sim') {
      if (tracker.simActive) {
        tracker.startSimulation(route.path);
      } else if (tracker.simArrived) {
        tracker.stop();
        setTrackerUi('off', 'Route updated — click Simulate Walk to preview.');
      }
    }
    const ctx = getContext();
    const ci = Math.max(0, currentRoutes.indexOf(route));
    const best = currentRoutes[0];
    const steps = graph.getDirections(route, ctx);

    scene3d.drawRoutes(route, currentRoutes, !skipFly && $('te').checked);
    renderMiniRoutes(route, currentRoutes);

    const allRoutesHtml = currentRoutes.length > 1
      ? `<div class="sec-h">All Available Paths <small>– distance &amp; walking time</small></div>
         <div class="alts">
           ${currentRoutes.map((rt, i) => {
             const dDiff = rt.distanceM - best.distanceM;
             const tDiffSec = Math.round(rt.timeSec - best.timeSec);
             const deltaTxt = i === 0
               ? (ctx.weightMode === 'time' ? 'fastest predicted route' : 'shortest physical distance')
               : `${dDiff >= 0 ? '+' : ''}${dDiff} m · ${tDiffSec >= 0 ? '+' : ''}${tDiffSec < 60 ? tDiffSec + ' sec' : (tDiffSec / 60).toFixed(1) + ' min'} · ${graph.viaSummary(rt, best)}`;
             return `<button data-idx="${i}" class="alt-route ${i === ci ? 'on' : ''}">
               <div class="rt-head">
                 <span><span class="sw" style="background:${RCOL[i]}"></span><b>${RNAME[i]}</b> · ${rt.distanceM} m</span>
                 <span class="rt-eta">⏱ ${formatTime(rt.timeSec)}</span>
               </div>
               <small>${deltaTxt}</small>
             </button>`;
           }).join('')}
         </div>`
      : '<small class="meta">Only one open route is available between these places.</small>';

    $('result').innerHTML = `
      <div class="stats">
        <div class="stat-box accent"><small>Distance</small><b>${route.distanceM} m</b></div>
        <div class="stat-box"><small>${ctx.weightMode === 'time' ? 'AI Walk Time' : 'Walk Time'}</small><b>${formatTime(route.timeSec)}</b></div>
        <div class="stat-box"><small>Footsteps</small><b>${route.footsteps}</b></div>
      </div>
      <div class="ab-bar">
        <span class="pin-a">A</span> ${graph.nameOf(route.path[0])} <i>(node ${graph.nodeNum[route.path[0]]})</i><br>
        <span class="pin-b">B</span> ${graph.nameOf(route.path[route.path.length - 1])} <i>(node ${graph.nodeNum[route.path[route.path.length - 1]]})</i>
      </div>
      ${allRoutesHtml}
      <div class="sec-h">Turn-by-Turn Directions <small>(${steps.length} leg${steps.length > 1 ? 's' : ''})</small></div>
      <ol class="steps">
        ${steps.map(s => `
          <li>
            <span class="step-ic">${s.turn === 'start' ? 'A' : ARROW[s.turn]}</span>
            <div style="flex:1">
              <b>${s.turn === 'start' ? 'Start along' : TURN[s.turn]} ${s.road}</b>
              <em>${s.distanceM} m · ${formatTime(s.timeSec)}</em>
              <small>towards ${graph.nameOf(s.to)}${s.passes.length ? ' · passing ' + s.passes.join(', ') : ''}</small>
            </div>
          </li>`).join('')}
        <li class="end"><span class="step-ic">B</span><div><b>Arrived: ${graph.nameOf(route.path[route.path.length - 1])}</b></div></li>
      </ol>
      <small class="meta">${label} · ${route.visitedOrder.length} nodes visited · ${route.relaxations} relaxations</small>
    `;

    const dstId = route.path[route.path.length - 1];
    if (IndoorRegistry.has(dstId)) {
      const ib = IndoorRegistry.get(dstId);
      const card = document.createElement('div');
      card.className = 'indoor-card';
      card.innerHTML = `
        <div class="sec-h">🏢 Inside ${ib.name} <small>– ${ib.floors} floors · ${ib.hasLift ? 'stairs + lift' : 'stairs only'}</small></div>
        <p>See the inside of the block: pick a class/room and watch the way by stairs or lift, floor by floor.</p>
        <button class="primary" data-m="auto">🏢 Enter ${ib.name} – best way</button>
        <div class="grid-2" style="margin-top:6px">
          <button class="alt" data-m="stairs">🪜 By stairs</button>
          <button class="alt" data-m="lift" ${ib.hasLift ? '' : 'disabled'}>🛗 By lift</button>
        </div>`;
      card.querySelectorAll('button').forEach(b => { b.onclick = () => indoor.open(dstId, null, b.dataset.m); });
      $('result').appendChild(card);
    }

    $('result').querySelectorAll('.alt-route').forEach(btn => {
      btn.onclick = () => showRoute(currentRoutes[Number(btn.dataset.idx)], RNAME[Number(btn.dataset.idx)]);
    });
  }

  function runRouteSearch(skipFly = false) {
    const src = $('from').value, dst = $('to').value;
    if (src === dst) { $('result').innerHTML = 'Choose two different campus locations.'; return []; }
    const ctx = getContext();
    currentRoutes = graph.findRoutes(src, dst, ctx);
    if (!currentRoutes.length) {
      $('result').innerHTML = '<b>No open route found.</b> All pathways between these points are closed. Reopen one in the DSA &amp; AI section below.';
      scene3d.drawRoutes(null, [], false); renderMiniRoutes(null, []);
      return [];
    }
    const label = `${ctx.algo === 'astar' ? 'A*' : 'Dijkstra'} (${ctx.weightMode === 'time' ? 'AI Time' : 'Distance'})`;
    showRoute(currentRoutes[0], label, skipFly);
    return currentRoutes;
  }

  function renderDSATables() {
    $('etab').innerHTML = '<tr><th>Connection</th><th>Dist</th><th>Closed</th></tr>' +
      graph.edges.map(e => `
        <tr>
          <td>${graph.nameOf(e.a)} → ${graph.nameOf(e.b)}</td>
          <td>${e.d} m</td>
          <td><input type="checkbox" data-e="${e.i}" ${e.closed ? 'checked' : ''} aria-label="Close edge"></td>
        </tr>`).join('');
    $('etab').querySelectorAll('input').forEach(inp => {
      inp.onchange = () => {
        graph.edges[Number(inp.dataset.e)].closed = inp.checked;
        scene3d.rebuildGraphOverlay($('tn').checked);
        renderMiniEdges(); runRouteSearch();
      };
    });
    $('adj').textContent = graph.getAdjacencyText();
  }

  $('go').onclick = () => runRouteSearch();
  $('swap').onclick = () => { const t = $('from').value; $('from').value = $('to').value; $('to').value = t; runRouteSearch(); };
  ['algo', 'wmode', 'weather', 'tslot'].forEach(id => { $(id).onchange = () => runRouteSearch(); });
  $('cong').oninput = () => { $('cv').textContent = $('cong').value; runRouteSearch(true); };
  $('tgo').onchange = () => scene3d.setGraphOnly($('tgo').checked);
  $('tn').onchange = () => scene3d.setGoNamesVisible($('tn').checked);
  $('tg').onchange = () => scene3d.setGraphVisible($('tg').checked);
  $('tl').onchange = () => scene3d.setLabelsVisible($('tl').checked);
  $('tx').onchange = () => scene3d.setOfficialMapGround($('tx').checked);

  document.querySelectorAll('#cams button').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#cams button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (btn.dataset.c === 'live' && tracker.mode === 'off') {
        startSimOnActiveRoute();
      }
      scene3d.setCameraPreset(btn.dataset.c);
    };
  });

  document.querySelectorAll('#tod button').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#tod button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.body.classList.toggle('night-ui', btn.dataset.t === 'night');
      scene3d.setTimeOfDay(btn.dataset.t);
    };
  });

  const welcomeModal = $('welcomeModal'), tourModal = $('tourModal');
  function openTour() {
    welcomeModal.classList.remove('open');
    $('tourFrame').src = CAMPUS_CONFIG.tourUrl;
    tourModal.classList.add('open');
  }
  $('visitorBtn').onclick = () => welcomeModal.classList.add('open');
  $('tourTopBtn').onclick = openTour;
  $('closeWelcome').onclick = () => welcomeModal.classList.remove('open');
  $('startExploreBtn').onclick = () => welcomeModal.classList.remove('open');
  $('openTourBtn').onclick = openTour;
  $('closeTour').onclick = () => { tourModal.classList.remove('open'); $('tourFrame').src = ''; };

  welcomeModal.querySelectorAll('.qbtn').forEach(btn => {
    btn.onclick = () => {
      $('from').value = tracker.currentNode || 'MG';
      $('to').value = btn.dataset.dst;
      welcomeModal.classList.remove('open');
      runRouteSearch();
    };
  });

  if (!sessionStorage.getItem('pu_v2_seen')) {
    welcomeModal.classList.add('open');
    sessionStorage.setItem('pu_v2_seen', '1');
  }

  // ---- Indoor 3D view (floors, stairs, lift, room guidance) ----
  const indoor = new IndoorView($('view'), {
    onOpen: () => scene3d.setPaused(true),
    onClose: () => scene3d.setPaused(false)
  });
  $('indoorBtn').onclick = () => {
    const dst = $('to').value;
    indoor.open(IndoorRegistry.has(dst) ? dst : (IndoorRegistry.has($('from').value) ? $('from').value : 'D'));
  };

  new CampusChatbot(graph, {
    openIndoor: (blk, room, mode) => indoor.open(blk, room, mode),
    getCurrentSource: () => tracker.currentNode || $('from').value || 'MG',
    navigate: (src, dst) => { $('from').value = src; $('to').value = dst; return runRouteSearch(); },
    formatTime,
    openTour,
    startSimWalk: () => { startSimOnActiveRoute(); }
  });

  renderMiniEdges();
  initMiniNodes();
  renderDSATables();
  runRouteSearch();
  $('load').remove();
})();
