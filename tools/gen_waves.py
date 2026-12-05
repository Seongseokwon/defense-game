#!/usr/bin/env python3
"""docs/data/stage-N.json 을 공식에서 생성한다.

웨이브별 스폰 간격(점점 좁아진다)은 커브 체커의 wave_gen 형식으로 표현할 수 없어서
명시적인 waves 배열을 만든다. 생성된 파일은 커밋되어 있으므로, 체커를 돌리려고
이 스크립트를 먼저 실행할 필요는 없다.

start_gold 는 그 스테이지의 실제 시작 골드다. 소환 유닛도 타워와 같은 골드를 쓰므로
(D-012) 별도 전력 환산이 필요 없다 - 골드는 골드다.
시작 골드는 스테이지 진행으로 해금되고, 이것이 스테이지 난이도 상승을 상쇄하는 레버다.

적 구성(D-016): 웨이브의 마리 수·바운티·클리어 보너스는 그대로 두고, 그 마리 수를 적 6종에
나눠 HP 쪽만 바꾼다. 그래서 골드 커브는 그런트만 있던 때와 같다.
그룹의 hp / armor 는 체커용 "기준 타워(화살탑) 환산값"이다 - 플레이어가 그 적의 카운터
타워를 쓴다고 가정하고, 카운터의 골드/DPS 비율을 HP에 곱했다. 실제 게임 수치는 real 에 있다.
--arrow-only DIR 은 화살탑만 쓰는 게으른 빌드의 스펙을 DIR 에 쓴다(벽이 나는 게 정상).

수치의 근거와 플레이 의미: docs/features/wave-economy/design.md
적 6종과 웨이브 구성: docs/features/enemies/design.md
스테이지 스케일링: docs/features/stages/design.md
"""
import json, pathlib, sys

WAVES = 30
COUNT, COUNT_STEP = 8, 2           # 마리 수 = COUNT + COUNT_STEP*(n-1)
SPACING_FIRST, SPACING_LAST = 0.9, 0.45   # 스폰 간격: 넓게 시작해 선형으로 좁아진다
SPEED = 2.0                        # 타일/초
CLEAR_BONUS, CLEAR_BONUS_STEP = 30, 6
TOWER = {"cost": 100, "dps": 20}   # 기준 타워
KILL_ZONE = 16                     # 타일. 외부 체커용 근사 — 미로 길이 실측이 아니다. 밸런스 판정은 tools/sim_curve.ts(실제 시뮬레이션, D-025)
EFFICIENCY = 0.65                  # 사거리·쿨타임 손실을 반영한 실효 DPS 비율

# 스테이지별로 바뀌는 것: 시작 골드 / 적 기본 HP / HP 성장률 / 방어력 / 바운티
STAGES = {
    1: {"start_gold": 550, "hp": 89, "hp_growth": 1.077, "armor": 0.00, "bounty": 6, "bounty_growth": 1.080},
    2: {"start_gold": 650, "hp": 74, "hp_growth": 1.087, "armor": 0.25, "bounty": 6, "bounty_growth": 1.095},
}


# 적 6종. hp 는 그 웨이브 그런트 HP 대비 배율, speed 는 타일/초, armor 는 고유 방어력
# (스테이지 방어력보다 크면 이 값). counter 는 카운터 타워 골드/DPS ÷ 화살탑 5.00
# (docs/features/towers/design.md 카운터 표). arrow 는 화살탑만 쓸 때의 피해 배율.
ENEMIES = {
    "grunt":   {"hp": 1.0, "speed": 2.0, "armor": 0.0, "counter": 1.0,  "arrow": 1.0},
    "runner":  {"hp": 0.8, "speed": 3.2, "armor": 0.0, "counter": 1.0,  "arrow": 1.0},   # 빙결탑은 DPS를 더하지 않아 환산 없음
    "swarm":   {"hp": 0.5, "speed": 2.4, "armor": 0.0, "counter": 1.0,  "arrow": 1.0},   # 대포탑 2.78은 4마리 겹칠 때만 - 보수적으로 1.0
    "armored": {"hp": 1.2, "speed": 1.6, "armor": 0.5, "counter": 1.15, "arrow": 1.0},   # 철갑탄 5.75, 방어 무시. 방어력 0.4 → 0.5(D-028)
    "flying":  {"hp": 1.0, "speed": 2.4, "armor": 0.0, "counter": 0.867, "arrow": 0.25}, # 대공탑 4.33, 지상 타워 피해 25%(D-028)
    "boss":    {"hp": 8.0, "speed": 1.0, "armor": 0.0, "counter": 1.0,  "arrow": 1.0},
}
SWARM_SPACING = 0.5        # 스웜 그룹 간격 배율. 단 SPACING_LAST(0.45) 밑으로는 안 내린다(M4 성능 기준)

