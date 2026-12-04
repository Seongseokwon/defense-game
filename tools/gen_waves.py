#!/usr/bin/env python3
"""docs/data/stage-N.json 을 공식에서 생성한다.

웨이브별 스폰 간격(점점 좁아진다)은 커브 체커의 wave_gen 형식으로 표현할 수 없어서
명시적인 waves 배열을 만든다. 생성된 파일은 커밋되어 있으므로, 체커를 돌리려고
이 스크립트를 먼저 실행할 필요는 없다.

start_gold 는 그 스테이지의 실제 시작 골드다. 소환 유닛도 타워와 같은 골드를 쓰므로
(D-012) 별도 전력 환산이 필요 없다 - 골드는 골드다.
시작 골드는 스테이지 진행으로 해금되고, 이것이 스테이지 난이도 상승을 상쇄하는 레버다.

수치의 근거와 플레이 의미: docs/features/wave-economy/design.md
스테이지 스케일링: docs/features/stages/design.md
"""
import json, pathlib, sys

WAVES = 30
COUNT, COUNT_STEP = 8, 2           # 마리 수 = COUNT + COUNT_STEP*(n-1)
SPACING_FIRST, SPACING_LAST = 0.9, 0.45   # 스폰 간격: 넓게 시작해 선형으로 좁아진다
SPEED = 2.0                        # 타일/초
CLEAR_BONUS, CLEAR_BONUS_STEP = 30, 6
TOWER = {"cost": 100, "dps": 20}   # 기준 타워
KILL_ZONE = 12                     # 타일
EFFICIENCY = 0.65                  # 사거리·쿨타임 손실을 반영한 실효 DPS 비율

# 스테이지별로 바뀌는 것: 시작 골드 / 적 기본 HP / HP 성장률 / 방어력 / 바운티
STAGES = {
    1: {"start_gold": 400, "hp": 52, "hp_growth": 1.135, "armor": 0.00, "bounty": 6, "bounty_growth": 1.080},
    2: {"start_gold": 500, "hp": 52, "hp_growth": 1.130, "armor": 0.25, "bounty": 6, "bounty_growth": 1.095},
}


def spacing(n: int) -> float:
    """웨이브 n의 스폰 간격(초). 1 -> SPACING_FIRST, WAVES -> SPACING_LAST."""
    t = (n - 1) / (WAVES - 1)
    return round(SPACING_FIRST + (SPACING_LAST - SPACING_FIRST) * t, 3)


def spec(stage: int) -> dict:
    st = STAGES[stage]
    waves = [{
        "groups": [{
            "hp": round(st["hp"] * st["hp_growth"] ** (n - 1)),
            "count": COUNT + COUNT_STEP * (n - 1),
            "speed": SPEED,
            "spacing": spacing(n),
            "bounty": int(st["bounty"] * st["bounty_growth"] ** (n - 1)),
            "armor": st["armor"],
        }],
        "clear_bonus": CLEAR_BONUS + CLEAR_BONUS_STEP * (n - 1),
    } for n in range(1, WAVES + 1)]
    return {"start_gold": st["start_gold"],
            "tower": TOWER, "kill_zone": KILL_ZONE, "efficiency": EFFICIENCY, "waves": waves}


if __name__ == "__main__":
    out_dir = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "docs/data")
    for stage in STAGES:
        p = out_dir / f"stage-{stage}.json"
        p.write_text(json.dumps(spec(stage), indent=2) + "\n", encoding="utf-8")
        print(f"{p}: 30웨이브, 적 1110마리, 시작 골드 {STAGES[stage]['start_gold']}")
