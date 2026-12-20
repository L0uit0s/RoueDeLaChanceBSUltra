(() => {
  'use strict';

  /* =====================================================================
   *  Roue de la chance
   *  - Le gagnant est TIRÉ AU SORT D'ABORD (tirage pondéré, crypto.getRandomValues),
   *    puis la roue est animée pour s'arrêter exactement sur ce gagnant.
   *    L'animation n'influence donc jamais les probabilités.
   * ===================================================================== */

  const TAU = Math.PI * 2;
  const KEY = 'roue-de-la-chance-v2';
  const PALETTE = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#9b5de5', '#f15bb5',
                   '#fb8500', '#00bbf9', '#8ac926', '#ff595e', '#6a4c93', '#1982c4'];

  const $ = (s) => document.querySelector(s);
  const mod = (a, n) => ((a % n) + n) % n;
  const round2 = (x) => Math.round(x * 100) / 100;
  const fmt = (x) => Number(x.toFixed(2)).toLocaleString('fr-FR') + ' %';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Nombre aléatoire uniforme dans [0, 1) — source cryptographique. */
  function rand() {
    const b = new Uint32Array(1);
    crypto.getRandomValues(b);
    return b[0] / 4294967296;
  }

  /* ------------------------------------------------------------------ */
  /*  État                                                              */
  /* ------------------------------------------------------------------ */
  let uid = 0;
  const newId = () => 'i' + (++uid) + Math.random().toString(36).slice(2, 7);

  function defaults() {
    return {
      items: [
        ['5 Menus Offerts', 20],
        ['10 Menus Offerts', 17],
        ['Second Tour de Roue', 15],
        ["Pack Fêtes de fin d'année (1 produit de chaque sur la carte)", 13],
        ['Pass « Invité d\'honneur » (1 menu offert en venant accompagné, sur présentation du pass pendant 1 mois)', 11],
        ['3 Bons Cadeaux à offrir à ses proches (5 Menus Offerts)', 9],
        ['Pass Réduction de 10 % valable 1 semaine', 7],
        ['Peluche Édition Limitée', 5],
        ['2ème participation à la loterie', 3],
      ]
        .map(([name, weight], i) => ({ id: newId(), name, weight, color: PALETTE[i % PALETTE.length] })),
      mode: 'proportional',
      removeWinner: false,
      sound: true,
      duration: 6,
    };
  }

  function sanitize(s) {
    if (!s || !Array.isArray(s.items) || s.items.length < 2) return defaults();
    return {
      items: s.items.map((it, i) => ({
        id: newId(),
        name: String((it && it.name) ?? '').slice(0, 120),
        weight: Math.max(0, Number(it && it.weight) || 0),
        color: /^#[0-9a-f]{6}$/i.test(it && it.color) ? it.color : PALETTE[i % PALETTE.length],
      })),
      mode: s.mode === 'equal' ? 'equal' : 'proportional',
      removeWinner: !!s.removeWinner,
      sound: s.sound !== false,
      duration: Math.min(15, Math.max(2, Number(s.duration) || 6)),
    };
  }

  function load() {
    try { return sanitize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return defaults(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* stockage indisponible */ }
  }

  let state = load();
  let rot = 0;            // rotation actuelle de la roue (radians)
  let spinning = false;
  const history = [];

  /* ------------------------------------------------------------------ */
  /*  Probabilités                                                      */
  /* ------------------------------------------------------------------ */
  const totalWeight = (items = state.items) => items.reduce((s, it) => s + (it.weight > 0 ? it.weight : 0), 0);

  /** Tirage pondéré : P(i) = poids_i / somme des poids. */
  function pickIndex(items) {
    const total = totalWeight(items);
    if (total <= 0) return -1;
    const r = rand() * total;
    let acc = 0, last = -1;
    for (let i = 0; i < items.length; i++) {
      const w = items[i].weight;
      if (w <= 0) continue;
      acc += w;
      last = i;
      if (r < acc) return i;
    }
    return last; // sécurité contre les arrondis flottants
  }

  /** Secteurs angulaires de chaque lot (en radians, repère de la roue). */
  function geometry(items = state.items) {
    const total = totalWeight(items);
    const proportional = state.mode === 'proportional' && total > 0;
    let a = 0;
    return items.map((it) => {
      const span = proportional ? (Math.max(0, it.weight) / total) * TAU : TAU / items.length;
      const g = { start: a, end: a + span };
      a += span;
      return g;
    });
  }

  /** Indice du secteur situé sous le pointeur (en haut) pour une rotation donnée. */
  function segmentAt(geo, r) {
    const a = mod(-Math.PI / 2 - r, TAU);
    for (let i = 0; i < geo.length; i++) if (a >= geo[i].start && a < geo[i].end) return i;
    for (let i = geo.length - 1; i >= 0; i--) if (geo[i].end - geo[i].start > 0) return i;
    return 0;
  }

  /* ------------------------------------------------------------------ */
  /*  DOM                                                               */
  /* ------------------------------------------------------------------ */
  const wrap = $('#wheelWrap');
  const canvas = $('#wheel');
  const ctx = canvas.getContext('2d');
  const pointer = $('#pointer');
  const spinBtn = $('#spinBtn');
  const resultEl = $('#result');
  const historyEl = $('#history');
  const listEl = $('#list');
  const totalEl = $('#total');
  const panel = $('#panel');
  const soundBtn = $('#soundBtn');

  /* ------------------------------------------------------------------ */
  /*  Dessin de la roue                                                 */
  /* ------------------------------------------------------------------ */
  function textColorFor(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#1b1038' : '#ffffff';
  }

  /** Découpe un texte en lignes qui tiennent dans maxW (police du contexte courant). */
  function wrapText(text, maxW) {
    const lines = [];
    let cur = '';
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const test = cur ? cur + ' ' + word : word;
      if (ctx.measureText(test).width <= maxW) { cur = test; continue; }
      if (cur) lines.push(cur);
      cur = word;
      while (ctx.measureText(cur).width > maxW && cur.length > 1) {
        let k = cur.length - 1;
        while (k > 1 && ctx.measureText(cur.slice(0, k)).width > maxW) k--;
        lines.push(cur.slice(0, k));
        cur = cur.slice(k);
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }

  function draw() {
    const size = wrap.clientWidth;
    if (!size) return;
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(size * dpr);
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const c = size / 2;
    const rimW = size * 0.045;
    const R = c - rimW - 2;
    const items = state.items;
    const geo = geometry();

    // Bordure
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#ffe08a');
    grad.addColorStop(0.5, '#c98a12');
    grad.addColorStop(1, '#ffe08a');
    ctx.beginPath();
    ctx.arc(c, c, c - 2, 0, TAU);
    ctx.fillStyle = grad;
    ctx.fill();

    // Secteurs
    items.forEach((it, i) => {
      const g = geo[i];
      const span = g.end - g.start;
      if (span <= 0) return;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, R, g.start + rot, g.end + rot);
      ctx.closePath();
      ctx.fillStyle = it.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();
    });

    // Libellés
    items.forEach((it, i) => {
      const g = geo[i];
      const span = g.end - g.start;
      if (span < 0.1) return; // part trop fine pour un texte
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(rot + (g.start + g.end) / 2);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textColorFor(it.color);
      const maxW = R * 0.64;
      const full = it.name.trim() || '(sans nom)';
      const avail = Math.max(10, span * R * 0.62);   // hauteur disponible dans la part
      let fs = Math.max(9, Math.min(20, size * 0.036));
      let lines;
      for (;;) {
        ctx.font = `700 ${fs}px system-ui, "Segoe UI", sans-serif`;
        lines = wrapText(full, maxW);
        const maxLines = Math.max(1, Math.floor(avail / (fs * 1.15)));
        if (lines.length <= maxLines) break;
        if (fs <= 9) {
          lines = lines.slice(0, maxLines);
          let last = lines[maxLines - 1];
          while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
          lines[maxLines - 1] = last + '…';
          break;
        }
        fs -= 1;
      }
      const lh = fs * 1.15;
      const y0 = -((lines.length - 1) * lh) / 2;
      lines.forEach((line, k) => ctx.fillText(line, R - 16, y0 + k * lh));
      ctx.restore();
    });

    // Ampoules sur la bordure (clignotent pendant le tour)
    const bulbs = 28;
    const phase = spinning ? Math.floor(rot * 3) : 0;
    for (let k = 0; k < bulbs; k++) {
      const a = (k / bulbs) * TAU;
      const on = (k + phase) % 2 === 0;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * (c - rimW / 2 - 2), c + Math.sin(a) * (c - rimW / 2 - 2), rimW * 0.22, 0, TAU);
      ctx.fillStyle = on ? '#fffbe6' : '#8a5a00';
      ctx.fill();
    }

    // Liseré intérieur
    ctx.beginPath();
    ctx.arc(c, c, R, 0, TAU);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.stroke();
  }

  /* ------------------------------------------------------------------ */
  /*  Sons (WebAudio, aucun fichier externe)                            */
  /* ------------------------------------------------------------------ */
  let actx = null;
  function ensureAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; }
  }
  const canPlay = () => state.sound && actx;

  function note(freq, start, dur, type, vol) {
    const t = actx.currentTime + start;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  let lastTick = 0;
  function tickSound() {
    if (!canPlay()) return;
    const now = performance.now();
    if (now - lastTick < 28) return;
    lastTick = now;
    const t = actx.currentTime;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(950 + Math.random() * 90, t);
    o.frequency.exponentialRampToValueAtTime(380, t + 0.05);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + 0.08);
  }

  function whooshSound() {
    if (!canPlay()) return;
    const t = actx.currentTime, len = 0.8;
    const buf = actx.createBuffer(1, Math.floor(actx.sampleRate * len), actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = actx.createBufferSource();
    src.buffer = buf;
    const f = actx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(2600, t + len * 0.8);
    const g = actx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g).connect(actx.destination);
    src.start(t);
  }

  function fanfareSound() {
    if (!canPlay()) return;
    [[523.25, 0], [659.25, 0.13], [783.99, 0.26]].forEach(([f, s]) => {
      note(f, s, 0.22, 'square', 0.12);
      note(f, s, 0.22, 'triangle', 0.2);
    });
    [523.25, 659.25, 783.99, 1046.5].forEach((f) => {
      note(f, 0.4, 0.9, 'triangle', 0.22);
      note(f, 0.4, 0.9, 'square', 0.06);
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Confettis                                                         */
  /* ------------------------------------------------------------------ */
  const cc = $('#confetti');
  const cctx = cc.getContext('2d');
  let parts = [];
  let cfRunning = false;

  function confetti(n) {
    if (reduceMotion) return;
    cc.width = window.innerWidth;
    cc.height = window.innerHeight;
    for (let i = 0; i < n; i++) {
      parts.push({
        x: window.innerWidth / 2 + (Math.random() - 0.5) * 240,
        y: window.innerHeight * 0.4,
        vx: (Math.random() - 0.5) * 16,
        vy: -Math.random() * 15 - 4,
        s: 6 + Math.random() * 7,
        c: PALETTE[Math.floor(Math.random() * PALETTE.length)],
        r: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 0.4,
      });
    }
    if (!cfRunning) { cfRunning = true; requestAnimationFrame(confettiStep); }
  }

  function confettiStep() {
    cctx.clearRect(0, 0, cc.width, cc.height);
    parts = parts.filter((p) => p.y < cc.height + 30);
    parts.forEach((p) => {
      p.vy += 0.35;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      cctx.save();
      cctx.translate(p.x, p.y);
      cctx.rotate(p.r);
      cctx.fillStyle = p.c;
      cctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      cctx.restore();
    });
    if (parts.length) requestAnimationFrame(confettiStep);
    else { cfRunning = false; cctx.clearRect(0, 0, cc.width, cc.height); }
  }

  /* ------------------------------------------------------------------ */
  /*  Rotation                                                          */
  /* ------------------------------------------------------------------ */
  const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);

  function setSpinning(v) {
    spinning = v;
    panel.classList.toggle('locked', v);
    if (v) panel.setAttribute('inert', ''); else panel.removeAttribute('inert');
    updateSpinBtn();
  }

  function updateSpinBtn() {
    spinBtn.disabled = spinning || totalWeight() <= 0;
    spinBtn.title = totalWeight() <= 0 ? 'Donne un poids supérieur à 0 à au moins une récompense' : '';
  }

  function flickPointer() {
    if (reduceMotion || !pointer.animate) return;
    pointer.animate(
      [{ transform: 'translateX(-50%) rotate(24deg)' }, { transform: 'translateX(-50%) rotate(0deg)' }],
      { duration: 110, easing: 'ease-out' }
    );
  }

  function spin() {
    if (spinning) return;
    ensureAudio();
    const items = state.items;
    const idx = pickIndex(items);           // 1) le gagnant est décidé ici, par tirage pondéré
    if (idx < 0) return;

    const geo = geometry();                 // 2) on calcule l'angle d'arrêt dans SON secteur
    const g = geo[idx];
    const target = g.start + (g.end - g.start) * (0.12 + 0.76 * rand());
    const desired = mod(-Math.PI / 2 - target, TAU);
    const delta = mod(desired - mod(rot, TAU), TAU);
    const spins = 5 + Math.floor(rand() * 3);

    const from = rot;
    const to = rot + spins * TAU + delta;
    const dur = state.duration * 1000;
    let lastSeg = segmentAt(geo, rot);
    const winner = items[idx];
    const winnerPct = (winner.weight / totalWeight()) * 100;

    setSpinning(true);
    resultEl.innerHTML = 'La roue tourne…';
    whooshSound();

    const t0 = performance.now();
    function frame(now) {
      const t = Math.min(1, (now - t0) / dur);
      rot = from + (to - from) * easeOutQuart(t);
      const seg = segmentAt(geo, rot);
      if (seg !== lastSeg) { lastSeg = seg; tickSound(); flickPointer(); }
      draw();
      if (t < 1) { requestAnimationFrame(frame); return; }
      rot = mod(to, TAU);
      finish(idx, winner, winnerPct);
    }
    requestAnimationFrame(frame);
  }

  function finish(idx, winner, pct) {
    setSpinning(false);
    showResult(winner, pct);
    addHistory(winner);
    fanfareSound();
    confetti(pct < 5 ? 260 : 150);

    if (state.removeWinner && state.items.length > 2) {
      state.items.splice(idx, 1);
      resultEl.insertAdjacentHTML('beforeend', '<br><small>Ce lot a été retiré de la roue.</small>');
      buildList();
    } else {
      draw();
    }
  }

  function showResult(winner, pct) {
    resultEl.textContent = '';
    const top = document.createElement('span');
    top.textContent = '🎉 Résultat';
    const win = document.createElement('span');
    win.className = 'win';
    win.textContent = winner.name.trim() || '(sans nom)';
    win.style.color = winner.color;
    win.style.textShadow = '0 1px 6px rgba(0,0,0,0.5)';
    const small = document.createElement('small');
    small.textContent = `${fmt(pct)} de chances de tomber dessus`;
    resultEl.append(top, win, small);
    resultEl.classList.remove('pop');
    void resultEl.offsetWidth;
    resultEl.classList.add('pop');
  }

  function addHistory(winner) {
    history.unshift({ name: winner.name.trim() || '(sans nom)', color: winner.color, time: new Date() });
    if (history.length > 8) history.pop();
    historyEl.textContent = '';
    history.forEach((h) => {
      const li = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = h.color;
      const name = document.createElement('span');
      name.textContent = h.name;
      const time = document.createElement('time');
      time.textContent = h.time.toLocaleTimeString('fr-FR');
      li.append(dot, name, time);
      historyEl.append(li);
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Liste des récompenses                                             */
  /* ------------------------------------------------------------------ */
  function buildList() {
    listEl.textContent = '';
    state.items.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'row';
      row.dataset.id = it.id;

      const color = document.createElement('input');
      color.type = 'color';
      color.value = it.color;
      color.setAttribute('aria-label', 'Couleur');
      color.addEventListener('input', () => { it.color = color.value; refresh(); });

      const name = document.createElement('input');
      name.type = 'text';
      name.value = it.name;
      name.maxLength = 120;
      name.placeholder = 'Nom du lot';
      name.setAttribute('aria-label', 'Nom de la récompense');
      name.addEventListener('input', () => { it.name = name.value; refresh(); });

      const w = document.createElement('input');
      w.type = 'number';
      w.min = '0';
      w.step = '0.1';
      w.value = String(it.weight);
      w.setAttribute('aria-label', 'Poids en pourcentage');
      w.addEventListener('input', () => {
        const v = parseFloat(String(w.value).replace(',', '.'));
        it.weight = Number.isFinite(v) && v > 0 ? v : 0;
        refresh();
      });

      const eff = document.createElement('span');
      eff.className = 'eff';

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'del';
      del.textContent = '✕';
      del.title = 'Supprimer';
      del.setAttribute('aria-label', 'Supprimer cette récompense');
      del.disabled = state.items.length <= 2;
      del.addEventListener('click', () => {
        if (state.items.length <= 2) return;
        state.items = state.items.filter((x) => x.id !== it.id);
        buildList();
      });

      row.append(color, name, w, eff, del);
      listEl.append(row);
    });
    refresh();
  }

  function refresh() {
    const total = totalWeight();
    listEl.querySelectorAll('.row').forEach((row) => {
      const it = state.items.find((x) => x.id === row.dataset.id);
      if (!it) return;
      row.querySelector('.eff').textContent = total > 0 ? '→ ' + fmt((it.weight / total) * 100) : '→ 0 %';
    });

    const ok = Math.abs(total - 100) < 0.005;
    totalEl.className = 'total ' + (ok ? 'ok' : 'warn');
    totalEl.textContent = '';
    totalEl.append(`Total des poids : ${fmt(total)}`);
    if (!ok) {
      const s = document.createElement('small');
      s.textContent = total > 0
        ? ' — pas 100 %, les chances réelles sont recalculées (colonne « → »).'
        : ' — ajoute au moins un poids supérieur à 0.';
      totalEl.append(s);
    }

    updateSpinBtn();
    draw();
    save();
  }

  function equalize() {
    const n = state.items.length;
    const each = round2(100 / n);
    state.items.forEach((it) => { it.weight = each; });
    state.items[0].weight = round2(Math.max(0, each + (100 - each * n)));
    buildList();
  }

  function normalize() {
    const total = totalWeight();
    if (total <= 0) { equalize(); return; }
    state.items.forEach((it) => { it.weight = round2((Math.max(0, it.weight) * 100) / total); });
    const diff = round2(100 - state.items.reduce((s, it) => s + it.weight, 0));
    if (diff !== 0) {
      const big = state.items.reduce((m, it) => (it.weight > m.weight ? it : m), state.items[0]);
      big.weight = round2(Math.max(0, big.weight + diff));
    }
    buildList();
  }

  /* ------------------------------------------------------------------ */
  /*  Test des probabilités                                             */
  /* ------------------------------------------------------------------ */
  function simulate() {
    const N = 10000;
    const items = state.items;
    const total = totalWeight();
    const out = $('#simResult');
    out.textContent = '';
    if (total <= 0) { out.textContent = 'Aucun poids supérieur à 0.'; return; }

    const counts = new Array(items.length).fill(0);
    for (let i = 0; i < N; i++) counts[pickIndex(items)]++;

    items.forEach((it, i) => {
      const expected = (it.weight / total) * 100;
      const observed = (counts[i] / N) * 100;

      const row = document.createElement('div');
      row.className = 'sim-row';
      const name = document.createElement('span');
      name.textContent = it.name.trim() || '(sans nom)';
      const nums = document.createElement('span');
      nums.className = 'nums';
      const b = document.createElement('b');
      b.textContent = fmt(observed);
      nums.append(b, ` obtenu · ${fmt(expected)} attendu`);
      const bar = document.createElement('div');
      bar.className = 'bar';
      const fill = document.createElement('i');
      fill.style.width = Math.min(100, observed) + '%';
      fill.style.background = it.color;
      const mark = document.createElement('u');
      mark.style.left = `calc(${Math.min(100, expected)}% - 1px)`;
      mark.title = 'Valeur attendue';
      bar.append(fill, mark);
      row.append(name, nums, bar);
      out.append(row);
    });

    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'Le trait blanc marque la probabilité attendue. Un petit écart est normal (hasard).';
    out.append(note);
  }

  /* ------------------------------------------------------------------ */
  /*  Options & événements                                              */
  /* ------------------------------------------------------------------ */
  function syncOptions() {
    document.querySelectorAll('input[name="mode"]').forEach((r) => { r.checked = r.value === state.mode; });
    $('#removeWinner').checked = state.removeWinner;
    $('#duration').value = String(state.duration);
    $('#durVal').textContent = String(state.duration);
    soundBtn.textContent = state.sound ? '🔊 Son activé' : '🔇 Son coupé';
    soundBtn.setAttribute('aria-pressed', String(state.sound));
  }

  document.querySelectorAll('input[name="mode"]').forEach((r) => {
    r.addEventListener('change', () => { if (r.checked) { state.mode = r.value; refresh(); } });
  });
  $('#removeWinner').addEventListener('change', (e) => { state.removeWinner = e.target.checked; save(); });
  $('#duration').addEventListener('input', (e) => {
    state.duration = Number(e.target.value);
    $('#durVal').textContent = String(state.duration);
    save();
  });
  soundBtn.addEventListener('click', () => {
    state.sound = !state.sound;
    if (state.sound) ensureAudio();
    syncOptions();
    save();
  });

  $('#addBtn').addEventListener('click', () => {
    state.items.push({
      id: newId(),
      name: 'Nouveau lot',
      weight: 10,
      color: PALETTE[state.items.length % PALETTE.length],
    });
    buildList();
    const rows = listEl.querySelectorAll('.row');
    const last = rows[rows.length - 1];
    if (last) { last.scrollIntoView({ block: 'nearest' }); const t = last.querySelector('input[type="text"]'); t.focus(); t.select(); }
  });
  $('#equalBtn').addEventListener('click', equalize);
  $('#normBtn').addEventListener('click', normalize);
  $('#simBtn').addEventListener('click', simulate);
  $('#resetBtn').addEventListener('click', () => {
    if (!confirm('Réinitialiser la roue avec les réglages par défaut ?')) return;
    state = defaults();
    rot = 0;
    $('#simResult').textContent = '';
    syncOptions();
    buildList();
  });
  spinBtn.addEventListener('click', spin);
  window.addEventListener('resize', draw);

  /* ------------------------------------------------------------------ */
  /*  Démarrage                                                         */
  /* ------------------------------------------------------------------ */
  syncOptions();
  buildList();
  window.addEventListener('load', draw);
})();
