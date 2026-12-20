(() => {
  'use strict';

  /* =====================================================================
   *  Roue de la chance — récompenses FIXES
   *  - Le gagnant est TIRÉ AU SORT D'ABORD (tirage pondéré, crypto.getRandomValues),
   *    puis la roue est animée pour s'arrêter exactement sur ce gagnant.
   *    L'animation n'influence donc jamais les probabilités.
   * ===================================================================== */

  const TAU = Math.PI * 2;
  const PALETTE = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#9b5de5', '#f15bb5',
                   '#fb8500', '#00bbf9', '#8ac926', '#ff595e', '#6a4c93', '#1982c4'];

  /* ---- RÉCOMPENSES (nom, probabilité en %) --------------------------------
   * Pour les changer, il faut modifier ce tableau dans le code (le total doit faire 100).
   * Aucune modification n'est possible depuis la page. */
  const REWARDS = Object.freeze([
    ['5 Menus Offerts', 20],
    ['10 Menus Offerts', 17],
    ['Second Tour de Roue', 15],
    ["Pack Fêtes de fin d'année (1 produit de chaque sur la carte)", 13],
    ["Pass « Invité d'honneur » (1 menu offert en venant accompagné, sur présentation du pass pendant 1 mois)", 11],
    ['3 Bons Cadeaux à offrir à ses proches (5 Menus Offerts)', 9],
    ['Pass Réduction de 10 % valable 1 semaine', 7],
    ['Peluche Édition Limitée', 5],
    ['2ème participation à la loterie', 3],
  ].map(([name, weight], i) => Object.freeze({ name, weight, color: PALETTE[i % PALETTE.length] })));

  const DURATION = 6000;          // durée d'un tour (ms)
  const MODE = 'proportional';    // 'proportional' : parts proportionnelles aux chances | 'equal' : parts égales

  const TOTAL = REWARDS.reduce((s, r) => s + r.weight, 0);

  const $ = (s) => document.querySelector(s);
  const mod = (a, n) => ((a % n) + n) % n;
  const fmt = (x) => Number(x.toFixed(2)).toLocaleString('fr-FR') + ' %';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Nombre aléatoire uniforme dans [0, 1) — source cryptographique. */
  function rand() {
    const b = new Uint32Array(1);
    crypto.getRandomValues(b);
    return b[0] / 4294967296;
  }

  /* ------------------------------------------------------------------ */
  /*  Probabilités                                                      */
  /* ------------------------------------------------------------------ */

  /** Tirage pondéré : P(i) = poids_i / somme des poids. */
  function pickIndex() {
    const r = rand() * TOTAL;
    let acc = 0;
    for (let i = 0; i < REWARDS.length; i++) {
      acc += REWARDS[i].weight;
      if (r < acc) return i;
    }
    return REWARDS.length - 1; // sécurité contre les arrondis flottants
  }

  /** Secteurs angulaires de chaque lot (radians, repère de la roue). */
  const GEO = (() => {
    let a = 0;
    return REWARDS.map((r) => {
      const span = MODE === 'proportional' ? (r.weight / TOTAL) * TAU : TAU / REWARDS.length;
      const g = { start: a, end: a + span };
      a += span;
      return g;
    });
  })();

  /** Indice du secteur situé sous le pointeur (en haut) pour une rotation donnée. */
  function segmentAt(r) {
    const a = mod(-Math.PI / 2 - r, TAU);
    for (let i = 0; i < GEO.length; i++) if (a >= GEO[i].start && a < GEO[i].end) return i;
    return GEO.length - 1;
  }

  /* ------------------------------------------------------------------ */
  /*  DOM / état                                                        */
  /* ------------------------------------------------------------------ */
  const wrap = $('#wheelWrap');
  const canvas = $('#wheel');
  const ctx = canvas.getContext('2d');
  const pointer = $('#pointer');
  const spinBtn = $('#spinBtn');
  const resultEl = $('#result');
  const historyEl = $('#history');
  const soundBtn = $('#soundBtn');

  let rot = 0;
  let spinning = false;
  let soundOn = true;
  const history = [];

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
    REWARDS.forEach((it, i) => {
      const g = GEO[i];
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

    // Libellés (sur plusieurs lignes si besoin)
    REWARDS.forEach((it, i) => {
      const g = GEO[i];
      const span = g.end - g.start;
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(rot + (g.start + g.end) / 2);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textColorFor(it.color);
      const maxW = R * 0.64;
      const avail = Math.max(10, span * R * 0.62);   // hauteur disponible dans la part
      let fs = Math.max(9, Math.min(20, size * 0.036));
      let lines;
      for (;;) {
        ctx.font = `700 ${fs}px system-ui, "Segoe UI", sans-serif`;
        lines = wrapText(it.name, maxW);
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
  const canPlay = () => soundOn && actx;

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

    const idx = pickIndex();                // 1) le gagnant est décidé ici, par tirage pondéré
    const g = GEO[idx];                     // 2) on calcule l'angle d'arrêt dans SON secteur
    const target = g.start + (g.end - g.start) * (0.12 + 0.76 * rand());
    const desired = mod(-Math.PI / 2 - target, TAU);
    const delta = mod(desired - mod(rot, TAU), TAU);
    const spins = 5 + Math.floor(rand() * 3);

    const from = rot;
    const to = rot + spins * TAU + delta;
    let lastSeg = segmentAt(rot);
    const winner = REWARDS[idx];

    spinning = true;
    spinBtn.disabled = true;
    resultEl.textContent = 'La roue tourne…';
    whooshSound();

    const t0 = performance.now();
    function frame(now) {
      const t = Math.min(1, (now - t0) / DURATION);
      rot = from + (to - from) * easeOutQuart(t);
      const seg = segmentAt(rot);
      if (seg !== lastSeg) { lastSeg = seg; tickSound(); flickPointer(); }
      draw();
      if (t < 1) { requestAnimationFrame(frame); return; }
      rot = mod(to, TAU);
      finish(winner);
    }
    requestAnimationFrame(frame);
  }

  function finish(winner) {
    spinning = false;
    spinBtn.disabled = false;
    draw();
    const pct = (winner.weight / TOTAL) * 100;
    showResult(winner, pct);
    addHistory(winner);
    fanfareSound();
    confetti(pct < 5 ? 260 : 150);
  }

  function showResult(winner, pct) {
    resultEl.textContent = '';
    const top = document.createElement('span');
    top.textContent = '🎉 Résultat';
    const win = document.createElement('span');
    win.className = 'win';
    win.textContent = winner.name;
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
    history.unshift({ name: winner.name, color: winner.color, time: new Date() });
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
  /*  Test des probabilités (10 000 tirages)                            */
  /* ------------------------------------------------------------------ */
  function simulate() {
    const N = 10000;
    const out = $('#simResult');
    out.textContent = '';

    const counts = new Array(REWARDS.length).fill(0);
    for (let i = 0; i < N; i++) counts[pickIndex()]++;

    REWARDS.forEach((it, i) => {
      const expected = (it.weight / TOTAL) * 100;
      const observed = (counts[i] / N) * 100;

      const row = document.createElement('div');
      row.className = 'sim-row';
      const name = document.createElement('span');
      name.textContent = it.name;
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
  /*  Événements & démarrage                                            */
  /* ------------------------------------------------------------------ */
  soundBtn.addEventListener('click', () => {
    soundOn = !soundOn;
    if (soundOn) ensureAudio();
    soundBtn.textContent = soundOn ? '🔊 Son activé' : '🔇 Son coupé';
    soundBtn.setAttribute('aria-pressed', String(soundOn));
  });
  $('#simBtn').addEventListener('click', simulate);
  spinBtn.addEventListener('click', spin);
  window.addEventListener('resize', draw);
  window.addEventListener('load', draw);
  draw();
})();
