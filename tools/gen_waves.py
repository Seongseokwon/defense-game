#!/usr/bin/env python3
"""docs/data/waves.json 을 공식에서 생성한다.

웨이브별 스폰 간격(점점 좁아진다)은 커브 체커의 wave_gen 형식으로 표현할 수 없어서
명시적인 waves 배열을 만든다. 생성된 waves.json 은 커밋되어 있으므로, 체커를 돌리려고
이 스크립트를 먼저 실행할 필요는 없다.

수치의 근거와 플레이 의미: docs/features/wave-economy/design.md
"""
import json, pathlib, sys

WAVES = 30
HP, HP_GROWTH = 52, 1.135          # 적 1마리 HP = HP * HP_GROWTH^(n-1)
COUNT, COUNT_STEP = 8, 2           # 마리 수 = COUNT + COUNT_STEP*(n-1)
SPACING_FIRST, SPACING_LAST = 0.9, 0.45   # 스폰 간격: 넓게 시작해 선형으로 좁아진다
SPEED = 2.0                        # 타일/초
BOUNTY, BOUNTY_GROWTH = 6, 1.08
CLEAR_BONUS, CLEAR_BONUS_STEP = 30, 6
START_GOLD = 400
TOWER = {"cost": 100, "dps": 20}   # 기준 타워
KILL_ZONE = 12                     # 타일
EFFICIENCY = 0.65                  # 사거리·쿨타임 손실을 반영한 실효 DPS 비율


def spacing(n: int) -> float:
    """웨이브 n의 스폰 간격(초). 1 -> SPACING_FIRST, WAVES -> SPACING_LAST."""
    t = (n - 1) / (WAVES - 1)
    return round(SPACING_FIRST + (SPACING_LAST - SPACING_FIRST) * t, 3)


def spec() -> dict:
    waves = []
    for n in range(1, WAVES + 1):
        waves.append({
            "groups": [{
                "hp": round(HP * HP_GROWTH ** (n - 1)),
                "count": COUNT + COUNT_STEP * (n - 1),
                "speed": SPEED,
                "spacing": spacing(n),
                "bounty": int(BOUNTY * BOUNTY_GROWTH ** (n - 1)),
            }],
            "clear_bonus": CLEAR_BONUS + CLEAR_BONUS_STEP * (n - 1),
        })
    return {"start_gold": START_GOLD, "tower": TOWER, "kill_zone": KILL_ZONE,
            "efficiency": EFFICIENCY, "waves": waves}


if __name__ == "__main__":
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "docs/data/waves.json")
    out.write_text(json.dumps(spec(), indent=2) + "\n", encoding="utf-8")
    print(f"{out}: {WAVES} waves, 적 {sum(w['groups'][0]['count'] for w in spec()['waves'])}마리")
