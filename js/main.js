/**
 * NEON STACK — Controlador principal
 * Une motor, renderizado, audio, entrada y almacenamiento; gestiona pantallas,
 * menú de opciones, récords, cuenta atrás, pausa y fin de partida.
 */
(function (NS) {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const settings = NS.Storage.loadSettings();
  const audio = NS.Audio;
  const engine = new NS.Engine();
  const renderer = new NS.Renderer(engine, settings);
  const background = new NS.Background($('#bg-canvas'));
  background.setEnabled(settings.animatedBg);
  audio.setVolumes(settings.musicVolume, settings.sfxVolume);

  const app = {
    screen: 'menu',
    mode: 'marathon',
    phase: 'idle',      // idle | countdown | playing | paused | over
  };

  // ======================================================================
  // Utilidades de formato
  // ======================================================================
  function fmtTime(ms) {
    ms = Math.max(0, ms);
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }
  const fmtNum = (n) => Math.round(n).toLocaleString('es-ES');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (ts) => new Date(ts).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' });

  // ======================================================================
  // Navegación entre pantallas
  // ======================================================================
  function show(name) {
    const prev = $(`#screen-${app.screen}`);
    const next = $(`#screen-${name}`);
    if (!next || prev === next) return;
    prev.classList.remove('screen--active');
    next.classList.add('screen--active');
    app.screen = name;
    document.body.classList.toggle('in-game', name === 'game');
    if (name === 'menu') $('#menu-best').textContent = fmtNum(NS.Storage.bestMarathon());
    if (name === 'scores') renderScores(currentTab);
    const focusable = next.querySelector('.btn--primary, .mode-card, .btn-back');
    if (focusable && name !== 'game') setTimeout(() => focusable.focus({ preventScroll: true }), 50);
  }

  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { audio.sfx('ui'); show(nav.dataset.nav); }
    const mode = e.target.closest('[data-mode]');
    if (mode) { audio.sfx('go'); startGame(mode.dataset.mode); }
  });

  // Sonido suave al pasar por botones
  document.addEventListener('pointerover', (e) => {
    const b = e.target.closest('.btn, .mode-card, .tab, .btn-back');
    if (b && !b.contains(e.relatedTarget) && e.pointerType === 'mouse') audio.sfx('hover');
  });

  // El audio solo puede iniciarse tras una interacción del usuario
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);

  // Esc en menús → volver
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && app.screen !== 'game' && app.screen !== 'menu') {
      audio.sfx('ui');
      show('menu');
    }
  });

  // ======================================================================
  // Opciones
  // ======================================================================
  const form = $('#options-form');

  function formatOutput(key) {
    const out = form.querySelector(`output[data-for="${key}"]`);
    if (!out) return;
    const v = settings[key];
    const f = out.dataset.format;
    out.textContent = f === 'pct' ? Math.round(v * 100) + '%' : f === 'ms' ? v + ' ms' : v;
  }

  function syncForm() {
    form.querySelectorAll('[data-setting]').forEach((el) => {
      const key = el.dataset.setting;
      const v = settings[key];
      if (el.type === 'checkbox') el.checked = v;
      else if (el.type === 'radio') el.checked = el.value === v;
      else if (el.type === 'range') el.value = el.dataset.scale ? v * +el.dataset.scale : v;
      else el.value = v;
      formatOutput(key);
    });
  }

  function applySetting(key) {
    switch (key) {
      case 'musicVolume': case 'sfxVolume': audio.setVolumes(settings.musicVolume, settings.sfxVolume); break;
      case 'blockStyle': renderer.sprites = {}; break;
      case 'animatedBg': background.setEnabled(settings.animatedBg); break;
    }
  }

  form.addEventListener('input', (e) => {
    const el = e.target;
    const key = el.dataset.setting;
    if (!key) return;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'range') v = el.dataset.scale ? +el.value / +el.dataset.scale : +el.value;
    else if (el.type === 'radio') v = el.value;
    else v = el.value.toUpperCase().replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 12);
    settings[key] = v;
    if (el.type === 'text' && el.value !== v) el.value = v;
    formatOutput(key);
    applySetting(key);
    NS.Storage.saveSettings(settings);
  });
  form.addEventListener('change', (e) => {
    const el = e.target;
    if (el.type === 'checkbox' || el.type === 'radio') audio.sfx('ui');
    if (el.dataset.setting === 'sfxVolume') audio.sfx('rotate');
    if (el.dataset.setting === 'playerName' && !settings.playerName) {
      settings.playerName = NS.Storage.DEFAULTS.playerName;
      el.value = settings.playerName;
      NS.Storage.saveSettings(settings);
    }
  });

  $('#btn-reset-options').addEventListener('click', () => {
    const name = settings.playerName;
    Object.assign(settings, NS.Storage.DEFAULTS, { playerName: name });
    NS.Storage.saveSettings(settings);
    syncForm();
    Object.keys(settings).forEach(applySetting);
    audio.sfx('ui');
  });

  // ======================================================================
  // Récords
  // ======================================================================
  let currentTab = 'marathon';
  const COLUMNS = {
    marathon: [['Jugador', (e) => esc(e.name)], ['Puntos', (e) => fmtNum(e.score)], ['Nivel', (e) => e.level], ['Líneas', (e) => e.lines], ['Fecha', (e) => fmtDate(e.date)]],
    sprint: [['Jugador', (e) => esc(e.name)], ['Tiempo', (e) => fmtTime(e.time)], ['Piezas', (e) => e.pieces], ['PPS', (e) => (e.pieces / (e.time / 1000)).toFixed(2)], ['Fecha', (e) => fmtDate(e.date)]],
    ultra: [['Jugador', (e) => esc(e.name)], ['Puntos', (e) => fmtNum(e.score)], ['Líneas', (e) => e.lines], ['Tetras', (e) => e.tetras ?? 0], ['Fecha', (e) => fmtDate(e.date)]],
  };

  function renderScores(mode) {
    currentTab = mode;
    $$('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.tab === mode));
    const cols = COLUMNS[mode];
    $('#scores-head').innerHTML = `<tr><th>#</th>${cols.map((c) => `<th>${c[0]}</th>`).join('')}</tr>`;
    const list = NS.Storage.scores(mode);
    if (!list.length) {
      $('#scores-body').innerHTML = `<tr class="empty"><td colspan="${cols.length + 1}">Aún no hay récords. ¡Juega una partida!</td></tr>`;
      return;
    }
    $('#scores-body').innerHTML = list.map((e, i) =>
      `<tr class="${i < 3 ? 'top top--' + (i + 1) : ''}"><td><span class="rank">${i + 1}</span></td>${cols.map((c) => `<td>${c[1](e)}</td>`).join('')}</tr>`
    ).join('');
  }

  $$('.tab').forEach((t) => t.addEventListener('click', () => { audio.sfx('ui'); renderScores(t.dataset.tab); }));
  $('#btn-clear-scores').addEventListener('click', () => {
    if (confirm('¿Seguro que quieres borrar todos los récords?')) {
      NS.Storage.clearScores();
      renderScores(currentTab);
      $('#menu-best').textContent = '0';
    }
  });

  // ======================================================================
  // Partida
  // ======================================================================
  const overlays = {
    countdown: $('#overlay-countdown'),
    pause: $('#overlay-pause'),
    over: $('#overlay-over'),
  };
  function overlay(name) {
    Object.entries(overlays).forEach(([k, el]) => el.classList.toggle('is-visible', k === name));
  }

  let countdownTimers = [];
  let overTimer = null;

  function startGame(mode) {
    // Quita el foco del botón pulsado para que Espacio/Enter no lo vuelvan a activar
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    app.mode = mode;
    show('game');
    countdownTimers.forEach(clearTimeout);
    clearTimeout(overTimer);
    audio.stopMusic();
    renderer.clearEffects();
    input.releaseAll();
    engine.reset(mode, { startLevel: settings.startLevel });
    audio.setTempo(engine.level);

    $('#mode-tag').textContent = NS.MODES[mode].name;
    $('#mode-tag').dataset.mode = mode;
    $('#hud-goal-label').textContent = mode === 'sprint' ? 'Restantes' : mode === 'ultra' ? 'Restante' : 'Próx. nivel';
    updateHUD(true);

    requestAnimationFrame(() => renderer.resize());

    // Cuenta atrás
    app.phase = 'countdown';
    overlay('countdown');
    const txt = $('#countdown-text');
    const steps = ['3', '2', '1', '¡YA!'];
    steps.forEach((s, i) => {
      countdownTimers.push(setTimeout(() => {
        txt.textContent = s;
        txt.classList.remove('pop');
        void txt.offsetWidth;   // reinicia la animación CSS
        txt.classList.add('pop');
        audio.sfx(i < 3 ? 'count' : 'go');
      }, i * 650));
    });
    countdownTimers.push(setTimeout(() => {
      overlay(null);
      app.phase = 'playing';
      engine.start();
      audio.startMusic();
    }, steps.length * 650 - 150));
  }

  function pauseGame() {
    if (app.phase === 'playing') {
      app.phase = 'paused';
      input.releaseAll();
      overlay('pause');
      audio.sfx('pause');
      audio.pauseMusic();
      setTimeout(() => $('#btn-resume').focus({ preventScroll: true }), 30);
    } else if (app.phase === 'paused') {
      resumeGame();
    }
  }
  function resumeGame() {
    if (app.phase !== 'paused') return;
    app.phase = 'playing';
    overlay(null);
    audio.sfx('ui');
    audio.resumeMusic();
  }
  function quitGame() {
    countdownTimers.forEach(clearTimeout);
    clearTimeout(overTimer);
    app.phase = 'idle';
    audio.stopMusic();
    overlay(null);
    show('menu');
  }

  $('#btn-pause').addEventListener('click', pauseGame);
  $('#btn-resume').addEventListener('click', resumeGame);
  $('#btn-restart').addEventListener('click', () => startGame(app.mode));
  $('#btn-quit').addEventListener('click', quitGame);
  $('#btn-retry').addEventListener('click', () => startGame(app.mode));
  $('#btn-over-menu').addEventListener('click', quitGame);

  // Pausa automática al cambiar de pestaña
  document.addEventListener('visibilitychange', () => { if (document.hidden && app.phase === 'playing') pauseGame(); });

  // Esc dentro del overlay de pausa
  window.addEventListener('keydown', (e) => {
    if (app.screen !== 'game') return;
    if (app.phase === 'countdown' && ['Space', 'Enter', 'ArrowUp', 'ArrowDown'].includes(e.code)) { e.preventDefault(); return; }
    if (app.phase === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) { e.preventDefault(); resumeGame(); }
    else if (app.phase === 'over' && e.code === 'Enter' && document.activeElement === document.body) startGame(app.mode);
  });

  // ---------- Entrada ----------
  const input = new NS.Input({
    move: (dx) => engine.move(dx),
    rotate: (dir) => engine.rotate(dir),
    hard: () => engine.hardDrop(),
    hold: () => engine.hold(),
    soft: (on) => engine.setSoftDrop(on),
    pause: () => pauseGame(),
  }, {
    isActive: () => app.screen === 'game' && app.phase === 'playing',
    settings,
  });

  // ---------- Eventos del motor → sonido y efectos ----------
  let lastSoftSfx = 0;
  engine
    .on('move', () => audio.sfx('move'))
    .on('rotate', () => audio.sfx('rotate'))
    .on('hold', () => audio.sfx('hold'))
    .on('softStep', () => {
      const now = performance.now();
      if (now - lastSoftSfx > 45) { audio.sfx('soft'); lastSoftSfx = now; }
    })
    .on('hardDrop', ({ piece, from, dist }) => {
      audio.sfx('hard');
      renderer.dropTrail(piece, from);
      renderer.addShake(Math.min(10, 3 + dist * 0.4));
    })
    .on('lock', ({ cells }) => {
      audio.sfx('lock');
      renderer.flashLock(cells);
    })
    .on('clearStart', ({ rows }) => {
      renderer.burstRows(rows);
      renderer.addShake(rows.length * 3.5);
    })
    .on('clear', (info) => {
      if (info.lines === 4) audio.sfx('tetris');
      else if (info.tspin) audio.sfx('tspin');
      if (info.lines && info.lines < 4) audio.sfx('clear', info.lines);

      if (info.label) {
        const cls = info.lines === 4 ? 'popup--tetra' : info.tspin ? 'popup--tspin' : '';
        renderer.popup(info.label, cls, `+${fmtNum(info.points)}`);
      }
      if (info.b2b) setTimeout(() => renderer.popup('BACK-TO-BACK', 'popup--b2b'), 160);
      if (info.combo > 0) setTimeout(() => renderer.popup(`COMBO ×${info.combo}`, 'popup--combo'), 300);
      if (info.perfect) {
        setTimeout(() => renderer.popup('¡TABLERO LIMPIO!', 'popup--perfect', `+${fmtNum(3000 * engine.level)}`), 450);
        audio.sfx('win');
      }
      bumpStat('#hud-score');
      if (info.lines) bumpStat('#hud-lines');
    })
    .on('levelUp', (lvl) => {
      audio.sfx('levelup');
      audio.setTempo(lvl);
      renderer.popup(`NIVEL ${lvl}`, 'popup--level');
      bumpStat('#hud-level');
    })
    .on('over', (data) => onGameOver(data));

  function bumpStat(sel) {
    const el = $(sel);
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  // ---------- HUD ----------
  const hud = {
    score: $('#hud-score'), level: $('#hud-level'), lines: $('#hud-lines'),
    time: $('#hud-time'), goal: $('#hud-goal'),
  };
  let shownScore = 0;
  function updateHUD(force) {
    // La puntuación "cuenta" hacia su valor real para un efecto más vivo
    if (force) shownScore = engine.score;
    else shownScore += (engine.score - shownScore) * 0.2;
    if (Math.abs(engine.score - shownScore) < 1) shownScore = engine.score;
    hud.score.textContent = fmtNum(shownScore);
    hud.level.textContent = engine.level;
    hud.lines.textContent = engine.lines;
    const m = engine.mode;
    if (m.timeLimit) {
      const left = m.timeLimit - engine.elapsed;
      hud.time.textContent = fmtTime(engine.elapsed);
      hud.goal.textContent = fmtTime(left).slice(0, 5);
      hud.goal.parentElement.classList.toggle('is-urgent', left < 10000 && engine.state !== 'ready');
    } else {
      hud.time.textContent = fmtTime(engine.elapsed);
      if (m.goalLines) hud.goal.textContent = Math.max(0, m.goalLines - engine.lines);
      else hud.goal.textContent = Math.max(0, Math.max(engine.startLevel, engine.level) * 10 - engine.lines);
      hud.goal.parentElement.classList.remove('is-urgent');
    }
  }

  // ---------- Fin de partida ----------
  function onGameOver({ reason, completed }) {
    app.phase = 'over';
    input.releaseAll();
    audio.stopMusic();
    const mode = app.mode;
    const win = completed;
    audio.sfx(win ? 'win' : 'gameover');
    if (!win) renderer.addShake(12);

    const entry = {
      name: settings.playerName || 'JUGADOR',
      score: engine.score,
      lines: engine.lines,
      level: engine.level,
      time: engine.elapsed,
      pieces: engine.stats.pieces,
      tetras: engine.stats.tetras,
      completed,
      date: Date.now(),
    };
    let rank = -1;
    if (NS.MODES[mode].saves(entry)) rank = NS.Storage.addScore(mode, entry);

    const titles = {
      marathon: 'Fin de la partida',
      sprint: win ? '¡Sprint completado!' : 'Fin de la partida',
      ultra: win ? '¡Tiempo!' : 'Fin de la partida',
    };
    $('#over-title').textContent = titles[mode];

    const badge = $('#over-badge');
    badge.className = 'over-badge';
    if (rank === 0) { badge.textContent = '★ ¡Nuevo récord! ★'; badge.classList.add('is-record'); }
    else if (rank > 0) { badge.textContent = `Puesto #${rank + 1} en récords`; badge.classList.add('is-rank'); }
    else if (mode === 'sprint' && !win) { badge.textContent = `Te faltaron ${40 - engine.lines} líneas`; }
    else badge.textContent = '';

    if (mode === 'sprint' && win) {
      $('#over-main-label').textContent = 'Tiempo';
      $('#over-main').textContent = fmtTime(engine.elapsed);
    } else {
      $('#over-main-label').textContent = 'Puntuación';
      $('#over-main').textContent = fmtNum(engine.score);
    }

    const secs = Math.max(engine.elapsed / 1000, 0.001);
    const st = engine.stats;
    const rows = [
      ['Líneas', engine.lines],
      ['Nivel', engine.level],
      ['Tiempo', fmtTime(engine.elapsed)],
      ['Piezas', st.pieces],
      ['Piezas/seg', (st.pieces / secs).toFixed(2)],
      ['Tetras', st.tetras],
      ['T-Spins', st.tspins],
      ['Combo máx.', Math.max(0, st.maxCombo)],
    ];
    $('#over-stats').innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join('');

    overTimer = setTimeout(() => {
      overlay('over');
      setTimeout(() => $('#btn-retry').focus({ preventScroll: true }), 50);
    }, win ? 500 : 900);
  }

  // ======================================================================
  // Bucle principal
  // ======================================================================
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(100, now - last);
    last = now;
    if (app.screen === 'game') {
      if (app.phase === 'playing') {
        input.update(dt);
        engine.update(dt);
      }
      renderer.render(app.phase === 'paused' ? 0 : dt);
      updateHUD(false);
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', () => { if (app.screen === 'game') renderer.resize(); });

  // ======================================================================
  // Inicio
  // ======================================================================
  syncForm();
  $('#menu-best').textContent = fmtNum(NS.Storage.bestMarathon());
  requestAnimationFrame(loop);

  // Expuesto para depuración desde la consola
  NS.app = { app, engine, renderer, settings, startGame };
})(window.NS);
