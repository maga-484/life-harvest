import csv
import math
import random
from collections import deque
from statistics import mean

# === PARÁMETROS IDÉNTICOS A v7.4 ===
COLS, ROWS = 48, 30
ROUND_TIME = 60.0
DT = 0.05  # paso fijo de simulación (20 ticks/seg)
DRIFT_EVERY = 6
HOSTILE_MOVE_CHANCE = 0.18
CHERRY_COOLDOWN = 15.0
CHERRY_FIRST = 4.0
CANNIBAL_BITE_COOLDOWN = 0.6
CANNIBAL_STEAL = 3
CANNIBAL_STUN = 1.2
SPRINT_DURATION = 3.0
WALL_HIT_REWARD_EVERY = 3
WALL_HIT_BONUS = 5

GAMES_PER_VARIANT = 100
MODE = "bot-med"  # 'bot-easy' | 'bot-med' | 'bot-hard'

# 4 variantes a probar: (nombre, arena, wrap_edges)
VARIANTS = [
    ("Pasillo_OFF", "corridor", False),
    ("Pasillo_ON", "corridor", True),
    ("4Pilares_OFF", "pillars", False),
    ("Fortaleza_ON", "fortress", True),
]
# Si preferís las 4 arenas puras con Wrap OFF, usá:
# VARIANTS = [
#     ("Abierta", "open", False),
#     ("4Pilares", "pillars", False),
#     ("Pasillo", "corridor", False),
#     ("Fortaleza", "fortress", False),
# ]


def grid_dist(x1, y1, x2, y2, wrap):
    dx = abs(x1 - x2)
    dy = abs(y1 - y2)
    if wrap:
        dx = min(dx, COLS - dx)
        dy = min(dy, ROWS - dy)
    return dx + dy


