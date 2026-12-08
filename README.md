# NEON STACK · Arcade de bloques

Juego arcade de bloques que caen, inspirado en el clásico de los años 80, desarrollado **desde cero con HTML5 Canvas, JavaScript puro (ES6+) y la Web Audio API**. Sin frameworks, sin librerías y sin archivos de imagen ni de audio: todo se dibuja y se sintetiza en tiempo real.

![HTML5](https://img.shields.io/badge/HTML5-Canvas-e34f26) ![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-f7df1e) ![CSS3](https://img.shields.io/badge/CSS3-Responsive-1572b6) ![Web Audio](https://img.shields.io/badge/Web%20Audio-API-8a2be2)

---

## ✨ Características

### Jugabilidad fiel al original
- Tablero de **10 × 20** con las **7 piezas clásicas** (I, O, T, S, Z, J, L) en sus colores habituales.
- **Super Rotation System (SRS)** completo, con tablas de *wall kicks* para giros en ambos sentidos.
- Generador **7-bag**: reparto justo de las piezas, sin rachas imposibles.
- **Reserva (hold)** de pieza y **cola de 5 piezas siguientes**.
- **Pieza fantasma** que muestra dónde caerá la pieza.
- **Retardo de fijación (lock delay)** con límite de reinicios, como en las versiones modernas.
- Caída suave, caída instantánea y curva de velocidad estándar por nivel.

### Sistema de puntuación completo
- Simple, doble, triple y **tetra** (4 líneas).
- Detección de **T-Spin** y **T-Spin Mini** (regla de las 3 esquinas).
- Bonificación **Back-to-Back** (× 1,5), **combos** y **tablero limpio**.

### 3 modos de juego
| Modo | Objetivo |
|------|----------|
| **Maratón** | Partida infinita; la velocidad sube cada 10 líneas. Nivel inicial configurable. |
| **Sprint 40** | Completar 40 líneas en el menor tiempo posible. |
| **Ultra 2:00** | Máxima puntuación en 2 minutos. |

### Presentación
- Estética **synthwave / neón**: fondo con tetrominós flotando en parallax, rejilla en perspectiva animada y paneles de cristal.
- Bloques con brillo pre-renderizados como *sprites* (rendimiento estable a 60 FPS) y estilo alternativo **retro** con biseles.
- **Partículas**, destellos al completar líneas, estelas de caída, vibración de pantalla y mensajes animados.
- Cuenta atrás, pausa automática al cambiar de pestaña y pantalla de resultados con estadísticas (piezas/seg, tetras, T-Spins, combo máximo…).

### Audio sintetizado
- **Música chiptune** generada con osciladores y un secuenciador de anticipación (*lookahead scheduler*); el tempo aumenta con el nivel. Melodía: *Korobeiniki* (canción popular rusa, dominio público).
- Más de 15 efectos de sonido creados por código.

### Opciones y persistencia
- Volumen de música y efectos, nivel inicial, pieza fantasma, estilo de bloques, cuadrícula, partículas, vibración y fondo animado.
- Ajustes avanzados **DAS** y **ARR** (control fino del movimiento lateral, como en el juego competitivo).
- **Tabla de récords** (top 10 por modo) y ajustes guardados en `localStorage`.

### Responsive y táctil
- Se adapta a escritorio, tablet y móvil.
- En pantallas táctiles aparecen **controles en pantalla** y también se admiten **gestos** sobre el tablero (arrastrar para mover, tocar para girar, deslizar hacia abajo para caída instantánea).

---

## 🎮 Controles

| Acción | Teclas |
|--------|--------|
| Mover | `←` `→` / `A` `D` |
| Caída suave | `↓` / `S` |
| Caída instantánea | `Espacio` |
| Girar horario | `↑` / `X` / `E` |
| Girar antihorario | `Z` / `Ctrl` / `Q` |
| Reservar | `C` / `Shift` |
| Pausa | `Esc` / `P` |

---

## 🚀 Cómo ejecutarlo

No necesita instalación ni compilación.

1. Descarga o clona el proyecto.
2. Abre `index.html` en cualquier navegador moderno.

O, si prefieres un servidor local:

```bash
npx serve .
# o
python -m http.server 8000
```

### Publicarlo en GitHub Pages
1. Sube la carpeta a un repositorio de GitHub.
2. *Settings → Pages → Branch: `main` / root*.
3. En un minuto estará disponible en `https://<tu-usuario>.github.io/<repo>/`.

---

## 🗂️ Estructura del proyecto

```
neon-stack/
├── index.html          # Estructura de pantallas (menú, modos, opciones, controles, récords, partida)
├── css/
│   └── styles.css      # Estilos, animaciones y diseño responsive
├── js/
│   ├── config.js       # Constantes, piezas, tablas SRS, modos y curva de gravedad
│   ├── storage.js      # Persistencia de ajustes y récords (localStorage)
│   ├── audio.js        # Motor de audio: efectos y música sintetizados
│   ├── background.js   # Fondo animado con parallax
│   ├── engine.js       # Lógica del juego (independiente del DOM, basada en eventos)
│   ├── renderer.js     # Dibujo en Canvas, sprites, partículas y efectos
│   ├── input.js        # Teclado con DAS/ARR, botones táctiles y gestos
│   └── main.js         # Controlador: pantallas, HUD, flujo de partida
└── assets/
    └── favicon.svg
```

### Decisiones de arquitectura
- **Separación lógica / vista**: `engine.js` no toca el DOM; emite eventos (`clear`, `levelUp`, `hardDrop`, `over`…) que el resto de módulos escuchan para sonido y efectos. Esto lo hace fácil de probar y de ampliar.
- **Bucle con `requestAnimationFrame`** y *delta time*: la velocidad del juego es independiente de la tasa de refresco del monitor.
- **Sprites pre-renderizados**: el brillo (`shadowBlur`) es costoso, así que cada bloque se dibuja una vez en un canvas fuera de pantalla y luego se reutiliza.
- **Canvas en alta densidad**: se escala según `devicePixelRatio` para verse nítido en pantallas Retina.
- **Accesibilidad**: navegación por teclado en menús, foco visible y respeto a `prefers-reduced-motion`.

---

## 📄 Licencia

Proyecto personal con fines educativos y de portafolio. Código bajo licencia MIT.
Tetris® es una marca registrada de The Tetris Company; este proyecto no está afiliado a ella.
