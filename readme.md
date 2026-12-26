# 🦠 Life Harvest v7.4.5

**Life Harvest** es un juego de acción rápida en navegador construido sobre las reglas del **Juego de la Vida de Conway**. En rondas de **60 segundos**, enfrentás a una IA adaptativa para cosechar células vivas, encadenar combos de restos, plantar **minas (bombitas)**, desatar el **Modo Caníbal** e invertir tu **Biomasa** en mejoras permanentes y skins.

> **Sin dependencias externas:** compuesto por `index.html`, `styles.css` y `game.js`, listo para jugar en escritorio o celular (ideal para **GitHub Pages**).

---

## 🎮 Cómo jugar

- **Escritorio:** Movete con `WASD` o las **Flechas**.
  - `Espacio`: Atacar (opcional si tenés activado el auto-ataque)
  - `B`: Plantar **mina / bombita**
  - `P` / `Esc`: Pausar
  - `T`: Cambiar tema (Oscuro / Claro)
  - `M`: Silenciar / Activar audio
- **Móvil:** Arrastrá en **cualquier parte de la pantalla** para usar el joystick flotante (con auto-ataque activado por defecto). La grilla se adapta automáticamente a modo vertical (`30×48`) y horizontal (`48×30`).

---

## 🗺️ Arenas y Fases

- **5 arenas disponibles:**
  - **Abierta** (`open`): sin obstáculos, foco total en combos y velocidad.
  - **4 Pilares** (`pillars`): cobertura simétrica clásica.
  - **Pasillo Central** (`corridor`): dos corredores horizontales para flanquear.
  - **Fortaleza** (`fortress`): refugio central con cuatro accesos.
  - **Mapa: Aleatorio** (`random`): generado proceduralmente con simetría tipo origami en cada partida, validado con BFS para garantizar conectividad total y suavizado de paredes aisladas (`density: 0.08`).
- **🔁 Teletransporte en bordes (`Wrap`):** Opción activable desde el menú para cruzar de un borde al opuesto.
- **3 fases por ronda:**
  1. **Inicio (60–40s):** ritmo base y primeras células hostiles.
  2. **Presión (40–20s):** spawn de gliders dobles y mayor presión roja.
  3. **🔥 Fiebre x2 (20–0s):** todos los restos suman doble puntaje.

---

## ⚡ Mecánicas principales

- **Ecosistema de Conway en vivo:** Las células **verdes** nacen, mueren y se desplazan por la grilla. Las células **rojas (hostiles)** te persiguen, aumentan su probabilidad hacia el final de la ronda y te aturden (`0.9s`) cortando tu combo si no tenés escudo.
- **Sistema de Combos:** Al recoger restos **amarillos** antes de que desaparezcan, escalás tu multiplicador:
  - **3 restos** → `x2`
  - **6 restos** → `x3`
  - **10 restos** → `x4`
  - Ventana base de `1.5s` (ampliable en el Laboratorio).
- **💣 Minas / Bombitas:** Cada **4 restos** recogidos ganás **1 carga**. Se plantan con **`B`** (`cooldown` de `3s`, mecha de `12s` y `1.5s` de gracia antes de armarse para el dueño). Al explotar en radio `2`:
  - Convierte células verdes, rojas y **paredes** en restos amarillos.
  - Resta `2 pts` y aturde `1.0s` al rival si queda dentro del radio (también aturde levemente al dueño por autodaño, sin restarle puntos).
- **🍒 Cereza y Modo Caníbal:** Cada tanto aparece una cereza pulsante. Agarrarla te otorga un aura especial (`8s` base), amplía tu ataque a `5×5` y te permite **morder al rival** (`cooldown 1.0s`) para robarle `3 pts` y aturdirlo (`1.2s`).
- **🩸 Modo Cazador:** Elegí **Normal**, **Cazador: J1** o **Cazador: Bot** para alterar la velocidad, el empuje y activar la viñeta de peligro.
- **Física de rebote y Sprint:** Chocar contra el rival sin ser Cazador dispara un rebote con inercia y giro. Chocar `3` veces contra paredes otorga un bono `+5 pts` y `3s` de sprint.

---

## 🧪 Economía Persistente y Laboratorio

Todo el progreso se guarda localmente en tu navegador (`localStorage` bajo la clave `lh-save`).

### Conversión de Biomasa (🪙)

Al finalizar cada ronda ganás Biomasa según tu desempeño:

- **Base:** `floor(restos / 3) + floor(score / 15)`
- **Bono de victoria:** Fácil `+8🪙` · Normal `+15🪙` · Difícil `+30🪙`
- **Bono de nuevo récord:** `+15🪙`

### Mejoras Permanentes (3 pilares)

| Mejora | Niveles | Efecto | Costos (🪙) |
| :--- | :---: | :--- | :--- |
| **🌀 Núcleo de Recolección** | `0 → 3` | Fusiona imán + combo: `+radio` de atracción y `+0.4s` de ventana de combo por nivel | `70 / 150 / 280` |
| **🛡 Escudo Anti-Roja** | `0 → 2` | Bloquea 1 choque con célula hostil por nivel sin aturdirte | `80 / 200` |
| **🍒 Eco de Cereza** | `0 → 3` | Extiende el Modo Caníbal (`+2s` por nivel) | `70 / 150 / 300` |

### Skins Desbloqueables

- **Cyberpunk (`120🪙`):** Aura y contorno magenta/cian brillante.
- **GameBoy (`250🪙`):** Paleta retro monocromática verde en todo el tablero.
- **Corona Dorada (`400🪙`):** Corona animada sobre J1 y mayor celebración de confeti.

---

## 📊 Balance y Simulación (v7.4.5)

Calibrado mediante simulaciones _headless_ en Python (`250` partidas por arena, `1.250` en total, `bot-med`, `wrap=True`):

| Arena | Win J1% | Avg J1 | Avg Bot | Bombas J1 / Bot | Sprints Bot |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **Abierta** | 49,6% | 325,2 | 324,9 | 8,26 / 8,23 | 0,34 |
| **4 Pilares** | 54,4% | 311,5 | 297,1 | 8,16 / 7,95 | 0,35 |
| **Fortaleza** | 52,0% | 301,5 | 287,0 | 7,75 / 7,71 | 0,30 |
| **Pasillo Central** | 50,4% | 293,6 | 291,3 | 7,82 / 7,81 | 0,32 |
| **Mapa: Aleatorio** | 51,2% | 275,9 | 273,5 | 7,32 / 7,30 | 0,28 |

- **Bots competitivos:** Intervalos base de `0.20s` (Fácil), `0.095s` (Normal) y `0.065s` (Difícil) con navegación **BFS** toroidal, detección de atascos con ráfaga y plantado táctico de minas.
- **Escalado dinámico:** En **Normal** y **Difícil**, el bot acelera automáticamente a medida que J1 acumula mejoras en el Laboratorio.

---