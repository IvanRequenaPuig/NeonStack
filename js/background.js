/**
 * NEON STACK — Fondo animado
 * Tetrominós translúcidos que caen lentamente con efecto parallax y brillo.
 */
(function (NS) {
  'use strict';

  class Background {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.items = [];
      this.enabled = true;
      this.last = 0;
      this._resize = this._resize.bind(this);
      window.addEventListener('resize', this._resize);
      this._resize();
      for (let i = 0; i < this._targetCount(); i++) this.items.push(this._spawn(true));
      requestAnimationFrame((t) => this._loop(t));
    }

    _targetCount() { return Math.round(Math.min(26, Math.max(10, (this.w * this.h) / 70000))); }

    _resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = window.innerWidth;
      this.h = window.innerHeight;
      this.canvas.width = this.w * dpr;
      this.canvas.height = this.h * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    _spawn(initial) {
      const type = NS.PIECE_TYPES[(Math.random() * 7) | 0];
      const depth = Math.random();           // 0 = lejos, 1 = cerca
      const size = 10 + depth * 26;
      return {
        type,
        color: NS.PIECES[type].color,
        matrix: NS.PIECES[type].matrix,
        x: Math.random() * this.w,
        y: initial ? Math.random() * this.h : -size * 4,
        size,
        speed: 8 + depth * 30,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.3,
        alpha: 0.06 + depth * 0.16,
      };
    }

    setEnabled(v) {
      this.enabled = v;
      if (!v) this.ctx.clearRect(0, 0, this.w, this.h);
      this.canvas.style.opacity = v ? '1' : '0';
    }

    _loop(t) {
      const dt = Math.min(0.05, (t - this.last) / 1000 || 0);
      this.last = t;
      if (this.enabled && !document.hidden) this._draw(dt);
      requestAnimationFrame((tt) => this._loop(tt));
    }

    _draw(dt) {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      for (let i = 0; i < this.items.length; i++) {
        const p = this.items[i];
        p.y += p.speed * dt;
        p.rot += p.vr * dt;
        if (p.y - p.size * 3 > this.h) this.items[i] = this._spawn(false);

        const m = p.matrix, n = m.length, s = p.size;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = s * 0.8;
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            if (!m[r][c]) continue;
            const x = (c - n / 2) * s, y = (r - n / 2) * s;
            ctx.fillStyle = p.color;
            ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
          }
        }
        ctx.restore();
      }
    }
  }

  NS.Background = Background;
})(window.NS);