def make_grid(arena):
    grid = [[0] * COLS for _ in range(ROWS)]
    scrap_life = [[0.0] * COLS for _ in range(ROWS)]
    for y in range(ROWS):
        for x in range(COLS):
            if random.random() < 0.24:
                grid[y][x] = 3 if random.random() < 0.06 else 1

    def fill_rect(x0, y0, w, h):
        for y in range(y0, y0 + h):
            for x in range(x0, x0 + w):
                if 0 <= x < COLS and 0 <= y < ROWS:
                    grid[y][x] = 4
                    scrap_life[y][x] = 0.0

    mx, my = COLS // 2, ROWS // 2
    if arena == "pillars":
        dx, dy = int(COLS * 0.28), int(ROWS * 0.28)
        fill_rect(dx - 1, dy - 1, 3, 3)
        fill_rect(COLS - dx - 2, dy - 1, 3, 3)
        fill_rect(dx - 1, ROWS - dy - 2, 3, 3)
        fill_rect(COLS - dx - 2, ROWS - dy - 2, 3, 3)
    elif arena == "corridor":
        y_top, y_bot = int(ROWS * 0.34), int(ROWS * 0.66)
        fill_rect(int(COLS * 0.28), y_top, int(COLS * 0.44), 2)
        fill_rect(int(COLS * 0.28), y_bot, int(COLS * 0.44), 2)
    elif arena == "fortress":
        fill_rect(mx - 6, my - 5, 4, 2)
        fill_rect(mx + 2, my - 5, 4, 2)
        fill_rect(mx - 6, my + 3, 4, 2)
        fill_rect(mx + 2, my + 3, 4, 2)
        fill_rect(mx - 6, my - 3, 2, 6)
        fill_rect(mx + 4, my - 3, 2, 6)

    for cx, cy in [(int(COLS * 0.16), ROWS // 2), (int(COLS * 0.84), ROWS // 2)]:
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                nx, ny = cx + dx, cy + dy
                if 0 <= nx < COLS and 0 <= ny < ROWS and grid[ny][nx] != 4:
                    grid[ny][nx] = 0
                    scrap_life[ny][nx] = 0.0
    return grid, scrap_life


def next_step_bfs(grid, sx, sy, tx, ty, wrap, avoid_x=-1, avoid_y=-1):
    if sx == tx and sy == ty:
        return (0, 0)
    visited = [[False] * COLS for _ in range(ROWS)]
    q = deque([(sx, sy, 0, 0, True)])
    visited[sy][sx] = True
    while q:
        x, y, fdx, fdy, is_root = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if wrap:
                nx %= COLS
                ny %= ROWS
            elif not (0 <= nx < COLS and 0 <= ny < ROWS):
                continue
            if grid[ny][nx] == 4 or (nx == avoid_x and ny == avoid_y):
                continue
            if visited[ny][nx]:
                continue
            visited[ny][nx] = True
            nd_x = dx if is_root else fdx
            nd_y = dy if is_root else fdy
            if nx == tx and ny == ty:
                return (nd_x, nd_y)
            q.append((nx, ny, nd_x, nd_y, False))
    return (0, 0)


def fallback_step(grid, p, tx, ty, wrap):
    best, best_d = (0, 0), math.inf
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nx, ny = p["x"] + dx, p["y"] + dy
        if wrap:
            nx %= COLS
            ny %= ROWS
        elif not (0 <= nx < COLS and 0 <= ny < ROWS):
            continue
        if grid[ny][nx] == 4:
            continue
        d = grid_dist(nx, ny, tx, ty, wrap)
        if d < best_d:
            best_d = d
            best = (dx, dy)
    return best


def spawn_glider(grid):
    g = [(0, 1), (1, 2), (2, 0), (2, 1), (2, 2)]
    ox = random.randint(2, COLS - 5)
    oy = random.randint(2, ROWS - 5)
    for dr, dc in g:
        r, c = (oy + dr) % ROWS, (ox + dc) % COLS
        if grid[r][c] == 0:
            grid[r][c] = 1


def step_conway(grid, scrap_life, time_left, phase, conway_gen, p1, p2, wrap):
    pressure = 1.0 - (time_left / ROUND_TIME)
    hostile_chance = (0.05 if phase == 1 else 0.11 if phase == 2 else 0.16) + pressure * 0.06
    ng = [[4 if grid[y][x] == 4 else 0 for x in range(COLS)] for y in range(ROWS)]
    ns = [[0.0] * COLS for _ in range(ROWS)]

    for y in range(ROWS):
        for x in range(COLS):
            cur = grid[y][x]
            if cur == 4:
                continue
            n = 0
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dx == 0 and dy == 0:
                        continue
                    v = grid[(y + dy) % ROWS][(x + dx) % COLS]
                    if v == 1 or v == 3:
                        n += 1
            if cur in (1, 3):
                if n in (2, 3):
                    ng[y][x] = 3 if (cur == 3 or (pressure > 0.4 and random.random() < 0.015)) else 1
                elif random.random() < 0.35:
                    ng[y][x] = 2
                    ns[y][x] = 8.0
            elif cur == 2:
                ng[y][x] = 2
                ns[y][x] = scrap_life[y][x]
            else:
                if n == 3:
                    ng[y][x] = 3 if random.random() < hostile_chance else 1

    grid, scrap_life = ng, ns
    conway_gen += 1

    # Hostiles se mueven hacia el más cercano
    hostiles = [(x, y) for y in range(ROWS) for x in range(COLS) if grid[y][x] == 3]
    for hx, hy in hostiles:
        if random.random() > HOSTILE_MOVE_CHANCE:
            continue
        t = p1 if grid_dist(hx, hy, p1["x"], p1["y"], wrap) < grid_dist(hx, hy, p2["x"], p2["y"], wrap) else p2
        nx, ny = hx, hy
        if abs(t["x"] - hx) > abs(t["y"] - hy):
            nx += (1 if t["x"] > hx else -1 if t["x"] < hx else 0)
        else:
            ny += (1 if t["y"] > hy else -1 if t["y"] < hy else 0)
        nx %= COLS
        ny %= ROWS
        if grid[ny][nx] == 0:
            grid[ny][nx] = 3
            grid[hy][hx] = 0

    if conway_gen % DRIFT_EVERY == 0:
        ddx, ddy = random.choice([(1, 0), (-1, 0), (0, 1), (0, -1)])
        ng2 = [[4 if grid[y][x] == 4 else 0 for x in range(COLS)] for y in range(ROWS)]
        ns2 = [[0.0] * COLS for _ in range(ROWS)]
        for y in range(ROWS):
            for x in range(COLS):
                if grid[y][x] in (0, 4):
                    continue
                tx, ty = (x + ddx) % COLS, (y + ddy) % ROWS
                if ng2[ty][tx] == 0:
                    ng2[ty][tx] = grid[y][x]
                    ns2[ty][tx] = scrap_life[y][x]
                elif ng2[y][x] == 0:
                    ng2[y][x] = grid[y][x]
                    ns2[y][x] = scrap_life[y][x]
        grid, scrap_life = ng2, ns2

    return grid, scrap_life, conway_gen


def new_player(x, y):
    return {
        "x": x, "y": y, "score": 0, "combo": 0, "combo_count": 0, "combo_timer": 0.0,
        "stun": 0.0, "atk_cd": 0.0, "max_combo": 0, "kills": 0, "scraps": 0,
        "cannibal": 0.0, "bite_cd": 0.0, "bites": 0, "sprint": 0.0,
        "wall_hits": 0, "wall_bonus_count": 0, "sprint_count": 0,
        "stuck_ticks": 0, "skip_target": None, "skip_timer": 0.0, "move_timer": 0.0,
    }


def collect_scrap(grid, scrap_life, p, x, y, phase):
    grid[y][x] = 0
    scrap_life[y][x] = 0.0
    p["combo_count"] = (p["combo_count"] if p["combo_timer"] > 0 else 0) + 1
    if p["combo_count"] >= 10:
        p["combo"] = 4
    elif p["combo_count"] >= 6:
        p["combo"] = 3
    elif p["combo_count"] >= 3:
        p["combo"] = 2
    else:
        p["combo"] = 1
    p["combo_timer"] = 1.5
    p["max_combo"] = max(p["max_combo"], p["combo"])
    p["score"] += p["combo"] * (2 if phase == 3 else 1)
    p["scraps"] += 1


def try_bite(att, vic, wrap):
    if att["cannibal"] <= 0 or att["bite_cd"] > 0 or att["stun"] > 0:
        return
    if grid_dist(att["x"], att["y"], vic["x"], vic["y"], wrap) > 1:
        return
    att["bite_cd"] = CANNIBAL_BITE_COOLDOWN
    vic["stun"] = CANNIBAL_STUN
    vic["combo"] = vic["combo_count"] = 0
    vic["combo_timer"] = 0.0
    vic["score"] = max(0, vic["score"] - CANNIBAL_STEAL)
    att["score"] += CANNIBAL_STEAL
    att["bites"] += 1


def attack(grid, scrap_life, p, other, wrap):
    if p["atk_cd"] > 0 or p["stun"] > 0:
        return
    p["atk_cd"] = 0.35
    r = 2 if p["cannibal"] > 0 else 1
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            nx, ny = p["x"] + dx, p["y"] + dy
            if 0 <= nx < COLS and 0 <= ny < ROWS and grid[ny][nx] in (1, 3):
                grid[ny][nx] = 2
                scrap_life[ny][nx] = 7.5
                p["kills"] += 1
    if p["cannibal"] > 0:
        try_bite(p, other, wrap)


def move_player(grid, scrap_life, p, other, dx, dy, phase, wrap):
    if p["stun"] > 0 or (dx == 0 and dy == 0):
        return False
    nx, ny = p["x"] + dx, p["y"] + dy
    if wrap:
        nx %= COLS
        ny %= ROWS
    else:
        nx = max(0, min(COLS - 1, nx))
        ny = max(0, min(ROWS - 1, ny))
    if grid[ny][nx] == 4:
        p["wall_hits"] += 1
        if p["wall_hits"] >= WALL_HIT_REWARD_EVERY:
            p["wall_hits"] = 0
            p["score"] += WALL_HIT_BONUS
            p["sprint"] = SPRINT_DURATION
            p["wall_bonus_count"] += 1
        return False
    if nx == other["x"] and ny == other["y"]:
        return False  # rebote simplificado
    p["x"], p["y"] = nx, ny
    if p["cannibal"] > 0:
        try_bite(p, other, wrap)
    tile = grid[ny][nx]
    if tile == 2:
        collect_scrap(grid, scrap_life, p, nx, ny, phase)
    elif tile == 3:
        grid[ny][nx] = 0
        p["stun"] = 0.9
        p["combo"] = p["combo_count"] = 0
        p["combo_timer"] = 0.0
    elif tile == 1:
        grid[ny][nx] = 2
        scrap_life[ny][nx] = 7.0
        p["kills"] += 1
    return True


def step_ai(grid, scrap_life, p, other, cherry, phase, wrap, base_interval, dt):
    interval = base_interval * (0.65 if p["sprint"] > 0 else 1.0)
    p["move_timer"] -= dt
    if p["move_timer"] > 0:
        return
    p["move_timer"] = interval

    target = None
    if cherry["active"] and p["cannibal"] <= 0 and grid_dist(cherry["x"], cherry["y"], p["x"], p["y"], wrap) <= 14:
        target = (cherry["x"], cherry["y"], "cherry")
    elif p["cannibal"] > 0:
        target = (other["x"], other["y"], "hunt")

    if not target:
        for tval in (2, 1):
            best_c = math.inf
            for y in range(ROWS):
                for x in range(COLS):
                    if grid[y][x] == tval:
                        if p["skip_target"] == (x, y):
                            continue
                        c = grid_dist(x, y, p["x"], p["y"], wrap)
                        if c < best_c:
                            best_c = c
                            target = (x, y, tval)
            if target:
                break
    if not target:
        return

    tx, ty, ttype = target
    if ttype in (1, "hunt") and grid_dist(tx, ty, p["x"], p["y"], wrap) <= 1:
        attack(grid, scrap_life, p, other, wrap)
        return

    avoid_x, avoid_y = (other["x"], other["y"]) if p["cannibal"] <= 0 else (-1, -1)
    dx, dy = next_step_bfs(grid, p["x"], p["y"], tx, ty, wrap, avoid_x, avoid_y)
    if dx == 0 and dy == 0:
        dx, dy = fallback_step(grid, p, tx, ty, wrap)

    bx, by = p["x"], p["y"]
    moved = move_player(grid, scrap_life, p, other, dx, dy, phase, wrap)
    if not moved:
        fx, fy = fallback_step(grid, p, tx, ty, wrap)
        if fx or fy:
            move_player(grid, scrap_life, p, other, fx, fy, phase, wrap)

    if p["x"] == bx and p["y"] == by:
        p["stuck_ticks"] += 1
        if p["stuck_ticks"] >= 2:
            p["sprint"] = SPRINT_DURATION
            p["sprint_count"] += 1
            p["skip_target"] = (tx, ty)
            p["skip_timer"] = 1.2
            p["stuck_ticks"] = 0
    else:
        p["stuck_ticks"] = 0


def run_game(arena, wrap, mode):
    grid, scrap_life = make_grid(arena)
    p1 = new_player(int(COLS * 0.16), ROWS // 2)
    p2 = new_player(int(COLS * 0.84), ROWS // 2)
    cherry = {"x": -1, "y": -1, "cd": CHERRY_FIRST, "active": False}
    time_left = ROUND_TIME
    phase = 1
    conway_acc = 0.0
    conway_gen = 0
    glider_acc = 0.0
    bot_int = 0.20 if mode == "bot-easy" else 0.12 if mode == "bot-med" else 0.065

    while time_left > 0:
        time_left = max(0.0, time_left - DT)
        new_phase = 1 if time_left > 40 else 2 if time_left > 20 else 3
        if new_phase != phase:
            phase = new_phase
            if phase == 2:
                spawn_glider(grid)
                spawn_glider(grid)

        for y in range(ROWS):
            for x in range(COLS):
                if grid[y][x] == 2:
                    scrap_life[y][x] -= DT
                    if scrap_life[y][x] <= 0:
                        grid[y][x] = 0

        for p in (p1, p2):
            for k in ("atk_cd", "bite_cd", "stun", "combo_timer", "cannibal", "sprint", "skip_timer"):
                if p[k] > 0:
                    p[k] = max(0.0, p[k] - DT)
            if p["combo_timer"] == 0:
                p["combo"] = p["combo_count"] = 0
            if p["skip_timer"] == 0:
                p["skip_target"] = None

        step_ai(grid, scrap_life, p1, p2, cherry, phase, wrap, 0.085, DT)
        step_ai(grid, scrap_life, p2, p1, cherry, phase, wrap, bot_int, DT)

        glider_acc += DT
        g_every = 9.0 if phase == 1 else 7.5 if phase == 2 else 5.5
        if glider_acc >= g_every:
            glider_acc = 0.0
            spawn_glider(grid)
            if phase >= 2:
                spawn_glider(grid)

        if not cherry["active"]:
            cherry["cd"] -= DT
            if cherry["cd"] <= 0:
                for _ in range(30):
                    cx, cy = random.randint(2, COLS - 3), random.randint(2, ROWS - 3)
                    if grid[cy][cx] == 0:
                        cherry = {"x": cx, "y": cy, "cd": CHERRY_COOLDOWN, "active": True}
                        break
        else:
            for p in (p1, p2):
                if p["x"] == cherry["x"] and p["y"] == cherry["y"]:
                    cherry["active"] = False
                    cherry["cd"] = CHERRY_COOLDOWN
                    p["cannibal"] = 12.0
                    p["score"] += 1
                    break

        conway_acc += DT
        if conway_acc >= 0.38:
            conway_acc = 0.0
            grid, scrap_life, conway_gen = step_conway(grid, scrap_life, time_left, phase, conway_gen, p1, p2, wrap)

    return {
        "j1_score": p1["score"],
        "bot_score": p2["score"],
        "winner": "J1" if p1["score"] > p2["score"] else "Bot" if p2["score"] > p1["score"] else "Empate",
        "j1_scraps": p1["scraps"],
        "bot_scraps": p2["scraps"],
        "j1_kills": p1["kills"],
        "bot_kills": p2["kills"],
        "j1_bites": p1["bites"],
        "bot_bites": p2["bites"],
        "j1_sprints": p1["sprint_count"],
        "bot_sprints": p2["sprint_count"],
        "j1_wall_bonus": p1["wall_bonus_count"],
        "bot_wall_bonus": p2["wall_bonus_count"],
    }


def main():
    rows = []
    print(f"Corriendo {GAMES_PER_VARIANT} partidas x {len(VARIANTS)} variantes ({MODE})...\n")
    print(f"{'Variante':<15} | {'Win J1%':>7} | {'Avg J1':>6} | {'Avg Bot':>7} | {'Sprints B':>9} | {'BonusP B':>8}")
    print("-" * 68)

    for name, arena, wrap in VARIANTS:
        res = []
        for i in range(1, GAMES_PER_VARIANT + 1):
            r = run_game(arena, wrap, MODE)
            r.update({"variant": name, "arena": arena, "wrap": wrap, "game": i})
            res.append(r)
            rows.append(r)

        win_j1 = sum(1 for r in res if r["winner"] == "J1") / len(res) * 100
        avg_j1 = mean(r["j1_score"] for r in res)
        avg_bot = mean(r["bot_score"] for r in res)
        avg_sp_b = mean(r["bot_sprints"] for r in res)
        avg_wb_b = mean(r["bot_wall_bonus"] for r in res)
        print(f"{name:<15} | {win_j1:>6.1f}% | {avg_j1:>6.1f} | {avg_bot:>7.1f} | {avg_sp_b:>9.2f} | {avg_wb_b:>8.2f}")

    out_file = "metricas_lh_v74.csv"
    with open(out_file, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    print(f"\nListo. Exportado a {out_file} ({len(rows)} filas).")


if __name__ == "__main__":
    main()