# 웨이브 구성: 웨이브 -> [(타입, 비율)]. 없는 웨이브는 그런트만. 보스는 비율 대신 1마리.
# 새 타입은 그런트와 섞여 30%로 첫 등장한다(D-022). 단독 첫 등장은 카운터 한 종만 효율이 좋아 M1 봇 검증에서 벽이 됐다.
# 주사위 웨이브(5/10/15/20/25)는 적군 버프 +20% 여유를 위해 가벼운 구성이다.
SCHEDULE = {
    3: [("grunt", 0.7), ("runner", 0.3)],
    4: [("grunt", 0.5), ("runner", 0.5)],
    5: [("runner", 1.0)],
    7: [("grunt", 0.7), ("swarm", 0.3)],
    8: [("grunt", 0.5), ("swarm", 0.5)],
    10: [("grunt", 0.5), ("runner", 0.3), ("swarm", 0.2)],
    11: [("grunt", 0.7), ("armored", 0.3)],
    12: [("boss", 1), ("grunt", 0.6), ("armored", 0.4)],
    13: [("grunt", 0.5), ("runner", 0.5)],
    14: [("grunt", 0.5), ("armored", 0.5)],
    15: [("grunt", 0.5), ("runner", 0.5)],
    16: [("grunt", 0.7), ("flying", 0.3)],
    17: [("grunt", 0.6), ("flying", 0.4)],
    18: [("armored", 0.4), ("swarm", 0.6)],
    19: [("grunt", 0.4), ("flying", 0.3), ("runner", 0.3)],
    20: [("grunt", 0.4), ("swarm", 0.3), ("runner", 0.3)],
    21: [("armored", 0.5), ("grunt", 0.5)],
    22: [("flying", 0.5), ("grunt", 0.5)],
    23: [("grunt", 0.4), ("armored", 0.3), ("runner", 0.3)],
    24: [("boss", 1), ("grunt", 0.4), ("flying", 0.3), ("armored", 0.3)],
    25: [("grunt", 0.4), ("swarm", 0.3), ("flying", 0.3)],
    26: [("armored", 0.5), ("runner", 0.5)],
    27: [("flying", 0.5), ("grunt", 0.5)],
    28: [("swarm", 0.4), ("armored", 0.3), ("flying", 0.3)],
    29: [("grunt", 0.4), ("runner", 0.3), ("armored", 0.3)],
    30: [("boss", 1), ("grunt", 0.25), ("armored", 0.1), ("flying", 0.2), ("runner", 0.2), ("swarm", 0.25)],
}
DICE_WAVES = (5, 10, 15, 20, 25)
# 웨이브별 HP 보정. 주사위 웨이브는 적군 버프 +20%를 받아도 0.95 이하여야 하므로 기본 pressure 0.79 이하(D-007).
# 구성으로 맞추기 어려운 웨이브만 HP로 보정한다. 시뮬레이션 커브(미로 없는 기준 빌드) 기준: tools/sim_curve.ts
# 낮추기: 10·25(주사위 0.79 이하로) · 17·19·22(비행 비중 높음) · 26(장갑+러너). 올리기: 13·29(쉬어 가는 웨이브가 너무 쉬움) · 15·20(주사위인데 0.5 아래).
HP_ADJUST = {10: 0.92, 13: 1.15, 15: 1.2, 17: 0.9, 19: 0.9, 20: 1.3, 22: 0.95, 25: 0.9, 26: 0.92, 29: 1.2}


