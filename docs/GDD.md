# Crystal Lane (가제) — Game Design Document

**Version:** 0.2 · **Updated:** 2026-12-04 · [Features](#feature-index) · [Decisions](#decisions) · [Change log](#change-log)

## Summary

가로형 레인 디펜스. 화면 왼쪽에는 지켜야 할 수정 구슬과 방어 유닛이 있고, 적은 오른쪽에서 레인을 따라 밀려온다. 플레이어는 벌어들인 골드로 레인 옆 슬롯에 타워를 세우고 강화하며, 웨이브를 클리어할 때마다 카드 3장 중 1장을 골라 타워와 소환 유닛을 키우고, 특정 카드 조합을 모으면 스페셜 능력이 열려 도감에 영구 기록된다. 5웨이브마다 주사위를 굴리는데, 내 쪽 버프가 걸릴 수도 있고 적군 웨이브가 강화될 수도 있다. 30웨이브를 버티면 1런 클리어, 수정 구슬의 라이프가 0이 되면 런이 끝난다.

| | |
|---|---|
| Genre and camera | 레인 타워 디펜스 / 2D 사이드뷰 고정 카메라 |
| Audience | 캐주얼~코어 중간. TD·로그라이트 경험자, 모바일 세로보다 가로 플레이 선호층 |
| Platforms and input | 웹(데스크톱+모바일 브라우저, 가로) 우선 → 앱(Capacitor) → Steam(데스크톱 래핑). 마우스/터치, 게임패드는 later |
| Session | 1런 = 30웨이브, 적 1110마리. **1x 기준 11~16분** — 11분은 매 웨이브 START를 바로 누를 때, 16분은 빌드 10초를 매번 다 쓸 때. 기본 배속은 1x (D-006) |
| Engine | Phaser 4 + TypeScript. 게임 로직은 엔진 의존성 없는 순수 TS 시뮬레이션 코어로 분리 (D-002, D-004) |
| Scope | 소규모 상업 릴리즈. M1~M4가 웹 출시 범위 |
| References | Kingdom Rush(레인·타워 역할), Slay the Spire(웨이브 후 드래프트), Balatro(상한 있는 운 요소), Bloons TD(배속·조기 호출) |

## Pillars

1. **한 판은 15분 내외, 끝은 명확하다.** 30웨이브 고정 런, 1x에서 11~16분. 플레이어는 **START 버튼으로 언제든 다음 웨이브를 바로 시작**할 수 있고 기다릴 의무가 없다 — 런 길이를 줄이는 권한이 플레이어에게 있다. 무한 모드는 런 밖의 별도 모드로만 존재한다.
2. **빌드는 맵이 아니라 드래프트가 정한다.** 맵과 레인은 고정이고, 리플레이 가치는 카드 조합에서 나온다. 카드는 **타워와 소환 유닛** 중 어디를 키울지 가르고, 조합을 완성하면 스페셜 능력이 열린다. 랜덤 맵 생성에는 투자하지 않는다.
3. **운은 양방향이지만 유계다.** 카드·주사위는 가산이고 타입별 상한이 있다(D-005). 주사위는 적군을 강화할 수도 있지만 **그 칸에는 반드시 보상이 붙고 크기는 pressure 여유로 제한된다**(D-007) — 긴장은 만들되, 한 번의 굴림이 런을 끝내지는 않는다.
4. **수익화는 시간과 재시도를 팔고, 힘을 팔지 않는다.** 리워드 광고는 선택지(카드 1장 더 제시, 주사위 리롤)와 시간(2x 배속)만 준다. 배속은 게임 클럭 배수여서 적도 같이 빨라지므로 난이도를 낮추지 않는다. 도감은 **선택의 폭만** 늘리고 수치를 주지 않는다. Steam 프리미엄 버전과 밸런스가 동일해야 하므로, 스탯을 파는 IAP와 유료 카드 팩은 설계하지 않는다 (D-006).

## Core loop

```
웨이브 방어 → 골드 + 카드 1장 → 타워·소환 유닛 강화 → (조합 완성 시 스페셜 능력)
  → START로 바로 다음 웨이브 → 더 강하고 더 빽빽한 웨이브 → (5웨이브마다 양방향 주사위)
  → 반복 → 30웨이브 클리어 또는 라이프 0 → 도감 기록 → 다음 런
```

- **Seconds:** 타워가 자동 사격, 플레이어는 설치·강화·매각·타겟팅 변경 ([wave-economy](features/wave-economy/design.md))
- **Minutes:** 웨이브 클리어 → 카드 드래프트 ([card-draft](features/card-draft/design.md)), 5·10·15·20·25 웨이브에 주사위 ([dice-wave](features/dice-wave/design.md))
- **Session and between sessions:** 1런 1x 기준 11~16분. 런 사이에는 **도감 해금**(새 조합 재료가 풀에 추가)과 배속 해금만 있고, 스탯 영구 강화는 없다 (pillar 4)

## Feature index

| Feature | Status | Scope | Summary | Docs |
|---|---|---|---|---|
| Wave economy | designed | MVP | 30웨이브 HP/골드 커브, 라이프 20, 리크, 매각, 조기 호출, 배속 | [design](features/wave-economy/design.md) |
| Card draft | designed | MVP | 3장 중 1장. 대상(타워/소환 유닛)별 가산 스택 + 상한 + 조합 스페셜 능력 | [design](features/card-draft/design.md) |
| Dice wave | designed | MVP | 5웨이브마다 d6 2개. 양방향(적군 강화 16.7%, 보상 동반), 유계 | [design](features/dice-wave/design.md) |
| Towers | idea | MVP | 5종: 단일 DPS / 스플래시 / 슬로우 / 대공 / 방어관통. 티어 3단 업그레이드 | — |
| Summon units | idea | MVP | 수정 구슬 앞에 서는 아군 유닛. 카드의 두 번째 대상 클래스. 소환 비용·재소환 쿨다운·사망 처리 | — |
| Codex | idea | MVP | 조합 도감. 완성한 조합을 영구 기록하고 재료 카드를 다음 런 풀에 추가. 수치 보상은 없음 | — |
| Speed tiers | idea | MVP | 1x 기본 / 1.5x 스테이지 해금 / 2x 광고 버프 / 3x 회원권 (D-006) | — |
| Enemies | idea | MVP | 6종: 그런트 / 러너 / 장갑 / 비행 / 스웜 / 보스. 각자 게으른 빌드 하나를 응징 | — |
| Build HUD | idea | MVP | 빌드 메뉴, 다음 웨이브 프리뷰, 배속 토글, 타겟팅 선택 | — |
| Run save | idea | MVP | 런 중단 저장(브라우저 종료 복구) + 메타 해금 저장, 버전 마이그레이션 | — |
| Monetization | idea | MVP | 리워드 광고(카드 1장 추가, 주사위 리롤, 2x 배속 버프) + 광고 제거 IAP + **회원권**(3x 배속 등) | — |
| Meta unlocks | idea | later | 런 결과로 타워 해금. 카드 풀 확장은 Codex가 담당. 스탯 영구 강화는 없음 | — |
| Endless mode | idea | later | 30웨이브 이후 무한. 리더보드용 | — |
| Daily seed | idea | later | 날짜 시드 고정 런. 시드 RNG가 이미 전제 (D-004) | — |
| Localization | idea | later | ko/en. 인게임 문자열은 처음부터 키로 분리 | — |

## Screens and flow

`Boot → Title → Run ⇄ Pause → (Draft / Dice 오버레이) → Results → Title`

- **Title:** 런 시작, 메타 해금, 설정
- **Run:** 게임 본체. 빌드 페이즈와 웨이브가 같은 화면에서 이어진다 ([wave-economy](features/wave-economy/design.md))
- **Draft / Dice:** 게임 클럭을 멈추는 오버레이. 리워드 광고 슬롯이 여기 붙는다
- **Results:** 도달 웨이브, 선택한 카드 목록, 해금

## Milestones

1. **M1, 그레이박스 코어 루프:** wave-economy + 타워 2종 + 설치 · done when: 도형만으로 30웨이브를 끝까지 플레이할 수 있고, 커브 체커 결과와 실제 플레이 난이도가 같은 방향이다
2. **M2, 드래프트와 주사위:** card-draft + dice-wave + Summon units + Build HUD · done when: 타워 특화 / 유닛 특화 / 혼합 세 빌드로 30웨이브 클리어가 가능하고, 주사위 적군 강화 빈도(16.7%)가 스트레스가 아닌지 플레이로 확인된다
3. **M3, 콘텐츠와 밸런스:** 타워 5종, 적 6종, Codex 12조합, Run save · done when: 커브 체커 0 error, 지배적 타워 없음(한 타워만으로 25웨이브 이상 불가), 1런에 조합 2~3개 완성
4. **M4, 웹 출시:** 아트, 사운드, Monetization, Speed tiers, 웹 배포 · done when: 30웨이브(동시 적 최대 66마리, 스폰 간격 0.45초)에서 중급 안드로이드 브라우저 30fps 이상 · 데스크톱 60fps, 리워드 광고 동작
5. **M5, 앱/Steam 래핑:** Capacitor 앱스토어, Tauri 또는 Electron Steam 빌드 · done when: 동일 시뮬레이션 코어로 세 플랫폼 빌드가 나온다

## Decisions

| ID | Date | Decision | Alternatives considered | Why | Affects |
|---|---|---|---|---|---|
| D-001 | 2026-12-04 | F2P(리워드 광고 + 광고제거 IAP)를 기본 수익 축으로, Steam은 프리미엄 리패키지 → D-006에서 회원권 SKU 추가 | 전 플랫폼 프리미엄 유료; 웹 포털 라이선싱(Poki/CrazyGames 선금) | 웹→앱 순서 자체가 F2P 퍼널을 요구한다. 포털 라이선싱은 M4 이후 추가 수익으로 병행 가능 | Monetization, [dice-wave](features/dice-wave/design.md), [card-draft](features/card-draft/design.md) |
| D-002 | 2026-12-04 | Phaser 4 + TS로 만들고 **Unity 포팅 단계를 생략**. 앱은 Capacitor, Steam은 Tauri/Electron 래핑 | Godot 4(웹·데스크톱 네이티브 내보내기, 엔진 하나로 전 단계 커버); Unity WebGL 우선 | 웹 반복 속도와 로딩 용량이 F2P 퍼널을 좌우한다(Unity WebGL 초기 로딩이 가장 큰 이탈 요인). Unity 재작성 비용을 전부 제거 | 전체 |
| D-003 | 2026-12-04 | 고정 레인 1~3개. 미로(메이즈) TD 아님 | 메이즈 TD(타워가 경로를 만든다) | 경로 차단 검증·경로 재계산 버그 클래스를 전부 제거하고 웨이브 페이싱을 완전히 통제한다 | [wave-economy](features/wave-economy/design.md), Towers |
| D-004 | 2026-12-04 | 시뮬레이션 코어(순수 TS, 엔진 의존 0, 시드 RNG)와 렌더링(Phaser) 분리 | Phaser Scene 안에 로직 직접 작성 | 밸런스 체커를 코드로 돌릴 수 있고, 나중에 엔진을 바꿔도 재작성이 아니라 포팅이 된다. 데일리 시드의 전제 조건 | 전체 |
| D-005 | 2026-12-04 | 카드·주사위 효과는 가산 + 타입별 상한. 승법 스택 금지 | 승법 스택(빌드 폭발력 큼) | 승법이면 운 좋은 드래프트가 20웨이브를 무의미하게 만들고 운 나쁜 드래프트가 8웨이브에서 막힌다. 밸런스 커브 자체가 성립하지 않는다 | [card-draft](features/card-draft/design.md), [dice-wave](features/dice-wave/design.md) |
| D-006 | 2026-12-04 | 배속을 4단으로 가르고 수익화에 연결: **1x 기본 / 1.5x 스테이지 해금 / 2x 리워드 광고 버프(시간제) / 3x 회원권**. 회원권을 광고제거 IAP와 별개의 세 번째 SKU로 추가 | 배속 전부 무료(다른 곳에서 수익화); 2x까지 무료 + 3x만 유료 | 배속은 게임 클럭 배수라 적도 같이 빨라진다 — 난이도를 낮추지 않으므로 "시간을 파는 것"이고 pillar 4를 지킨다. 1.5x는 **진행 보상이지 수익화가 아니다**(세 단계가 하나의 유료 계단으로 읽히지 않게 하는 장치). **Steam 프리미엄 버전은 3x를 구매에 포함한다** `[ASSUMPTION]` — 회원권이 없는 플랫폼에서 페이싱이 달라지면 pillar 4의 "밸런스 동일" 약속이 깨지기 때문 | [wave-economy](features/wave-economy/design.md) rule 8b, Monetization, Speed tiers |
| D-007 | 2026-12-04 | 주사위를 **양방향**으로 바꾼다: 합계 2·3·4(16.7%)가 적군을 강화하되 **보상을 동반**하고, 버프 크기는 **+20% 상한**, 30웨이브는 주사위 제외 | 업사이드만(이전 설계); 보상 없는 순수 디버프 | 확률 자체가 재미 요소가 되려면 양쪽이 필요하다. 단 **순손실 칸이 있으면 리롤 광고가 "우리가 입힌 피해를 돈으로 되사는" 구조**가 되어 pillar 4를 위반한다 → 보상 동반이 수익화 구조상 필수. +20%와 30웨이브 제외는 커브 체커로 도출(25웨이브 0.76→0.92 ok, 30웨이브 0.93→1.11 벽) | [dice-wave](features/dice-wave/design.md), Monetization |

## Open questions

- **Assumptions to confirm:**
  - `[ASSUMPTION]` 1.5x를 여는 "특정 스테이지"가 어디인가 (1스테이지 클리어 제안), 2x 광고 버프의 지속 시간
  - `[ASSUMPTION]` **Steam 프리미엄에 3x를 포함**하는가 (D-006). 포함하면 PC가 모바일이 빌리는 것을 공짜로 갖고, 제외하면 두 버전의 페이싱이 달라진다 — 전자를 제안
  - `[ASSUMPTION]` 주사위 적군 강화 확률 16.7%와 버프 상한 +20% (D-007). 이 두 숫자가 주사위 기능의 성패를 가른다
  - `[ASSUMPTION]` 조합 12개, 카드 조합 재료 2~3장, 선택형 카드 30%
  - `[ASSUMPTION]` 라이프 20, 빌드 페이즈 10초, 매각 환불 70% — [wave-economy](features/wave-economy/design.md)의 Numbers에 있음
  - `[ASSUMPTION]` 리크 1마리 = 라이프 1. 보스는 라이프 5
- **Risks:**
  - **"steam 같은 콘솔게임"이 문자 그대로 Switch/PS/Xbox라면 D-002가 뒤집힌다.** 웹 래핑은 콘솔에 올라가지 않는다. Steam/PC를 뜻한 것이라면 현재 결정 유지. 확인 필요
  - **도감이 "수치 보상"으로 미끄러지는 것**이 이 설계의 가장 큰 구조적 리스크다. 도감 완성도로 스탯을 주면 신규 플레이어가 영구히 불리해지고 pillar 4가 무너진다. 도감은 기록 + 풀 확장 + 치장만 — 이 선을 넘자는 제안이 나올 때마다 pillar 4와 [card-draft](features/card-draft/design.md)의 Non-goals를 근거로 거절할 것
  - **소환 유닛이 새 시스템이라 M2 범위가 커졌다.** 카드의 대상 클래스가 둘이면 상한 관리와 밸런스 검증도 두 배다. 유닛이 재미없다고 판명되면 카드를 전부 타워 대상으로 되돌리는 것이 후퇴 경로 — 그때 대상 클래스별 상한(card-draft rule 4a)만 지우면 된다
  - 카드 드래프트 × 웨이브 커브가 이 설계의 최대 밸런스 리스크. 커브는 드래프트 없이 통과하도록 튜닝했고(0 error), 중위 드래프트는 안전 마진으로 둔다 — 실제 플레이로만 검증 가능(M2)
  - 리워드 광고 네트워크 미정: 웹은 CrazyGames/Poki SDK vs AdSense, 앱은 AdMob. 광고 SDK 호출은 시뮬레이션 코어 밖에 둬서 교체 가능하게 유지
  - **30웨이브가 동시 적 66마리를 보낸다** ([wave-economy](features/wave-economy/design.md)의 `적 수` 참조). 모바일 브라우저 성능 상한이 여기서 결정되므로 M1 그레이박스에서 도형 66개 + 투사체로 먼저 측정해야 한다. 못 버티면 적 수 증가량을 줄이는 대신 HP 성장률을 올리고 커브를 다시 스윕한다
  - 아트 방향 미정. 가로 레인 + 수정 구슬 실루엣이 썸네일에서 읽히는지가 웹 포털 CTR을 좌우

## Change log

**0.2 (2026-12-04):** START 버튼으로 즉시 다음 웨이브 + 스폰 간격 축소로 긴박함(wave-economy rule 1·3b), 배속 4단 해금(D-006), 카드 대상 클래스·조합 스페셜·도감(card-draft rule 4·5·5b), 주사위 양방향(D-007). 커브 재스윕(pressure 0.62~0.93). Summon units / Codex / Speed tiers 인덱스 행 추가.
**0.1 (2026-12-04):** 첫 초안. wave-economy, card-draft, dice-wave 설계. D-001~D-005 기록.
