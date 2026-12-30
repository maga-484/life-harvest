import random
import statistics

def simular_ronda(estrategia="temprano", bot_compite=True, mult=2.0, n_rounds=2000):
    """
    Simula rondas de 60s de Life Harvest con el multiplicador Bonussack.
    estrategia: "sin", "temprano" (agarra a los ~30s), "tarde" (espera a los últimos 10s).
    """
    scores_j1 = []
    scores_bot = []
    victorias_j1 = 0
    robos_bot = 0

    for _ in range(n_rounds):
        rate_j1 = max(2.0, random.gauss(8.0, 2.2))
        rate_bot = max(2.0, random.gauss(6.8, 1.8))

        j1 = 0.0
        bot = 0.0
        bonus_spawned = False
        bonus_active = False

        for seg in range(1, 61):
            j1 += rate_j1
            bot += rate_bot

            if not bonus_spawned and (60 - seg <= 30 or j1 >= 150):
                bonus_spawned = True
                bonus_active = True

            if bonus_active:
                if bot_compite and random.random() < 0.04:
                    bot *= mult
                    bonus_active = False
                    robos_bot += 1
                    continue

                if estrategia == "temprano" and random.random() < 0.35:
                    j1 *= mult
                    bonus_active = False
                elif estrategia == "tarde" and seg >= 50 and random.random() < 0.50:
                    j1 *= mult
                    bonus_active = False

        scores_j1.append(j1)
        scores_bot.append(bot)
        if j1 > bot:
            victorias_j1 += 1

    return {
        "win_rate_j1": victorias_j1 / n_rounds * 100,
        "j1_prom": statistics.mean(scores_j1),
        "bot_prom": statistics.mean(scores_bot),
        "robos_bot_pct": robos_bot / n_rounds * 100,
    }

# Baseline sin Bonussack (una sola vez)
base = simular_ronda("sin", False, mult=1.0)
print(
    f"{'Sin Bonussack (baseline)':38s} | Mult:  -  "
    f"| Win J1: {base['win_rate_j1']:5.1f}% "
    f"| J1: {base['j1_prom']:6.0f} | Bot: {base['bot_prom']:6.0f}\n"
)

escenarios = [
    ("J1 agarra temprano (bot NO compite)", "temprano", False),
    ("J1 espera al final (bot NO compite)", "tarde", False),
    ("J1 agarra temprano (bot SÍ compite)", "temprano", True),
    ("J1 espera al final (bot SÍ compite)", "tarde", True),
]

for nombre, est, comp in escenarios:
    for mult in (1.5, 2.0):
        r = simular_ronda(est, comp, mult=mult)
        print(
            f"{nombre:38s} | x{mult:<3.1f} "
            f"| Win J1: {r['win_rate_j1']:5.1f}% "
            f"| J1: {r['j1_prom']:6.0f} | Bot: {r['bot_prom']:6.0f} "
            f"| Robo Bot: {r['robos_bot_pct']:4.1f}%"
        )
    print("-" * 92)