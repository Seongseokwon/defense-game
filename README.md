# Crystal Lane (가제)

가로형 레인 타워 디펜스. 화면 왼쪽의 수정 구슬을 지키고, 오른쪽에서 레인을 따라 밀려오는 30웨이브를 막는다.
웨이브를 클리어할 때마다 **카드 3장 중 1장**을 골라 빌드를 만들고, 5웨이브마다 **주사위**를 굴려 그 웨이브 한정 보너스를 받는다.

- **플랫폼:** 웹 우선 → 앱(Capacitor) → Steam(데스크톱 래핑)
- **엔진:** Phaser 4 + TypeScript. 게임 로직은 엔진 의존성 없는 순수 TS 시뮬레이션 코어로 분리
- **1런:** 30웨이브, 2x 배속 기준 약 12분

## 현재 상태

기획 단계. 코드는 아직 없다.

| | |
|---|---|
| [docs/GDD.md](docs/GDD.md) | 기획서 — 필러, 코어 루프, 피처 인덱스, 마일스톤, 결정 로그 |
| [docs/features/wave-economy/design.md](docs/features/wave-economy/design.md) | 30웨이브 HP/골드 커브, 라이프, 리크, 배속 |
| [docs/features/card-draft/design.md](docs/features/card-draft/design.md) | 카드 드래프트 — 가산 스택 + 상한 + 시너지 |
| [docs/features/dice-wave/design.md](docs/features/dice-wave/design.md) | 주사위 웨이브 — 유계 보너스 테이블 |
| [docs/data/waves.json](docs/data/waves.json) | 밸런스 수치의 단일 소스 |

다음 단계는 **M1 그레이박스**: 도형만으로 30웨이브를 끝까지 플레이할 수 있게 만들고,
동시 적 66마리의 모바일 브라우저 성능을 실측한다.

## 밸런스 검증

`docs/data/waves.json`의 수치는 [Claude Code tower-defense 스킬](https://docs.claude.com/en/docs/claude-code/skills)의 커브 체커로 검증한다.
웨이브 HP 커브나 수입 커브를 건드리면 **반드시 다시 돌릴 것** — 숫자 하나만 바꾸면 중반이 늘어지거나 후반이 벽이 된다.

```bash
python ~/.claude/skills/tower-defense/scripts/td_curve_check.py docs/data/waves.json
```

현재: `0 error / 0 warning`, 전 구간 pressure 0.60~0.89 (목표 밴드 0.6~0.95)

## 라이선스

미정.
