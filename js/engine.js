/**
 * NEON STACK — Motor de juego
 * Lógica pura, sin dependencias del DOM: tablero, piezas, rotación SRS con wall kicks,
 * generador 7-bag, reserva, retardo de fijación, detección de T-Spin, puntuación y modos.
 * Comunica lo que ocurre mediante eventos (on / emit) para que la capa visual reaccione.
 */
(function (NS) {
  'use strict';

  const { COLS, ROWS, HIDDEN, NEXT_COUNT, LOCK_DELAY, MAX_LOCK_RESETS, LINE_CLEAR_MS } = NS.CONFIG;

  const LINE_SCORES = [0, 100, 300, 500, 800];
  const TSPIN_SCORES = [400, 800, 1200, 1600];
  const MINI_SCORES = [100, 200, 400];
  const CLEAR_NAMES = ['', 'SIMPLE', 'DOBLE', 'TRIPLE', 'TETRA'];

  function rotateCW(m) {
    const n = m.length;
    return m.map((row, r) => row.map((_, c) => m[n - 1 - c][r]));
  }

  /** Genera las 4 orientaciones de cada pieza una sola vez */
  const ROTATIONS = {};
  for (const t of NS.PIECE_TYPES) {
    const r = [NS.PIECES[t].matrix];
    for (let i = 1; i < 4; i++) r.push(rotateCW(r[i - 1]));
    ROTATIONS[t] = r;
  }

  class Engine {
    constructor() {
      this.listeners = {};
    }

    on(evt, fn) { (this.listeners[evt] ||= []).push(fn); return this; }
    emit(evt, data) { (this.listeners[evt] || []).forEach((fn) => fn(data)); }

    /** Prepara una partida nueva */
    reset(mode, opts = {}) {
      this.mode = NS.MODES[mode];
      this.board = Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
      this.bag = [];
      this.queue = [];
      this.fillQueue();
      this.holdType = null;
      this.holdUsed = false;
      this.piece = null;

      this.startLevel = mode === 'marathon' ? (opts.startLevel || 1) : 1;
      this.level = this.startLevel;
      this.score = 0;
      this.lines = 0;
      this.combo = -1;
      this.b2b = -1;
      this.elapsed = 0;

      this.stats = { pieces: 0, tetras: 0, tspins: 0, maxCombo: 0, perfect: 0, singles: 0, doubles: 0, triples: 0 };

      this.state = 'ready';   // ready | playing | clearing | over
      this.completed = false;
      this.softDrop = false;
      this.gravityAcc = 0;
      this.lockTimer = 0;
      this.lockResets = 0;
      this.clearing = null;
    }

    start() {
      this.state = 'playing';
      this.spawn();
    }

    // ---------- Piezas ----------
    fillQueue() {
      while (this.queue.length < NEXT_COUNT + 1) {
        if (!this.bag.length) {
          this.bag = NS.PIECE_TYPES.slice();
          for (let i = this.bag.length - 1; i > 0; i--) {   // Fisher–Yates
            const j = (Math.random() * (i + 1)) | 0;
            [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
          }
        }
        this.queue.push(this.bag.pop());
      }
    }

    makePiece(type) {
      const n = ROTATIONS[type][0].length;
      return { type, rot: 0, matrix: ROTATIONS[type][0], x: Math.floor((COLS - n) / 2), y: 0, lowest: 0 };
    }

    spawn(type) {
      if (!type) {
        type = this.queue.shift();
        this.fillQueue();
      }
      const p = this.makePiece(type);
      if (this.collides(p.matrix, p.x, p.y)) return this.gameOver('blockout');
      // Como en las versiones modernas, la pieza baja una fila nada más aparecer si puede
      if (!this.collides(p.matrix, p.x, p.y + 1)) p.y++;
      p.lowest = p.y;
      this.piece = p;
      this.lastAction = null;
      this.lastKick = 0;
      this.lockTimer = 0;
      this.lockResets = 0;
      this.gravityAcc = 0;
      this.emit('spawn', p);
    }

    collides(matrix, x, y) {
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (!matrix[r][c]) continue;
          const bx = x + c, by = y + r;
          if (bx < 0 || bx >= COLS || by >= ROWS) return true;
          if (by >= 0 && this.board[by][bx]) return true;
        }
      }
      return false;
    }

    onGround() {
      const p = this.piece;
      return p && this.collides(p.matrix, p.x, p.y + 1);
    }

    ghostY() {
      const p = this.piece;
      let y = p.y;
      while (!this.collides(p.matrix, p.x, y + 1)) y++;
      return y;
    }

    /** Tras moverse/girar en el suelo se reinicia el retardo de fijación (con límite) */
    touchLock() {
      if (this.onGround() && this.lockResets < MAX_LOCK_RESETS) {
        this.lockTimer = 0;
        this.lockResets++;
      }
    }

    // ---------- Acciones del jugador ----------
    canAct() { return this.state === 'playing' && this.piece; }

    move(dx) {
      if (!this.canAct()) return false;
      const p = this.piece;
      if (this.collides(p.matrix, p.x + dx, p.y)) return false;
      p.x += dx;
      this.lastAction = 'move';
      this.touchLock();
      this.emit('move');
      return true;
    }

    rotate(dir) {
      if (!this.canAct()) return false;
      const p = this.piece;
      if (p.type === 'O') return false;
      const from = p.rot, to = (p.rot + (dir > 0 ? 1 : 3)) % 4;
      const matrix = ROTATIONS[p.type][to];
      const table = p.type === 'I' ? NS.KICKS.I : NS.KICKS.JLSTZ;
      const kicks = table[`${from}>${to}`];
      for (let i = 0; i < kicks.length; i++) {
        const [kx, ky] = kicks[i];
        if (!this.collides(matrix, p.x + kx, p.y - ky)) {
          p.x += kx;
          p.y -= ky;
          p.rot = to;
          p.matrix = matrix;
          this.lastAction = 'rotate';
          this.lastKick = i;
          if (p.y > p.lowest) { p.lowest = p.y; this.lockResets = 0; }
          this.touchLock();
          this.emit('rotate');
          return true;
        }
      }
      return false;
    }

    setSoftDrop(on) { this.softDrop = on; }

    hardDrop() {
      if (!this.canAct()) return;
      const p = this.piece;
      const startY = p.y;
      const gy = this.ghostY();
      const dist = gy - startY;
      if (dist > 0) this.lastAction = 'drop';
      p.y = gy;
      this.score += dist * 2;
      this.emit('hardDrop', { piece: { ...p }, from: startY, dist });
      this.lock();
    }

    hold() {
      if (!this.canAct() || this.holdUsed) return;
      const current = this.piece.type;
      const next = this.holdType;
      this.holdType = current;
      this.holdUsed = true;
      this.emit('hold');
      this.spawn(next || undefined);
    }

    // ---------- Bucle ----------
    gravityMs() { return NS.gravityFor(this.level); }

    update(dt) {
      if (this.state === 'over' || this.state === 'ready') return;
      this.elapsed += dt;

      if (this.mode.timeLimit && this.elapsed >= this.mode.timeLimit) {
        this.elapsed = this.mode.timeLimit;
        this.completed = true;
        return this.finish('timeup');
      }

      if (this.state === 'clearing') {
        this.clearing.t += dt;
        if (this.clearing.t >= LINE_CLEAR_MS) this.finishClear();
        return;
      }
      if (!this.piece) return;

      // Gravedad (la caída suave la multiplica por 20)
      let interval = this.gravityMs();
      if (this.softDrop) interval = Math.min(interval, Math.max(interval / 20, 16));
      this.gravityAcc += dt;
      while (this.gravityAcc >= interval) {
        this.gravityAcc -= interval;
        const p = this.piece;
        if (!this.collides(p.matrix, p.x, p.y + 1)) {
          p.y++;
          this.lastAction = 'fall';
          if (p.y > p.lowest) { p.lowest = p.y; this.lockResets = 0; }
          if (this.softDrop) { this.score += 1; this.emit('softStep'); }
        } else {
          this.gravityAcc = 0;
          break;
        }
      }

      // Retardo de fijación
      if (this.onGround()) {
        this.lockTimer += dt;
        if (this.lockTimer >= LOCK_DELAY || this.lockResets >= MAX_LOCK_RESETS && this.lockTimer >= LOCK_DELAY / 4) {
          this.lock();
        }
      } else {
        this.lockTimer = 0;
      }
    }

    // ---------- Fijación y líneas ----------
    detectTSpin() {
      const p = this.piece;
      if (p.type !== 'T' || this.lastAction !== 'rotate') return null;
      const corners = [[0, 0], [0, 2], [2, 2], [2, 0]];   // TL, TR, BR, BL
      const filled = corners.map(([r, c]) => {
        const by = p.y + r, bx = p.x + c;
        return bx < 0 || bx >= COLS || by >= ROWS || (by >= 0 && !!this.board[by][bx]);
      });
      const count = filled.filter(Boolean).length;
      if (count < 3) return null;
      // Esquinas "frontales" (hacia donde apunta la T)
      const front = [[0, 1], [1, 2], [2, 3], [3, 0]][p.rot];
      const frontFilled = filled[front[0]] && filled[front[1]];
      return frontFilled || this.lastKick === 4 ? 'full' : 'mini';
    }

    lock() {
      const p = this.piece;
      const tspin = this.detectTSpin();
      let above = true;
      const cells = [];
      for (let r = 0; r < p.matrix.length; r++) {
        for (let c = 0; c < p.matrix[r].length; c++) {
          if (!p.matrix[r][c]) continue;
          const by = p.y + r, bx = p.x + c;
          if (by >= 0) this.board[by][bx] = p.type;
          if (by >= HIDDEN) above = false;
          cells.push([bx, by]);
        }
      }
      this.stats.pieces++;
      this.piece = null;
      this.holdUsed = false;
      this.emit('lock', { type: p.type, cells });

      if (above) return this.gameOver('lockout');

      const rows = [];
      for (let r = 0; r < ROWS; r++) if (this.board[r].every(Boolean)) rows.push(r);

      this.scoreClear(rows.length, tspin);

      if (rows.length) {
        this.state = 'clearing';
        this.clearing = { rows, t: 0 };
        this.emit('clearStart', { rows });
      } else {
        this.spawn();
      }
    }

    scoreClear(n, tspin) {
      const lvl = this.level;
      let base = 0;
      let label = '';
      if (tspin === 'full') { base = TSPIN_SCORES[n]; label = 'T-SPIN' + (n ? ' ' + CLEAR_NAMES[n] : ''); }
      else if (tspin === 'mini') { base = MINI_SCORES[Math.min(n, 2)]; label = 'T-SPIN MINI' + (n ? ' ' + CLEAR_NAMES[n] : ''); }
      else { base = LINE_SCORES[n]; label = CLEAR_NAMES[n]; }

      if (!n && !tspin) { this.combo = -1; return; }

      const difficult = n > 0 && (n === 4 || !!tspin);
      let b2bActive = false;
      if (n > 0) {
        if (difficult) { this.b2b++; b2bActive = this.b2b > 0; }
        else this.b2b = -1;
      }

      let points = base * lvl;
      if (b2bActive) points = Math.floor(points * 1.5);

      if (n > 0) {
        this.combo++;
        if (this.combo > 0) points += 50 * this.combo * lvl;
        this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
      } else {
        this.combo = -1;
      }

      if (tspin) this.stats.tspins++;
      if (n === 4) this.stats.tetras++;
      if (n === 1) this.stats.singles++;
      if (n === 2) this.stats.doubles++;
      if (n === 3) this.stats.triples++;

      this.score += points;
      this.pendingClear = { lines: n, tspin, label, b2b: b2bActive, combo: this.combo, points };
      if (!n) this.emit('clear', { ...this.pendingClear, rows: [] });
    }

    finishClear() {
      const { rows } = this.clearing;
      for (const r of rows) {
        this.board.splice(r, 1);
        this.board.unshift(new Array(COLS).fill(0));
      }
      const n = rows.length;
      this.lines += n;

      const perfect = this.board.every((row) => row.every((c) => !c));
      const info = { ...this.pendingClear, rows, perfect };
      if (perfect) {
        const bonus = 3000 * this.level;
        this.score += bonus;
        info.points += bonus;
        this.stats.perfect++;
      }
      this.emit('clear', info);

      const newLevel = Math.max(this.startLevel, Math.floor(this.lines / 10) + 1);
      if (newLevel > this.level) {
        this.level = Math.min(newLevel, NS.CONFIG.MAX_LEVEL);
        this.emit('levelUp', this.level);
      }

      this.clearing = null;
      this.state = 'playing';

      if (this.mode.goalLines && this.lines >= this.mode.goalLines) {
        this.lines = Math.max(this.lines, this.mode.goalLines);
        this.completed = true;
        return this.finish('goal');
      }
      this.spawn();
    }

    gameOver(reason) {
      this.piece = null;
      this.finish(reason);
    }

    finish(reason) {
      if (this.state === 'over') return;
      this.state = 'over';
      this.emit('over', { reason, completed: this.completed });
    }

    // ---------- Utilidades para la vista ----------
    /** Altura de la pila (para efectos de "peligro") */
    stackHeight() {
      for (let r = 0; r < ROWS; r++) if (this.board[r].some(Boolean)) return ROWS - r;
      return 0;
    }
  }

  Engine.ROTATIONS = ROTATIONS;
  NS.Engine = Engine;
})(window.NS);
