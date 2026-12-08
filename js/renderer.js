/**
 * NEON STACK — Renderizado (Canvas 2D)
 * Dibuja el tablero, la pieza activa, la fantasma, la reserva y la cola de siguientes.
 * Los bloques se pre-renderizan como sprites (con brillo incluido) para mantener 60 FPS.
 * Incluye sistema de partículas, estelas de caída, animación de líneas y vibración.
 */
(function (NS) {
  'use strict';

  const { COLS, ROWS, HIDDEN, VISIBLE, LINE_CLEAR_MS } = NS.CONFIG;

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  class Renderer {
    constructor(engine, settings) {
      this.engine = engine;
      this.settings = settings;
      this.board = document.getElementById('board-canvas');
      this.bctx = this.board.getContext('2d');
      this.holdCv = document.getElementById('hold-canvas');
      this.nextCv = document.getElementById('next-canvas');
      this.frame = document.getElementById('board-frame');
      this.popups = document.getElementById('popups');

      this.cell = 30;
      this.dpr = 1;
      this.sprites = {};
      this.particles = [];
      this.trails = [];
      this.flashes = [];
      this.shake = 0;
      this.lockFlash = null;
      this.time = 0;
    }

    // ---------- Tamaño ----------
    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      const container = this.frame.parentElement;
      const availW = container.clientWidth;
      const availH = container.clientHeight;
      const cell = Math.max(12, Math.floor(Math.min(availW / COLS, availH / VISIBLE)));
      this.cell = cell;
      const w = cell * COLS, h = cell * VISIBLE;
      this.board.style.width = w + 'px';
      this.board.style.height = h + 'px';
      this.board.width = w * this.dpr;
      this.board.height = h * this.dpr;
      this.bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      for (const cv of [this.holdCv, this.nextCv]) {
        const r = cv.getBoundingClientRect();
        cv.width = Math.max(1, Math.round(r.width * this.dpr));
        cv.height = Math.max(1, Math.round(r.height * this.dpr));
        cv.getContext('2d').setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      }
      this.sprites = {};
    }

    // ---------- Sprites de bloques ----------
    sprite(type, size, variant = 'solid') {
      const style = this.settings.blockStyle;
      const key = `${style}|${type}|${size}|${variant}`;
      if (this.sprites[key]) return this.sprites[key];

      const pad = Math.ceil(size * 0.5);
      const cv = document.createElement('canvas');
      const total = size + pad * 2;
      cv.width = total * this.dpr;
      cv.height = total * this.dpr;
      const ctx = cv.getContext('2d');
      ctx.scale(this.dpr, this.dpr);
      ctx.translate(pad, pad);

      const color = type === 'X' ? '#5a5675' : NS.PIECES[type].color;
      if (style === 'retro') this._drawRetro(ctx, size, color, variant);
      else this._drawNeon(ctx, size, color, variant);

      this.sprites[key] = { cv, pad, total };
      return this.sprites[key];
    }

    _drawNeon(ctx, s, color, variant) {
      const g = 1;
      const r = Math.max(2, s * 0.16);
      if (variant === 'ghost') {
        roundRect(ctx, g + 1, g + 1, s - 2 * g - 2, s - 2 * g - 2, r);
        ctx.fillStyle = color + '22';
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, s * 0.06);
        ctx.strokeStyle = color + 'aa';
        ctx.shadowColor = color;
        ctx.shadowBlur = s * 0.3;
        ctx.stroke();
        return;
      }
      // Brillo exterior
      ctx.shadowColor = color;
      ctx.shadowBlur = s * 0.45;
      roundRect(ctx, g, g, s - 2 * g, s - 2 * g, r);
      const grad = ctx.createLinearGradient(0, 0, s, s);
      grad.addColorStop(0, NS.shade(color, 0.35));
      grad.addColorStop(0.5, color);
      grad.addColorStop(1, NS.shade(color, -0.35));
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.shadowBlur = 0;
      // Núcleo interior
      const inset = s * 0.2;
      roundRect(ctx, inset, inset, s - inset * 2, s - inset * 2, r * 0.6);
      const ig = ctx.createLinearGradient(0, inset, 0, s - inset);
      ig.addColorStop(0, NS.shade(color, 0.15));
      ig.addColorStop(1, NS.shade(color, -0.15));
      ctx.fillStyle = ig;
      ctx.fill();
      // Reflejo superior
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      roundRect(ctx, s * 0.14, s * 0.1, s * 0.72, s * 0.12, s * 0.06);
      ctx.fill();
      // Borde
      roundRect(ctx, g + 0.5, g + 0.5, s - 2 * g - 1, s - 2 * g - 1, r);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.stroke();
    }

    _drawRetro(ctx, s, color, variant) {
      if (variant === 'ghost') {
        ctx.strokeStyle = color + 'bb';
        ctx.lineWidth = Math.max(1, s * 0.08);
        ctx.strokeRect(2, 2, s - 4, s - 4);
        ctx.fillStyle = color + '1f';
        ctx.fillRect(2, 2, s - 4, s - 4);
        return;
      }
      const b = Math.max(2, Math.round(s * 0.14));
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, s, s);
      // Bisel claro (arriba / izquierda)
      ctx.fillStyle = NS.shade(color, 0.45);
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(s, 0); ctx.lineTo(s - b, b); ctx.lineTo(b, b); ctx.lineTo(b, s - b); ctx.lineTo(0, s);
      ctx.closePath(); ctx.fill();
      // Bisel oscuro (abajo / derecha)
      ctx.fillStyle = NS.shade(color, -0.45);
      ctx.beginPath();
      ctx.moveTo(s, s); ctx.lineTo(0, s); ctx.lineTo(b, s - b); ctx.lineTo(s - b, s - b); ctx.lineTo(s - b, b); ctx.lineTo(s, 0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, s - 1, s - 1);
    }

    drawBlock(ctx, type, x, y, size, variant, alpha = 1) {
      const sp = this.sprite(type, size, variant);
      if (alpha !== 1) ctx.globalAlpha = alpha;
      ctx.drawImage(sp.cv, x - sp.pad, y - sp.pad, sp.total, sp.total);
      if (alpha !== 1) ctx.globalAlpha = 1;
    }

    // ---------- Efectos ----------
    addShake(amount) {
      if (this.settings.shake) this.shake = Math.max(this.shake, amount);
    }

    burstRows(rows) {
      const e = this.engine, s = this.cell;
      // Destello por fila
      rows.forEach((r) => this.flashes.push({ row: r, t: 0 }));
      if (!this.settings.particles) return;
      for (const r of rows) {
        for (let c = 0; c < COLS; c++) {
          const type = e.board[r][c];
          if (!type) continue;
          const color = NS.PIECES[type] ? NS.PIECES[type].color : '#ffffff';
          const cx = (c + 0.5) * s, cy = (r - HIDDEN + 0.5) * s;
          for (let i = 0; i < 5; i++) {
            const a = Math.random() * Math.PI * 2;
            const v = 80 + Math.random() * 320;
            this.particles.push({
              x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120,
              life: 0, max: 0.6 + Math.random() * 0.6, size: 2 + Math.random() * s * 0.16, color,
            });
          }
        }
      }
    }

    dropTrail(piece, from) {
      const s = this.cell;
      const color = NS.PIECES[piece.type].color;
      const cols = {};
      piece.matrix.forEach((row, r) => row.forEach((v, c) => {
        if (!v) return;
        const x = piece.x + c;
        const top = from + r;
        if (cols[x] === undefined || top < cols[x].top) cols[x] = { top, bottom: piece.y + r };
        cols[x].bottom = Math.max(cols[x].bottom, piece.y + r);
      }));
      for (const x in cols) {
        this.trails.push({ x: +x * s, y1: (cols[x].top - HIDDEN) * s, y2: (cols[x].bottom - HIDDEN + 1) * s, color, t: 0 });
      }
      if (this.settings.particles) {
        piece.matrix.forEach((row, r) => row.forEach((v, c) => {
          if (!v) return;
          const bx = (piece.x + c + 0.5) * s, by = (piece.y + r - HIDDEN + 1) * s;
          for (let i = 0; i < 3; i++) {
            this.particles.push({
              x: bx + (Math.random() - 0.5) * s, y: by,
              vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 160,
              life: 0, max: 0.3 + Math.random() * 0.3, size: 1.5 + Math.random() * 2.5, color,
            });
          }
        }));
      }
    }

    flashLock(cells) { this.lockFlash = { cells, t: 0 }; }

    popup(text, cls = '', sub = '') {
      const el = document.createElement('div');
      el.className = 'popup ' + cls;
      el.innerHTML = `<span>${text}</span>${sub ? `<small>${sub}</small>` : ''}`;
      this.popups.appendChild(el);
      setTimeout(() => el.remove(), 1500);
    }

    clearEffects() {
      this.particles.length = 0;
      this.trails.length = 0;
      this.flashes.length = 0;
      this.lockFlash = null;
      this.shake = 0;
      this.frame.style.transform = '';
      this.popups.innerHTML = '';
    }

    // ---------- Dibujo principal ----------
    render(dt) {
      const sec = dt / 1000;
      this.time += sec;
      this._drawBoard(sec);
      this._drawHold();
      this._drawNext();

      if (this.shake > 0.1) {
        const x = (Math.random() - 0.5) * this.shake;
        const y = (Math.random() - 0.5) * this.shake;
        this.frame.style.transform = `translate(${x}px, ${y}px)`;
        this.shake *= Math.pow(0.0001, sec);
      } else if (this.shake) {
        this.shake = 0;
        this.frame.style.transform = '';
      }
    }

    _drawBoard(sec) {
      const ctx = this.bctx, e = this.engine, s = this.cell;
      const W = s * COLS, H = s * VISIBLE;
      ctx.clearRect(0, 0, W, H);

      // Fondo del pozo
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, 'rgba(14,10,38,0.92)');
      bg.addColorStop(1, 'rgba(24,12,52,0.92)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Aviso de peligro cuando la pila está muy alta
      const height = e.board ? e.stackHeight() : 0;
      if (height > VISIBLE - 4 && e.state !== 'over') {
        const pulse = 0.12 + Math.sin(this.time * 6) * 0.06;
        const dg = ctx.createLinearGradient(0, 0, 0, H * 0.4);
        dg.addColorStop(0, `rgba(255,40,80,${pulse})`);
        dg.addColorStop(1, 'rgba(255,40,80,0)');
        ctx.fillStyle = dg;
        ctx.fillRect(0, 0, W, H * 0.4);
      }

      // Cuadrícula
      if (this.settings.grid) {
        ctx.strokeStyle = 'rgba(140,120,255,0.07)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let c = 1; c < COLS; c++) { ctx.moveTo(c * s + 0.5, 0); ctx.lineTo(c * s + 0.5, H); }
        for (let r = 1; r < VISIBLE; r++) { ctx.moveTo(0, r * s + 0.5); ctx.lineTo(W, r * s + 0.5); }
        ctx.stroke();
      }

      if (!e.board) return;

      // Estelas de caída instantánea
      for (let i = this.trails.length - 1; i >= 0; i--) {
        const t = this.trails[i];
        t.t += sec;
        const k = 1 - t.t / 0.25;
        if (k <= 0) { this.trails.splice(i, 1); continue; }
        const g = ctx.createLinearGradient(0, t.y1, 0, t.y2);
        g.addColorStop(0, t.color + '00');
        g.addColorStop(1, t.color);
        ctx.globalAlpha = k * 0.5;
        ctx.fillStyle = g;
        ctx.fillRect(t.x + s * 0.1, Math.max(0, t.y1), s * 0.8, t.y2 - Math.max(0, t.y1));
        ctx.globalAlpha = 1;
      }

      // Bloques fijados
      const clearing = e.state === 'clearing' ? e.clearing : null;
      const clearRows = clearing ? new Set(clearing.rows) : null;
      const progress = clearing ? Math.min(1, clearing.t / LINE_CLEAR_MS) : 0;

      for (let r = HIDDEN; r < ROWS; r++) {
        const y = (r - HIDDEN) * s;
        const isClearing = clearRows && clearRows.has(r);
        for (let c = 0; c < COLS; c++) {
          const type = e.board[r][c];
          if (!type) continue;
          if (isClearing) {
            // Las celdas desaparecen desde el centro hacia los lados
            const dist = Math.abs(c - (COLS - 1) / 2) / (COLS / 2);
            if (progress > dist + 0.05) continue;
            this.drawBlock(ctx, type, c * s, y, s, 'solid');
            ctx.fillStyle = `rgba(255,255,255,${0.5 + progress * 0.5})`;
            ctx.fillRect(c * s, y, s, s);
          } else {
            this.drawBlock(ctx, type, c * s, y, s, 'solid');
          }
        }
      }

      // Destellos de filas completadas
      for (let i = this.flashes.length - 1; i >= 0; i--) {
        const f = this.flashes[i];
        f.t += sec;
        const k = 1 - f.t / 0.45;
        if (k <= 0) { this.flashes.splice(i, 1); continue; }
        const y = (f.row - HIDDEN) * s;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(0, y - s, 0, y + s * 2);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, `rgba(200,230,255,${k * 0.7})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, y - s, W, s * 3);
        ctx.restore();
      }

      // Destello al fijar una pieza
      if (this.lockFlash) {
        this.lockFlash.t += sec;
        const k = 1 - this.lockFlash.t / 0.18;
        if (k <= 0) this.lockFlash = null;
        else {
          ctx.fillStyle = `rgba(255,255,255,${k * 0.45})`;
          for (const [x, y] of this.lockFlash.cells) {
            if (y >= HIDDEN) ctx.fillRect(x * s, (y - HIDDEN) * s, s, s);
          }
        }
      }

      // Pieza fantasma y pieza activa
      const p = e.piece;
      if (p && (e.state === 'playing')) {
        if (this.settings.ghost) {
          const gy = e.ghostY();
          if (gy !== p.y) this._drawMatrix(ctx, p.matrix, p.type, p.x, gy, 'ghost');
        }
        // La pieza se "apaga" ligeramente según avanza el retardo de fijación
        const lockK = e.onGround() ? e.lockTimer / NS.CONFIG.LOCK_DELAY : 0;
        this._drawMatrix(ctx, p.matrix, p.type, p.x, p.y, 'solid', 1 - lockK * 0.35);
      }

      // Partículas
      if (this.particles.length) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = this.particles.length - 1; i >= 0; i--) {
          const q = this.particles[i];
          q.life += sec;
          if (q.life >= q.max) { this.particles.splice(i, 1); continue; }
          q.vy += 600 * sec;
          q.vx *= Math.pow(0.3, sec);
          q.x += q.vx * sec;
          q.y += q.vy * sec;
          const k = 1 - q.life / q.max;
          ctx.globalAlpha = k;
          ctx.fillStyle = q.color;
          ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size * k + 0.5, q.size * k + 0.5);
        }
        ctx.restore();
      }
    }

    _drawMatrix(ctx, m, type, px, py, variant, alpha = 1) {
      const s = this.cell;
      for (let r = 0; r < m.length; r++) {
        for (let c = 0; c < m[r].length; c++) {
          if (!m[r][c]) continue;
          const by = py + r;
          if (by < HIDDEN) continue;
          this.drawBlock(ctx, type, (px + c) * s, (by - HIDDEN) * s, s, variant, alpha);
        }
      }
    }

    /** Dibuja una pieza centrada en una caja (para reserva / siguientes) */
    _drawPreview(ctx, type, cx, cy, size, alpha = 1) {
      const m = NS.PIECES[type].matrix;
      // Recorta filas / columnas vacías para centrar correctamente
      const cells = [];
      m.forEach((row, r) => row.forEach((v, c) => v && cells.push([c, r])));
      const minX = Math.min(...cells.map((p) => p[0])), maxX = Math.max(...cells.map((p) => p[0]));
      const minY = Math.min(...cells.map((p) => p[1])), maxY = Math.max(...cells.map((p) => p[1]));
      const w = (maxX - minX + 1) * size, h = (maxY - minY + 1) * size;
      const ox = cx - w / 2, oy = cy - h / 2;
      for (const [c, r] of cells) {
        this.drawBlock(ctx, type, ox + (c - minX) * size, oy + (r - minY) * size, size, 'solid', alpha);
      }
    }

    _drawHold() {
      const cv = this.holdCv, ctx = cv.getContext('2d');
      const w = cv.width / this.dpr, h = cv.height / this.dpr;
      ctx.clearRect(0, 0, w, h);
      const e = this.engine;
      if (!e.holdType) return;
      const size = Math.floor(Math.min(w / 5, h / 3));
      this._drawPreview(ctx, e.holdType, w / 2, h / 2, size, e.holdUsed ? 0.3 : 1);
    }

    _drawNext() {
      const cv = this.nextCv, ctx = cv.getContext('2d');
      const w = cv.width / this.dpr, h = cv.height / this.dpr;
      ctx.clearRect(0, 0, w, h);
      const q = this.engine.queue;
      if (!q) return;
      const count = Math.min(NS.CONFIG.NEXT_COUNT, q.length);
      const slot = h / (count + 0.6);
      const first = Math.floor(Math.min(w / 5, slot * 1.4 / 3));
      for (let i = 0; i < count; i++) {
        const size = i === 0 ? first : Math.floor(first * 0.72);
        const cy = i === 0 ? slot * 0.8 : slot * (i + 0.95);
        this._drawPreview(ctx, q[i], w / 2, cy, size, i === 0 ? 1 : 0.85);
      }
    }
  }

  NS.Renderer = Renderer;
})(window.NS);
