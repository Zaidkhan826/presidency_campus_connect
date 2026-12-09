/* ===== Interactive Presidency University Campus Assistant Chatbot ===== */
class CampusChatbot {
  constructor(graph, appActions) {
    this.graph = graph;
    this.app = appActions;
    this.logEl = document.getElementById('chatLog');
    this.winEl = document.getElementById('chatWin');
    this.inputEl = document.getElementById('chatTxt');

    document.getElementById('chatFab').onclick = () => this.winEl.classList.toggle('open');
    document.getElementById('closeChat').onclick = () => this.winEl.classList.remove('open');
    document.getElementById('chatForm').onsubmit = e => {
      e.preventDefault();
      this.handleUserMessage(this.inputEl.value);
      this.inputEl.value = '';
    };
    this.winEl.querySelectorAll('.chips button').forEach(btn => {
      btn.onclick = () => this.handleUserMessage(btn.dataset.q);
    });

    this.addMessage(
      'Hi! I\'m your <b>Presidency University Campus Assistant</b>. Ask me for directions (e.g. <i>"Take me to Auditorium"</i>, <i>"Route from Main Gate to Library"</i>) or any campus question (food, medical room, hostels, 360° tour, DSA/AI model).',
      'bot'
    );
  }

  addMessage(html, sender) {
    const div = document.createElement('div');
    div.className = 'msg ' + sender;
    div.innerHTML = html;
    this.logEl.appendChild(div);
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  findPlaceId(text) {
    const q = text.toLowerCase();
    const aliases = {
      MG: ['main gate', 'entrance', 'entry'],
      G2: ['gate 2'],
      AUD: ['auditorium', 'audi'],
      LIB: ['library', 'knowledge centre', 'books', 'krc'],
      ADM: ['admission', 'admissions'],
      REG: ['registrar'],
      FEE: ['fee', 'fees', 'accounts'],
      HR: ['hr block', 'reception', 'admin'],
      MBA: ['mba', 'management', 'som'],
      COE: ['coe', 'exam', 'controller'],
      DSA: ['dsa', 'student affairs'],
      MED: ['medical', 'doctor', 'clinic', 'hospital', 'first aid'],
      FT: ['fountain'],
      BB: ['bus', 'shuttle', 'boarding'],
      ATM: ['atm', 'bank', 'cash'],
      FOOD1: ['food', 'canteen', 'cafeteria', 'eat', 'snacks', 'hungry'],
      HM: ['hostel', 'mess'],
      FB: ['football'], BBC: ['basketball'], VBL: ['volleyball'], CN: ['cricket']
    };
    for (const [id, words] of Object.entries(aliases)) {
      if (words.some(w => q.includes(w))) return id;
    }
    const blockMatch = q.match(/\b([defhljknpqrsu])\s*block\b/);
    if (blockMatch && NODES[blockMatch[1].toUpperCase()]) return blockMatch[1].toUpperCase();
    return null;
  }

  handleUserMessage(raw) {
    const q = raw.trim();
    if (!q) return;
    this.addMessage(q, 'usr');
    const low = q.toLowerCase();

    // 0. Indoor room request, e.g. "take me to D-305 by lift" or "where is room E 204"
    const rm = low.match(/\b([a-z]{1,3})\s*[-\s]\s*(\d{3})\b/);
    if (rm && this.app.openIndoor) {
      const blk = rm[1].toUpperCase(), roomId = blk + '-' + rm[2];
      const ib = (typeof IndoorRegistry !== 'undefined') ? IndoorRegistry.get(blk) : null;
      if (ib && ib.roomById[roomId]) {
        const mode = /\blift|elevator\b/.test(low) ? 'lift' : (/\bstair/.test(low) ? 'stairs' : 'auto');
        this.app.openIndoor(blk, roomId, mode);
        const r = ib.roomById[roomId];
        this.addMessage(`Opening the <b>inside view of ${ib.name}</b> — guiding you to <b>${r.label}</b> (${floorLabel(r.floor)}) ${mode === 'lift' ? 'by lift' : mode === 'stairs' ? 'by stairs' : 'the fastest way'}.`, 'bot');
        return;
      }
    }

    // 1. 360 Virtual Tour
    if (low.includes('360') || low.includes('virtual tour') || low.includes('street view')) {
      this.app.openTour();
      this.addMessage('Opening the <b>360° Immersive Campus Tour</b> for Presidency University!', 'bot');
      return;
    }

    // 2. Live tracking / simulation trigger
    if (low.includes('simulate') || low.includes('live walk') || low.includes('track me')) {
      this.app.startSimWalk();
      this.addMessage('Started <b>Live Walk Simulation</b>! Watch the pulsing blue beacon move across the 3D campus and update ETAs in real time.', 'bot');
      return;
    }

    // 3. DSA / AI Explanation for competition judges
    if (low.includes('dijkstra') || low.includes('a*') || low.includes('algorithm') || low.includes('ai') || low.includes('ml')) {
      this.addMessage(
        '🧠 <b>DSA + AI Engine:</b> Uses an Adjacency List graph (50+ landmarks, 127 walkways) with a Binary Min-Heap for <b>Dijkstra</b> (O((V+E) log V)) and <b>A*</b>. In AI-Time mode, our non-linear predictor estimates edge walking seconds from distance, congestion, weather &amp; pathway type.',
        'bot'
      );
      return;
    }

    // 4. Navigation intent
    if (/\b(route|go to|take me|direction|walk|way to|navigate|how far|time to|distance)\b/.test(low)) {
      let src = this.app.getCurrentSource();
      let dst = null;
      const fromTo = low.match(/from\s+(.+?)\s+to\s+(.+)/);
      if (fromTo) {
        src = this.findPlaceId(fromTo[1]) || src;
        dst = this.findPlaceId(fromTo[2]);
      } else {
        dst = this.findPlaceId(low);
      }

      if (dst && dst !== src) {
        const routes = this.app.navigate(src, dst);
        if (routes && routes.length) {
          const lines = routes.map((r, i) =>
            `• <b>Route ${i + 1}${i === 0 ? ' (Best)' : ''}</b>: ${r.distanceM} m · <b>${this.app.formatTime(r.timeSec)}</b>`
          ).join('<br>');
          this.addMessage(`Showing all routes from <b>${this.graph.nameOf(src)}</b> to <b>${this.graph.nameOf(dst)}</b>:<br>${lines}`, 'bot');
        } else {
          this.addMessage(`No open route found between <b>${this.graph.nameOf(src)}</b> and <b>${this.graph.nameOf(dst)}</b>. Check if pathways are closed.`, 'bot');
        }
        return;
      }
    }

    // 5. Campus FAQ
    if (low.includes('library')) this.addMessage(CAMPUS_INFO.LIB + ' Say <i>"Take me to Library"</i> to route!', 'bot');
    else if (low.includes('food') || low.includes('canteen') || low.includes('cafeteria') || low.includes('eat')) this.addMessage(CAMPUS_INFO.FOOD + ' Say <i>"Take me to Food Point"</i>!', 'bot');
    else if (low.includes('auditorium')) this.addMessage(CAMPUS_INFO.AUD + ' Say <i>"Take me to Auditorium"</i>!', 'bot');
    else if (low.includes('medical') || low.includes('doctor') || low.includes('clinic')) this.addMessage(CAMPUS_INFO.MED, 'bot');
    else if (low.includes('hostel') || low.includes('mess')) this.addMessage(CAMPUS_INFO.HM, 'bot');
    else if (low.includes('atm') || low.includes('bank')) this.addMessage(CAMPUS_INFO.ATM, 'bot');
    else if (low.includes('bus') || low.includes('parking') || low.includes('transport')) this.addMessage(CAMPUS_INFO.BUS, 'bot');
    else if (low.includes('admission') || low.includes('registrar')) this.addMessage(CAMPUS_INFO.ADM, 'bot');
    else {
      const pid = this.findPlaceId(low);
      if (pid) {
        const src = this.app.getCurrentSource();
        const routes = this.app.navigate(src, pid);
        if (routes && routes.length) {
          this.addMessage(`Routed to <b>${this.graph.nameOf(pid)}</b> (${routes[0].distanceM} m · <b>${this.app.formatTime(routes[0].timeSec)}</b>)!`, 'bot');
        }
      } else {
        this.addMessage('I can help with <b>directions</b> (e.g. <i>"Route from Main Gate to Auditorium"</i>), <b>campus info</b> (Admissions, Library, Food, Medical, Hostels, ATMs, Buses), or open the <b>360° Tour</b>.', 'bot');
      }
    }
  }
}
