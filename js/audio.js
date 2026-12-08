/**
 * NEON STACK — Motor de audio (Web Audio API)
 * Todo el sonido se sintetiza en tiempo real: no hay archivos de audio.
 * - Efectos de sonido con osciladores y envolventes.
 * - Música chiptune con secuenciador de anticipación (lookahead scheduler).
 *   Melodía: "Korobeiniki", canción popular rusa del s. XIX (dominio público).
 */
(function (NS) {
  'use strict';

  const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  function freq(name) {
    const m = /^([A-G]#?)(\d)$/.exec(name);
    const midi = (parseInt(m[2], 10) + 1) * 12 + NOTE[m[1]];
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // Melodía en corcheas: [nota | null (silencio), duración en corcheas]
  const PART_A = [
    ['E5', 2], ['B4', 1], ['C5', 1], ['D5', 2], ['C5', 1], ['B4', 1],
    ['A4', 2], ['A4', 1], ['C5', 1], ['E5', 2], ['D5', 1], ['C5', 1],
    ['B4', 3], ['C5', 1], ['D5', 2], ['E5', 2],
    ['C5', 2], ['A4', 2], ['A4', 4],
    [null, 1], ['D5', 2], ['F5', 1], ['A5', 2], ['G5', 1], ['F5', 1],
    ['E5', 3], ['C5', 1], ['E5', 2], ['D5', 1], ['C5', 1],
    ['B4', 2], ['B4', 1], ['C5', 1], ['D5', 2], ['E5', 2],
    ['C5', 2], ['A4', 2], ['A4', 2], [null, 2],
  ];
  const PART_B = [
    ['E5', 4], ['C5', 4], ['D5', 4], ['B4', 4],
    ['C5', 4], ['A4', 4], ['G#4', 4], ['B4', 4],
    ['E5', 4], ['C5', 4], ['D5', 4], ['B4', 4],
    ['C5', 2], ['E5', 2], ['A5', 4], ['G#5', 8],
  ];
  const BASS_A = ['E2', 'A2', 'G#2', 'A2', 'D2', 'C2', 'E2', 'A2'];
  const BASS_B = ['A2', 'G#2', 'A2', 'G#2', 'A2', 'G#2', 'A2', 'E2'];

  function buildTrack() {
    const melody = [];
    const bass = [];
    const sections = [[PART_A, BASS_A], [PART_A, BASS_A], [PART_B, BASS_B]];
    let t = 0;
    for (const [part, roots] of sections) {
      let local = 0;
      for (const [n, d] of part) {
        if (n) melody.push({ t: t + local, f: freq(n), d });
        local += d;
      }
      roots.forEach((r, bar) => {
        const f = freq(r);
        for (let i = 0; i < 8; i++) bass.push({ t: t + bar * 8 + i, f: i % 2 ? f * 2 : f, d: 1 });
      });
      t += local;
    }
    return { melody, bass, length: t };
  }

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.musicVol = 0.5;
      this.sfxVol = 0.7;
      this.track = buildTrack();
      this.playing = false;
      this.tempo = 1;
      this._timer = null;
    }

    /** Debe llamarse tras un gesto del usuario (política de autoplay de los navegadores) */
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);

        this.musicBus = this.ctx.createGain();
        this.sfxBus = this.ctx.createGain();
        // Compresor suave para que los picos no saturen
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        this.musicBus.connect(comp);
        this.sfxBus.connect(comp);
        comp.connect(this.master);

        this._noise = this._makeNoise();
        this.setVolumes(this.musicVol, this.sfxVol);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    }

    setVolumes(music, sfx) {
      this.musicVol = music;
      this.sfxVol = sfx;
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      this.musicBus.gain.setTargetAtTime(music * 0.32, now, 0.05);
      this.sfxBus.gain.setTargetAtTime(sfx * 0.55, now, 0.02);
    }

    _makeNoise() {
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    }

    /** Tono básico con envolvente y barrido opcional */
    _tone({ type = 'square', f = 440, f2 = null, t = 0, dur = 0.1, vol = 0.3, attack = 0.005, bus = null }) {
      if (!this.ctx) return;
      const start = this.ctx.currentTime + t;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, start);
      if (f2) osc.frequency.exponentialRampToValueAtTime(f2, start + dur);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(vol, start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(g).connect(bus || this.sfxBus);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }

    _noiseHit({ t = 0, dur = 0.12, vol = 0.3, filter = 1200 }) {
      if (!this.ctx) return;
      const start = this.ctx.currentTime + t;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noise;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(filter, start);
      bp.frequency.exponentialRampToValueAtTime(80, start + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(bp).connect(g).connect(this.sfxBus);
      src.start(start);
      src.stop(start + dur + 0.02);
    }

    // ---------- Efectos ----------
    sfx(name, arg) {
      if (!this.ctx || this.sfxVol <= 0) return;
      switch (name) {
        case 'move': this._tone({ type: 'triangle', f: 520, dur: 0.04, vol: 0.18 }); break;
        case 'rotate': this._tone({ type: 'square', f: 660, f2: 880, dur: 0.06, vol: 0.12 }); break;
        case 'hold': this._tone({ type: 'sine', f: 440, f2: 880, dur: 0.12, vol: 0.25 }); break;
        case 'soft': this._tone({ type: 'triangle', f: 220, dur: 0.03, vol: 0.08 }); break;
        case 'lock':
          this._tone({ type: 'triangle', f: 160, f2: 90, dur: 0.08, vol: 0.3 });
          break;
        case 'hard':
          this._tone({ type: 'sine', f: 180, f2: 45, dur: 0.18, vol: 0.55 });
          this._noiseHit({ dur: 0.12, vol: 0.25, filter: 2500 });
          break;
        case 'clear': {
          const n = arg || 1;
          const base = [523.25, 659.25, 783.99, 1046.5, 1318.5];
          for (let i = 0; i < n + 1; i++) {
            this._tone({ type: 'square', f: base[i], t: i * 0.05, dur: 0.14, vol: 0.16 });
          }
          this._noiseHit({ dur: 0.25, vol: 0.12, filter: 6000 });
          break;
        }
        case 'tetris': {
          const seq = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5, 1568];
          seq.forEach((f, i) => this._tone({ type: 'square', f, t: i * 0.045, dur: 0.16, vol: 0.16 }));
          this._tone({ type: 'sawtooth', f: 130, f2: 65, dur: 0.5, vol: 0.2 });
          break;
        }
        case 'tspin':
          [880, 1108.7, 1318.5].forEach((f, i) => this._tone({ type: 'sawtooth', f, t: i * 0.06, dur: 0.18, vol: 0.1 }));
          break;
        case 'levelup':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
            this._tone({ type: 'triangle', f, t: i * 0.08, dur: 0.25, vol: 0.3 }));
          break;
        case 'count': this._tone({ type: 'square', f: 440, dur: 0.15, vol: 0.2 }); break;
        case 'go': this._tone({ type: 'square', f: 880, dur: 0.35, vol: 0.22 }); break;
        case 'gameover':
          [523.25, 493.88, 466.16, 440, 415.3, 392].forEach((f, i) =>
            this._tone({ type: 'square', f, t: i * 0.13, dur: 0.22, vol: 0.18 }));
          this._tone({ type: 'sawtooth', f: 110, f2: 40, t: 0.8, dur: 0.9, vol: 0.25 });
          break;
        case 'win':
          [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) =>
            this._tone({ type: 'square', f, t: i * 0.1, dur: 0.3, vol: 0.18 }));
          break;
        case 'ui': this._tone({ type: 'sine', f: 880, f2: 1320, dur: 0.07, vol: 0.15 }); break;
        case 'hover': this._tone({ type: 'sine', f: 1200, dur: 0.03, vol: 0.05 }); break;
        case 'pause': this._tone({ type: 'sine', f: 660, f2: 330, dur: 0.15, vol: 0.2 }); break;
      }
    }

    // ---------- Música ----------
    /** tempo relativo (1 = 150 BPM). Se acelera con el nivel */
    setTempo(level) { this.tempo = 1 + Math.min(level - 1, 14) * 0.035; }

    startMusic() {
      if (!this.ctx || this.playing) return;
      this.playing = true;
      this._step = 0;           // posición en corcheas dentro del track
      this._nextTime = this.ctx.currentTime + 0.1;
      this._mi = 0;
      this._bi = 0;
      this._schedule();
      this._timer = setInterval(() => this._schedule(), 25);
    }

    stopMusic() {
      this.playing = false;
      clearInterval(this._timer);
      this._timer = null;
    }

    pauseMusic() { if (this.ctx && this.musicBus) this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); }
    resumeMusic() { this.setVolumes(this.musicVol, this.sfxVol); }

    _schedule() {
      if (!this.playing) return;
      const ahead = this.ctx.currentTime + 0.15;
      const { melody, bass, length } = this.track;
      while (this._nextTime < ahead) {
        const eighth = 60 / (150 * this.tempo) / 2;
        const step = this._step;
        // notas que empiezan en este paso
        while (this._mi < melody.length && melody[this._mi].t === step) {
          const n = melody[this._mi++];
          this._musicNote(n.f, this._nextTime, n.d * eighth * 0.92, 'square', 0.22);
          this._musicNote(n.f * 1.005, this._nextTime, n.d * eighth * 0.92, 'triangle', 0.1);
        }
        while (this._bi < bass.length && bass[this._bi].t === step) {
          const n = bass[this._bi++];
          this._musicNote(n.f, this._nextTime, eighth * 0.8, 'triangle', 0.35);
        }
        // hi-hat suave en cada corchea
        this._hat(this._nextTime, step % 2 === 0 ? 0.05 : 0.025);

        this._nextTime += eighth;
        this._step++;
        if (this._step >= length) { this._step = 0; this._mi = 0; this._bi = 0; }
      }
    }

    _musicNote(f, start, dur, type, vol) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
      g.gain.setValueAtTime(vol * 0.7, start + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(g).connect(this.musicBus);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }

    _hat(start, vol) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noise;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7000;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.04);
      src.connect(hp).connect(g).connect(this.musicBus);
      src.start(start);
      src.stop(start + 0.05);
    }
  }

  NS.Audio = new AudioEngine();
})(window.NS);
