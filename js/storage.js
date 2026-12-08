/**
 * NEON STACK — Persistencia (localStorage)
 * Ajustes del jugador y tablas de récords por modo. Tolerante a fallos
 * (modo privado, almacenamiento bloqueado…): si falla, el juego sigue funcionando en memoria.
 */
(function (NS) {
  'use strict';

  const KEY_SETTINGS = 'neonstack.settings.v1';
  const KEY_SCORES = 'neonstack.scores.v1';
  const MAX_ENTRIES = 10;

  const DEFAULTS = Object.freeze({
    playerName: 'JUGADOR',
    musicVolume: 0.5,
    sfxVolume: 0.7,
    startLevel: 1,
    ghost: true,
    blockStyle: 'neon',
    grid: true,
    particles: true,
    shake: true,
    animatedBg: true,
    das: 160,
    arr: 30,
  });

  const memory = {};

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); }
    catch (_) { return memory[key] ?? null; }
  }
  function write(key, value) {
    memory[key] = value;
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* sin almacenamiento */ }
  }

  const Storage = {
    DEFAULTS,

    loadSettings() {
      const saved = read(KEY_SETTINGS) || {};
      const out = { ...DEFAULTS };
      for (const k of Object.keys(DEFAULTS)) {
        if (saved[k] !== undefined && typeof saved[k] === typeof DEFAULTS[k]) out[k] = saved[k];
      }
      return out;
    },
    saveSettings(settings) { write(KEY_SETTINGS, settings); },

    allScores() {
      const s = read(KEY_SCORES) || {};
      return { marathon: s.marathon || [], sprint: s.sprint || [], ultra: s.ultra || [] };
    },
    scores(mode) { return this.allScores()[mode] || []; },

    /** Añade una entrada y devuelve su posición (0-based) o -1 si no entra en el top */
    addScore(mode, entry) {
      const all = this.allScores();
      const list = all[mode];
      const cfg = NS.MODES[mode];
      entry.id = Date.now() + Math.random();
      list.push(entry);
      list.sort(cfg.compare);
      all[mode] = list.slice(0, MAX_ENTRIES);
      write(KEY_SCORES, all);
      return all[mode].findIndex((e) => e.id === entry.id);
    },

    clearScores() { write(KEY_SCORES, {}); },

    bestMarathon() {
      const l = this.scores('marathon');
      return l.length ? l[0].score : 0;
    },
  };

  NS.Storage = Storage;
})(window.NS);
