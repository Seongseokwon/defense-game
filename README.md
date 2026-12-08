# Crystal Lane (가제)

가로형 레인 타워 디펜스. 화면 왼쪽의 수정 구슬을 지키고, 오른쪽에서 레인을 따라 밀려오는 30웨이브를 막는다.
웨이브를 클리어할 때마다 **카드 3장 중 1장**을 골라 타워와 소환 유닛을 키우고, 카드 조합을 완성하면 스페셜 능력이 열려 **도감**에 기록된다.
런 밖에서는 **소환석**으로 유닛을 사고 영구 강화하며, 스테이지를 올려간다.
5웨이브마다 **주사위**를 굴리는데 — 내 쪽 버프가 걸릴 수도 있고, 적군 웨이브가 강화될 수도 있다.

- **플랫폼:** 웹 우선 → 앱(Capacitor) → Steam(데스크톱 래핑)
- **엔진:** Phaser 4 + TypeScript. 게임 로직은 엔진 의존성 없는 순수 TS 시뮬레이션 코어로 분리
- **1런:** 30웨이브, 1x 기준 11~16분 (START 버튼으로 대기 없이 진행 가능)

## 현재 상태

**M2 그레이박스 + 스프라이트 적용 완료.** 드래프트·주사위·소환 유닛·HUD·조합 도감이 동작하고, 화면의 모든 요소를 실제 스프라이트로 그린다. 조합 12종 판정과 도감(미발견·힌트·발견, 첫 발견 기록·소환석 보상 IndexedDB 저장)까지 연결했고, 조합 스페셜 효과와 변종 카드는 후속이다. M2 완료 조건 중 남은 것은 주사위 적군 강화 빈도 체감 플레이테스트다([GDD](docs/GDD.md) 0.19~0.26).

`npm install && npm run dev` → http://localhost:5173 · 조작: 1~5 타워 선택, 클릭 설치, 타워 클릭 후 U 업그레이드, Space START, F 배속(개발용), P 일시정지, C 조합 도감(일시정지·타이틀·결과 화면), B 폭탄, `?wave=30&gold=99999`로 후반 테스트, `?units=`로 편성, `?stage=2`로 2스테이지. `npm test`로 시뮬레이션 코어·경로 차단·커브 완주 검사. M1 검증 결과는 [docs/playtests/m1-bot.md](docs/playtests/m1-bot.md).

**에셋:** 에셋 이슈 78개(#1 아래 카테고리 12개)를 **전부 생성·검수했다(2026-12-07)**. 게임용 스프라이트 90장(`assets/sprites/`), AI 생성 원본(`assets/source/`), 마케팅 키 아트·앱 아이콘·Android 적응형 아이콘(`assets/marketing/`). 후속 작업 #96에서 카드·도감·주사위를 화면에 연결하고, 초기 스프라이트 28장을 고정 팔레트로 재정규화하고, 키 아트를 다시 만들었다. 규칙과 파이프라인은 [art-direction-brief](assets/art-direction-brief.md).

| | |
|---|---|
| [docs/GDD.md](docs/GDD.md) | 기획서 — 필러, 코어 루프, 피처 인덱스, 마일스톤, 결정 로그 |
| [assets/art-direction-brief.md](assets/art-direction-brief.md) | 아트 디렉션 — 팔레트, 아웃라인 공식, 정규화·검수 파이프라인, 에셋 현황 |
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

다음 단계: M2 남은 조건(주사위 빈도 플레이테스트), 그다음 M3(콘텐츠와 밸런스, 조합 스페셜 효과·변종 카드 포함).
모바일 성능은 M1에서 실측했다 — 아이폰 3x에서 동시 94마리(1스테이지 최대) 60fps. 측정: `npm run dev -- --host` 후 폰에서 `?stress=1`.

## Vercel 수동 배포

`vercel.json`은 모든 브랜치의 Git 자동 배포를 끈다. 기존 Vercel 프로젝트에 Git 저장소가 연결돼 있으면 **Settings → Git**에서 연결을 해제해, 이 설정을 포함하지 않은 브랜치의 푸시도 배포를 시작하지 않도록 한다. CLI의 프로젝트 연결은 아래 명령으로 설정한다.

처음 한 번 저장소 루트에서 로그인하고 배포할 Vercel 프로젝트를 선택한다. 기존 주소를 유지하려면 기존 프로젝트를 선택한다.

```bash
npx vercel login
npx vercel link
```

배포할 커밋을 체크아웃한 뒤 아래 명령을 실행하면 운영 주소에 반영된다. Vercel은 Node.js 24에서 `npm run build`를 실행하고 `dist/`를 서빙한다.

```bash
npx vercel deploy --prod
```

## 밸런스 검증

수치의 원본은 `tools/gen_waves.py`이고 `docs/data/stage-N.json`을 생성한다. **판정은 시뮬레이션 커브**다(D-025, D-026): 기준 빌드는 **미로 없는 혼합 빌드**(업그레이드로 30웨이브를 깨야 한다). 화살탑만 / 미로 빌드도 함께 보여 준다. 실제 시뮬레이션 코어를 돌려, 웨이브마다 첫 리크가 나는 HP 배율의 역수를 pressure로 낸다. 목표 밴드 0.6~0.95, 주사위 웨이브(5·10·15·20·25)는 0.79 이하(+20% 버프 여유).
웨이브 HP·수입·스폰 간격은 **한 묶음**이다 — 건드렸으면 **반드시 다시 돌릴 것.**

```bash
python3 tools/gen_waves.py                                            # 수치를 바꿨을 때만
node --experimental-strip-types tools/sim_curve.ts stage-1           # 시뮬레이션 커브 (판정)
node --experimental-strip-types tools/sim_curve.ts stage-2
npm test                                                              # 미로 기준 빌드 30웨이브 완주 포함
```

현재: 미로 없는 기준 빌드가 두 스테이지 모두 30웨이브 완주(밴드 밖 5 / 3개). 화살탑만 빌드는 22 / 19웨이브에서 진다(D-028). 타워별 실효 효율은 `node --experimental-strip-types tools/tower_eff.ts`. 2스테이지는 미로 불가 맵(`?stage=2`).

> 외부 커브 체커(`~/.claude/skills/tower-defense/scripts/td_curve_check.py`)는 참고용이다. kill_zone 상수 하나라 미로 길이 변화를 표현 못 해서 웨이브별 모양이 시뮬레이션과 다르다(현재 0 error, 후반 저압 경고 1개).

## 라이선스

미정.
