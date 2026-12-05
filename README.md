# Crystal Lane (가제)

가로형 레인 타워 디펜스. 화면 왼쪽의 수정 구슬을 지키고, 오른쪽에서 레인을 따라 밀려오는 30웨이브를 막는다.
웨이브를 클리어할 때마다 **카드 3장 중 1장**을 골라 타워와 소환 유닛을 키우고, 카드 조합을 완성하면 스페셜 능력이 열려 **도감**에 기록된다.
런 밖에서는 **소환석**으로 유닛을 사고 영구 강화하며, 스테이지를 올려간다.
5웨이브마다 **주사위**를 굴리는데 — 내 쪽 버프가 걸릴 수도 있고, 적군 웨이브가 강화될 수도 있다.

- **플랫폼:** 웹 우선 → 앱(Capacitor) → Steam(데스크톱 래핑)
- **엔진:** Phaser 4 + TypeScript. 게임 로직은 엔진 의존성 없는 순수 TS 시뮬레이션 코어로 분리
- **1런:** 30웨이브, 1x 기준 11~16분 (START 버튼으로 대기 없이 진행 가능)

## 현재 상태

**M1 그레이박스 플레이 가능** (도형만). `npm install && npm run dev` → http://localhost:5173 · 조작: 1~5 타워 선택, 클릭 설치, 타워 클릭 후 U 업그레이드, Space START, F 배속(개발용), `?wave=30&gold=99999`로 후반 테스트. `npm test`로 시뮬레이션 코어·맵 킬존 검사. M1 검증 결과는 [docs/playtests/m1-bot.md](docs/playtests/m1-bot.md).

| | |
|---|---|
| [docs/GDD.md](docs/GDD.md) | 기획서 — 필러, 코어 루프, 피처 인덱스, 마일스톤, 결정 로그 |
| [docs/features/wave-economy/design.md](docs/features/wave-economy/design.md) | 30웨이브 HP/골드 커브, 라이프, 리크, 배속 |
| [docs/features/card-draft/design.md](docs/features/card-draft/design.md) | 카드 드래프트 — 대상별 가산 스택 + 상한 + 조합 스페셜 + 도감 |
| [docs/features/dice-wave/design.md](docs/features/dice-wave/design.md) | 주사위 웨이브 — 양방향(적군 강화 포함) 유계 테이블 |
| [docs/features/summon-units/design.md](docs/features/summon-units/design.md) | 소환 유닛 — 주인공 + 상점 3기, 영구 강화, 골드 소환·부활, 편성 3기 |
| [docs/features/towers/design.md](docs/features/towers/design.md) | 타워 5종 — 건설 구역, 땅 크기, 적 우회, 3티어 |
| [docs/features/enemies/design.md](docs/features/enemies/design.md) | 적 6종과 30웨이브 구성 — 카운터 빌드 / 화살탑만 빌드 두 커브 |
| [docs/features/codex/design.md](docs/features/codex/design.md) | 도감 — 조합 12개, 첫 발견 보상 |
| [docs/features/speed-tiers/design.md](docs/features/speed-tiers/design.md) | 배속 4단 — 획득 조건, 토글 |
| [docs/features/build-hud/design.md](docs/features/build-hud/design.md) | 런 화면 조작면 — 프리뷰, 배치, 패널 |
| [docs/features/run-save/design.md](docs/features/run-save/design.md) | 런 저장(입력 기록 재생) + 메타 저장 |
| [docs/features/monetization/design.md](docs/features/monetization/design.md) | 리워드 광고 3지면, 광고 제거, 회원권, Steam 프리미엄 |
| [docs/features/stages/design.md](docs/features/stages/design.md) | 스테이지 래더 — 스테이지별 시작 골드와 적 수치 |
| [docs/features/shop/design.md](docs/features/shop/design.md) | 상점 — 재화 3종(골드·소환석·훈장), 훈장 환전 |
| [docs/features/quests/design.md](docs/features/quests/design.md) | 퀘스트 — 일간 3 / 주간 5, 훈장 보상 |
| [docs/features/leaderboards/design.md](docs/features/leaderboards/design.md) | 랭킹 보드 — 주간 2종, 티어 보상 |
| [docs/features/endless-mode/design.md](docs/features/endless-mode/design.md) | 무제한 모드 — 바운티 1.095, 이론적 벽 59웨이브 |
| [docs/data/stage-1.json](docs/data/stage-1.json) · [stage-2.json](docs/data/stage-2.json) | 밸런스 수치의 단일 소스 (`tools/gen_waves.py`가 생성) |

다음 단계는 **M1 그레이박스**: 도형만으로 30웨이브를 끝까지 플레이할 수 있게 만들고,
동시 적 66마리의 모바일 브라우저 성능을 실측한다.

## 밸런스 검증

`docs/data/stage-N.json`은 `tools/gen_waves.py`가 공식에서 생성하고, [Claude Code tower-defense 스킬](https://docs.claude.com/en/docs/claude-code/skills)의 커브 체커로 검증한다.
웨이브 HP·수입·스폰 간격은 **한 묶음**이다 — 하나만 바꾸면 중반이 늘어지거나 후반이 벽이 된다. 건드렸으면 **반드시 체커를 다시 돌릴 것.**

```bash
python tools/gen_waves.py                                              # 수치를 바꿨을 때만
python ~/.claude/skills/tower-defense/scripts/td_curve_check.py docs/data/stage-1.json
python ~/.claude/skills/tower-defense/scripts/td_curve_check.py docs/data/stage-2.json
```

현재: 두 스테이지 모두 `0 error / 0 warning` — 1스테이지 pressure 0.57~0.92, 2스테이지 0.59~0.95 (목표 밴드 0.6~0.95. 밴드 아래: 1스테이지 10웨이브(주사위 웨이브, 일부러 가볍게), 2스테이지 18웨이브. 2스테이지 3웨이브 0.95 tight). 첫 등장 혼합(D-022) 이후 화살탑만 쓰면 1스테이지 21 · 2스테이지 22웨이브에서 벽 — `python tools/gen_waves.py --arrow-only <dir>`

> 체커는 Claude Code 스킬 폴더에 있고 이 레포에 없다. 다른 사람이 클론하면 위 명령은 동작하지 않는다 — 협업자가 생기면 `tools/`로 복사해야 한다.

## 라이선스

미정.
