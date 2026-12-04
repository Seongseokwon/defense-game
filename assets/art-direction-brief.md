# Art direction brief — Crystal Lane

**승인일:** 2026-12-04 · [GDD](../docs/GDD.md) · 시드: `assets/seeds/arrow-t1.png`

이 문서의 모든 수치는 **실제 생성물 3장을 측정해서** 나온 것이다(화살탑 v1/v2, 그런트 v1). 추측이 아니다.

## Game frame

- **Player fantasy:** 왼쪽 수정 구슬을 지키며 오른쪽에서 밀려오는 웨이브를 막는다
- **Core verbs:** 설치 · 강화 · 소환 · 카드 선택
- **Engine and renderer:** Phaser 4 + TypeScript, WebGL 2D 스프라이트 (D-002)
- **Target platforms:** 웹(데스크톱·모바일 브라우저) → 앱(Capacitor) → Steam(데스크톱 래핑)
- **Camera/view/facing:** 정사영 측면 고정. **타워·아군은 오른쪽을 본다. 적은 왼쪽으로 진행한다**
- **Native viewport:** 가로. 타일 격자 32px, 레인 폭 4~6타일
- **Typical asset size on screen:** 타워 64×64, 적 48×48, 유닛 64×64

## Visual system

- **Shape language:** 뭉툭하고 단순한 기하. 내부 디테일 최소. 적은 둥글고 웅크린 덩어리, 아군 구조물은 각지고 수직
- **Silhouette priorities:** 역할이 실루엣만으로 읽혀야 한다. 타워는 무기 형태, 유닛은 방패, 적은 머리/등 실루엣
- **Value structure:** **받침은 어둡게, 역할 요소는 밝게.** 플레이어의 시선이 게임 정보(역할 색)로 가야 한다
- **Palette roles and exact swatches:**

  | 역할 | 색 |
  |---|---|
  | 아웃라인 | `#1a1420` |
  | 하이라이트 | `#fff8e0` |
  | **석재(받침)** | `#8e867a` `#635c52` `#3f3a34` |
  | 목재 | `#c88a4a` `#8a5a2e` |
  | 금속 | `#cdd4dc` `#8a95a3` |
  | 피부 | `#e8b48a` `#b07a52` |
  | **적(보라)** | `#8a4a7a` `#5e3052` |
  | 화살탑 | `#ffd24a` `#e8a62e` `#a66a1c` |
  | 대포탑 | `#ff8c3a` |
  | 빙결탑 | `#4ad8d0` |
  | 대공탑 | `#5aa8ff` |
  | 철갑탄 | 금속 색 사용 |

  **아군은 노랑·금속 계열, 적은 보라.** 레인 목업에서 이 대비가 48px에서도 즉시 갈리는 것을 확인했다.
- **Materials:** 플랫 채색만. 면 안에서 명암 변화 없음
- **Edge/line treatment:** 모든 실루엣과 주요 내부 형태에 **균일한 두꺼운 아웃라인**. 두께 공식 아래 참조
- **Lighting:** 광원 없음. 캐스트 라이트·AO·베벨 없음
- **Detail density:** 극히 낮다. 타워 받침은 석재 블록 4개까지, 그런트는 내부 형태 5개까지
- **Motion character:** **그려진 프레임 없음.** 반동·스쿼시·히트스톱을 코드 트윈으로 구동한다(에셋 170 → 68 감축의 핵심)
- **Explicit exclusions:** 그라디언트, 텍스처, 노이즈, 드롭섀도, 글로우, 생성된 글자·로고

## Technical contract

- **Asset dimensions:** 타워·유닛 64×64, 적 48×48. **전부 4의 배수**(BC/ETC2는 4×4 블록 압축, WebGL 압축 텍스처가 특히 엄격)
- **Alpha/background:** 1비트 알파. 본체 완전 불투명, 반투명 에지 금지
- **Grid/tile:** 32px 타일. **격자선·건설 가능 표시·배치 고스트는 전부 코드 오버레이**이고 아트에 넣지 않는다
- **Anchor/pivot:** 하단 중앙. 바닥이 평평해야 한다
- **Filtering:** nearest, 밉맵 없음, 정수 카메라 스케일
- **Color space:** sRGB (컬러 텍스처만)
- **Budget:** 파일당 **24색 이하**(`--max-colors 24` 게이트)
- **Naming:** `assets/sprites/<종류>/<이름>-<크기>.png`

### 아웃라인 두께 공식 (측정으로 도출)

```
소스 아웃라인 비율 = 원하는 아웃라인 px ÷ 목표 해상도 px

64px 목표, 3px 아웃라인 → 1/20   (검증: 소스 40px → 64px에서 2.11px)
48px 목표, 3px 아웃라인 → 1/16   (검증: 소스 60px → 48px에서 2.50px)
```

**1/20보다 얇으면 64px에서 사라진다** — 첫 시도는 21px(1/53)였고 64px에서 1.20px로 소실됐다.
**아웃라인 두께는 목표 해상도에 종속된다.** 같은 소스를 64px과 96px에 함께 쓸 수 없다(96px에서 3.16px로 과해진다).

## 파이프라인

```bash
python tools/normalize_sprite.py <생성물>.png --size 64 --out-dir assets/sprites/towers
python <skill>/scripts/asset_report.py assets/sprites/towers/*.png \
    --expect-size 64x64 --require-alpha --max-colors 24 --json      # exit 0 필수
python tools/bg_check.py assets/sprites/towers/arrow-t1-64.png      # 합성 이미지를 눈으로
```

AI 출력은 그대로 쓸 수 없다. 측정된 결함 세 가지를 `normalize_sprite.py`가 처리한다 —
희미한 광역 헤일로(바운딩 박스 13~42% 부풀림), 본체 알파 253~254, 안티앨리어싱으로 인한 37,000색.
**헤일로와 반투명은 프롬프트로 막히지 않는다.** 시도했고 거의 안 줄었다(42% → 37%).

## Visual target

- **승인된 시드:** `assets/seeds/arrow-t1.png` (화살탑 T1, 1234×1238)
- **생성 시 반드시 이 시드를 참조 이미지로 함께 넣는다.** 직전 출력이 아니라 매번 시드에서 — 직전 출력에서 편집하면 드리프트가 누적된다
- **합격 예:** 화살탑 v2(아웃라인 2.11px, 19색), 그런트 v1(2.50px, 20색, 헤일로 13%)
- **불합격 예:** 화살탑 v1 — 아웃라인 1.20px로 64px에서 소실, 석재가 단일 밝은 톤이라 밝은 타일 위에서 묻혔다
- **네이티브 스케일 확인:** `assets/wip/fam/lane-mock.png` (타워 1기 + 그런트 6마리를 어두운 레인·밝은 흙길에 합성)
- **승인:** 2026-12-04

## Open questions

- `[ASSUMPTION]` 석재 어두운 램프(`#8e867a` `#635c52` `#3f3a34`)는 **기존 스프라이트를 색 치환해서 검증**했고, 아직 그 색으로 직접 생성하지는 않았다
- 팔레트 17색이 타워 5종 + 적 6종 + 유닛 4기를 다 커버하는지는 유닛 1기를 더 봐야 안다
- `normalize_sprite.py`는 **파일별로 양자화**한다. 진짜 공용 팔레트를 쓰려면 고정 팔레트 모드가 필요하다 — 안 그러면 68개가 68개의 개별 팔레트를 갖는다
- 적 6종을 형태로만 구분할지, 보라 안에서 색조를 나눌지
