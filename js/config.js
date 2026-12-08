/**
 * NEON STACK — Configuración global
 * Constantes del tablero, definición de piezas, tablas de rotación (SRS) y modos de juego.
 */
window.NS = window.NS || {};

(function (NS) {
  'use strict';

  NS.CONFIG = Object.freeze({
    COLS: 10,
    ROWS: 22,          // 20 visibles + 2 ocultas por encima
    HIDDEN: 2,
    VISIBLE: 20,
    NEXT_COUNT: 5,
    LOCK_DELAY: 500,   // ms que una pieza puede estar apoyada antes de fijarse
    MAX_LOCK_RESETS: 15,
    LINE_CLEAR_MS: 300,
    MAX_LEVEL: 20,
  });

  /** Piezas (tetrominós) con su color y matriz en estado de giro 0 */
  NS.PIECES = {
    I: { color: '#2de2e6', matrix: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]] },
    O: { color: '#ffd23f', matrix: [[1, 1], [1, 1]] },
    T: { color: '#b65cff', matrix: [[0, 1, 0], [1, 1, 1], [0, 0, 0]] },
    S: { color: '#3ddc84', matrix: [[0, 1, 1], [1, 1, 0], [0, 0, 0]] },
    Z: { color: '#ff4d6d', matrix: [[1, 1, 0], [0, 1, 1], [0, 0, 0]] },
    J: { color: '#3a86ff', matrix: [[1, 0, 0], [1, 1, 1], [0, 0, 0]] },
    L: { color: '#ff9f1c', matrix: [[0, 0, 1], [1, 1, 1], [0, 0, 0]] },
  };
  NS.PIECE_TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

  /**
   * Tablas de "wall kicks" del Super Rotation System.
   * Formato [x, y] con x → derecha e y → arriba (se invierte al aplicar).
   */
  NS.KICKS = {
    JLSTZ: {
      '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
      '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
      '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
      '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
      '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
      '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
      '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
      '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    },
    I: {
      '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
      '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
      '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
      '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
      '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
      '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
      '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
      '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    },
  };

  /** Modos de juego */
  NS.MODES = {
    marathon: {
      id: 'marathon', name: 'Maratón',
      saves: (e) => e.score > 0,
      compare: (a, b) => b.score - a.score,
    },
    sprint: {
      id: 'sprint', name: 'Sprint 40', goalLines: 40,
      saves: (e) => e.completed,
      compare: (a, b) => a.time - b.time,
    },
    ultra: {
      id: 'ultra', name: 'Ultra 2:00', timeLimit: 120000,
      saves: (e) => e.score > 0,
      compare: (a, b) => b.score - a.score,
    },
  };

  /** Milisegundos por fila según el nivel (curva estándar) */
  NS.gravityFor = function (level) {
    const l = Math.min(level, NS.CONFIG.MAX_LEVEL);
    return Math.pow(0.8 - (l - 1) * 0.007, l - 1) * 1000;
  };

  /** Aclara (amt > 0) u oscurece (amt < 0) un color hex */
  NS.shade = function (hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
    r = Math.round(r + (t - r) * p);
    g = Math.round(g + (t - g) * p);
    b = Math.round(b + (t - b) * p);
    return `rgb(${r},${g},${b})`;
  };
})(window.NS);