def spacing(n: int) -> float:
    """웨이브 n의 스폰 간격(초). 1 -> SPACING_FIRST, WAVES -> SPACING_LAST."""
    t = (n - 1) / (WAVES - 1)
    return round(SPACING_FIRST + (SPACING_LAST - SPACING_FIRST) * t, 3)


def split(n: int) -> list[tuple[str, int]]:
    """웨이브 n의 (타입, 마리 수). 합계는 항상 COUNT + COUNT_STEP*(n-1)."""
    total = COUNT + COUNT_STEP * (n - 1)
    mix = SCHEDULE.get(n, [("grunt", 1.0)])
    fixed = [(k, int(v)) for k, v in mix if k == "boss"]
    rest = total - sum(c for _, c in fixed)
    shares = [(k, v) for k, v in mix if k != "boss"]
    counts = [(k, round(rest * v)) for k, v in shares[:-1]]
    counts.append((shares[-1][0], rest - sum(c for _, c in counts)))
    return fixed + counts   # 보스를 첫 그룹에 둔다: 체커 window가 마지막 그룹의 통과 시간을 쓰므로 느린 보스가 끝에 오면 압박이 가려진다


def spec(stage: int, arrow_only: bool = False) -> dict:
    st = STAGES[stage]
    waves = []
    for n in range(1, WAVES + 1):
        base_hp = st["hp"] * st["hp_growth"] ** (n - 1) * HP_ADJUST.get(n, 1.0)
        groups = []
        for kind, count in split(n):
            e = ENEMIES[kind]
            real_hp = round(base_hp * e["hp"])
            real_armor = max(st["armor"], e["armor"])
            if arrow_only:   # 화살탑: 방어력 그대로, 비행은 피해 50%
                hp, armor = real_hp / e["arrow"], real_armor
            elif e["counter"] != 1.0 and kind == "armored":   # 철갑탄: 방어 무시, 대신 골드/DPS 1.15배
                hp, armor = real_hp * e["counter"], 0.0
            else:
                hp, armor = real_hp * e["counter"], real_armor
            sp = spacing(n)
            if kind == "swarm":
                sp = max(SPACING_LAST, round(sp * SWARM_SPACING, 3))
            groups.append({
                "type": kind,
                "hp": round(hp, 1),
                "count": count,
                "speed": e["speed"],
                "spacing": sp,
                "bounty": int(st["bounty"] * st["bounty_growth"] ** (n - 1)),
                "armor": armor,
                "real": {"hp": real_hp, "armor": real_armor},
            })
        waves.append({"groups": groups, "clear_bonus": CLEAR_BONUS + CLEAR_BONUS_STEP * (n - 1)})
    return {"start_gold": st["start_gold"],
            "tower": TOWER, "kill_zone": KILL_ZONE, "efficiency": EFFICIENCY, "waves": waves}


if __name__ == "__main__":
    args = sys.argv[1:]
    arrow_only = "--arrow-only" in args
    if arrow_only:
        args.remove("--arrow-only")
    out_dir = pathlib.Path(args[0] if args else "docs/data")
    for stage in STAGES:
        name = f"stage-{stage}.arrow-only.json" if arrow_only else f"stage-{stage}.json"
        p = out_dir / name
        p.write_text(json.dumps(spec(stage, arrow_only), indent=2) + "\n", encoding="utf-8")
        total = sum(c for n in range(1, WAVES + 1) for _, c in split(n))
        print(f"{p}: 30웨이브, 적 {total}마리, 시작 골드 {STAGES[stage]['start_gold']}")
