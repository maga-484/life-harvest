# 🦠 Life Harvest v7.1

**Life Harvest** es un juego de acción rápida en navegador construido sobre las reglas del **Juego de la Vida de Conway**. En rondas de **60 segundos**, enfrentás a una IA adaptativa para cosechar células vivas, encadenar combos de restos, desatar el **Modo Caníbal** e invertir tu **Biomasa** en mejoras permanentes y skins.

> **100% autocontenido:** un único archivo `index.html` sin dependencias externas, listo para jugar en escritorio o celular (ideal para **GitHub Pages**).

---

## 🎮 Cómo jugar

- **Escritorio:** Movete con `WASD` o las **Flechas**. Atacá con `Espacio` (opcional si tenés activado el auto-ataque).
  - `P` / `Esc`: Pausar
  - `T`: Cambiar tema (Oscuro / Claro)
  - `M`: Silenciar / Activar audio
- **Móvil:** Arrastrá en **cualquier parte de la pantalla** para usar el joystick flotante y tocá el botón **ATACAR** (o dejá activo el auto-ataque). La grilla se adapta automáticamente a modo vertical (`30×48`) y horizontal (`48×30`).

---

## ⚡ Mecánicas principales

- **Ecosistema de Conway en vivo:** Las células **verdes** nacen, mueren y se desplazan por la grilla. Las células **rojas (hostiles)** te persiguen, aumentan su probabilidad hacia el final de la ronda y te aturden (`0.9s`) cortando tu combo si no tenés escudo.
- **Sistema de Combos (v7.1):** Al recoger restos **amarillos** antes de que desaparezcan, escalás tu multiplicador según tu racha:
  - **3 restos** → `x2`
  - **6 restos** → `x3`
  - **10 restos** → `x4`
  - Ventana base de `1.5s` (ampliable en el Laboratorio).
- **🍒 Cereza y Modo Caníbal:** Cada tanto aparece una cereza pulsante. Agarrarla te otorga un aura especial, amplía tu ataque a `5×5` y te permite **morder al rival** para robarle puntos y aturdirlo.
- **🩸 Modo Cazador:** Elegí **Normal**, **Cazador: J1** o **Cazador: Bot** para alterar la velocidad, el empuje y activar la viñeta de peligro.
- **Física de rebote:** Chocar contra el rival sin ser Cazador dispara un rebote con inercia, giro y chispas.

---

## 🧪 Economía Persistente y Laboratorio

Todo el progreso se guarda localmente en tu navegador (`localStorage` bajo la clave `lh-save`).

### Conversión de Biomasa (🪙)

Al finalizar cada ronda ganás Biomasa según tu desempeño:

- **Base:** `floor(restos / 3) + floor(score / 15)`
- **Bono de victoria:** Fácil `+8🪙` · Normal `+15🪙` · Difícil `+30🪙`
- **Bono de nuevo récord:** `+15🪙`

### Mejoras Permanentes

| Mejora                  | Niveles | Efecto                                                  | Costos (🪙)      |
| :---------------------- | :-----: | :------------------------------------------------------ | :--------------- |
| **🧲 Imán de Restos**   |  0 → 3  | Atrae restos cercanos (`radio 1.25 → 1.95`)             | `40 / 90 / 180`  |
| **⏳ Ventana de Combo** |  0 → 3  | Extiende la ventana de combo (`+0.5s` por nivel)        | `50 / 110 / 220` |
| **🛡 Escudo Anti-Roja** |  0 → 2  | Absorbe choques con células hostiles sin aturdir        | `80 / 200`       |
| **🍒 Eco de Cereza**    |  0 → 3  | Extiende la duración del Modo Caníbal (`+2s` por nivel) | `70 / 150 / 300` |

### Skins Desbloqueables

- **Cyberpunk (`120🪙`):** Aura y contorno magenta/cian neón.
- **GameBoy (`250🪙`):** Paleta retro monocromática verde en todo el tablero.
- **Corona Dorada (`400🪙`):** Corona animada sobre J1 y mayor celebración de confeti.

---

## 📊 Balance y Simulación

La versión **v7.1** fue calibrada mediante simulaciones _headless_ de 100 partidas (20 por escenario):

- **Bots competitivos:** Intervalos ajustados a `0.20s` (Fácil), `0.12s` (Normal) y `0.065s` (Difícil) + **auto-ataque** de la IA a distancia 1.
- **Escalado dinámico:** En dificultad **Difícil**, el bot acelera automáticamente cuando J1 acumula `5` y `9` niveles de mejoras en el Laboratorio.
- **Progresión sana:** Recompensa promedio de `~65–99🪙` por partida (todas las mejoras se completan en ~18–22 partidas; todo el Lab en ~28–32).

---
