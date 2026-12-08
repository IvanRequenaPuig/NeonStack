/**
 * NEON STACK — Entrada (teclado, botones táctiles y gestos)
 * Implementa DAS (Delayed Auto Shift) y ARR (Auto Repeat Rate) configurables,
 * como en los juegos competitivos de bloques.
 */
(function (NS) {
  'use strict';

  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowDown: 'soft', KeyS: 'soft',
    Space: 'hard',
    ArrowUp: 'cw', KeyX: 'cw', KeyE: 'cw',
    KeyZ: 'ccw', KeyQ: 'ccw', ControlLeft: 'ccw', ControlRight: 'ccw',
    KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold',
    Escape: 'pause', KeyP: 'pause',
  };

  class Input {
    /**
     * @param {object} actions  { move(dx)→bool, rotate(dir), hard(), hold(), soft(on), pause() }
     * @param {object} opts     { isActive()→bool, settings }
     */
    constructor(actions, opts) {
      this.a = actions;
      this.isActive = opts.isActive;
      this.settings = opts.settings;
      this.dirStack = [];      // direcciones mantenidas (la última tiene prioridad)
      this.dasTimer = 0;
      this.arrTimer = 0;
      this.softSources = new Set();

      window.addEventListener('keydown', (e) => this._keyDown(e));
      window.addEventListener('keyup', (e) => this._keyUp(e));
      window.addEventListener('blur', () => this.releaseAll());
      this._bindTouchButtons();
      this._bindGestures();
    }

    // ---------- Teclado ----------
    _keyDown(e) {
      const act = KEYMAP[e.code];
      if (!act || !this.isActive()) return;
      e.preventDefault();
      if (e.repeat) return;   // la repetición la gestionamos nosotros (DAS/ARR)
      this.press(act, 'key');
    }

    _keyUp(e) {
      const act = KEYMAP[e.code];
      if (!act) return;
      this.release(act, 'key');
    }

    // ---------- Acciones genéricas ----------
    press(act, src) {
      switch (act) {
        case 'left': case 'right': {
          const dx = act === 'left' ? -1 : 1;
          this.dirStack = this.dirStack.filter((d) => d !== dx);
          this.dirStack.push(dx);
          this.dasTimer = 0;
          this.arrTimer = 0;
          this.a.move(dx);
          break;
        }
        case 'soft': this.softSources.add(src); this.a.soft(true); break;
        case 'hard': this.a.hard(); break;
        case 'cw': this.a.rotate(1); break;
        case 'ccw': this.a.rotate(-1); break;
        case 'hold': this.a.hold(); break;
        case 'pause': this.a.pause(); break;
      }
    }

    release(act, src) {
      if (act === 'left' || act === 'right') {
        const dx = act === 'left' ? -1 : 1;
        this.dirStack = this.dirStack.filter((d) => d !== dx);
        this.dasTimer = 0;
        this.arrTimer = 0;
      } else if (act === 'soft') {
        this.softSources.delete(src);
        if (!this.softSources.size) this.a.soft(false);
      }
    }

    releaseAll() {
      this.dirStack = [];
      this.softSources.clear();
      this.a.soft(false);
    }

    /** Llamar en cada frame: gestiona la repetición automática horizontal */
    update(dt) {
      if (!this.dirStack.length || !this.isActive()) return;
      const dx = this.dirStack[this.dirStack.length - 1];
      const das = this.settings.das, arr = this.settings.arr;
      this.dasTimer += dt;
      if (this.dasTimer < das) return;
      if (arr <= 0) {
        while (this.a.move(dx)) { /* desplaza hasta la pared */ }
        return;
      }
      this.arrTimer += dt;
      while (this.arrTimer >= arr) {
        this.arrTimer -= arr;
        if (!this.a.move(dx)) { this.arrTimer = 0; break; }
      }
    }

    // ---------- Botones táctiles ----------
    _bindTouchButtons() {
      document.querySelectorAll('#touch-controls .tbtn').forEach((btn) => {
        const act = btn.dataset.action;
        const down = (e) => {
          e.preventDefault();
          if (!this.isActive() && act !== 'pause') return;
          btn.classList.add('is-down');
          if (navigator.vibrate) navigator.vibrate(8);
          this.press(act, 'touch');
        };
        const up = (e) => {
          e.preventDefault();
          btn.classList.remove('is-down');
          this.release(act, 'touch');
        };
        btn.addEventListener('pointerdown', down);
        btn.addEventListener('pointerup', up);
        btn.addEventListener('pointercancel', up);
        btn.addEventListener('pointerleave', up);
        btn.addEventListener('contextmenu', (e) => e.preventDefault());
      });
    }

    // ---------- Gestos sobre el tablero (móvil) ----------
    _bindGestures() {
      const el = document.getElementById('board-canvas');
      let start = null;
      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' || !this.isActive()) return;
        start = { x: e.clientX, y: e.clientY, t: performance.now(), lastX: e.clientX, moved: false };
      });
      el.addEventListener('pointermove', (e) => {
        if (!start || !this.isActive()) return;
        const cell = el.clientWidth / NS.CONFIG.COLS;
        const dx = e.clientX - start.lastX;
        if (Math.abs(dx) >= cell) {
          const steps = Math.trunc(dx / cell);
          for (let i = 0; i < Math.abs(steps); i++) this.a.move(Math.sign(steps));
          start.lastX += steps * cell;
          start.moved = true;
        }
      });
      el.addEventListener('pointerup', (e) => {
        if (!start || !this.isActive()) { start = null; return; }
        const dy = e.clientY - start.y;
        const dt = performance.now() - start.t;
        if (dy > 60 && dt < 300 && !start.moved) this.a.hard();
        else if (!start.moved && Math.abs(dy) < 12 && dt < 250) this.a.rotate(1);
        start = null;
      });
      el.addEventListener('pointercancel', () => { start = null; });
    }
  }

  NS.Input = Input;
})(window.NS);
