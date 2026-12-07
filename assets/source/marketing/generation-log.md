# 마케팅 아트 생성 기록

| 날짜 | 이슈 | ChatGPT 원본 | 실제 사용 파일 |
|---|---|---|---|
| 2026-12-07 | #100 | `keyart.png` | `../../marketing/keyart.png` |
| 2026-12-07 | #101 | `appicon-foreground.png` | `../../marketing/appicon-foreground-1024.png` |

- #100 재검수에서 `arrow-t1.png`, `grunt.png`, `crystal-96.png`와 게임 스프라이트를 배열한 참조 시트를 사용해 레인 전투 장면을 다시 생성했다.
- 참조 시트에는 `units/archer-64.png`, `units/shield-64.png`, `units/hero-64.png`, `enemies/boss-48.png`, `towers/cannon-64.png`, `towers/arrow-64.png`, `env/crystal-96.png`, `enemies/grunt-48.png`, `env/portal-96.png`를 담았다. 금색 궁수 후드와 망토, 어두운 석재, 회색 포신과 주황 띠, 곤봉을 든 뿔 투구 보스, 큰 금테 방패를 지정했다. `python3 tools/export_keyart.py`로 18색 고정 팔레트를 적용했다.
- #101은 `arrow-t1.png`, `crystal-96.png`, 기존 `appicon-1024.png`를 참조해 전경을 별도 생성했다. 투명한 정사각 캔버스에 크림색 반사가 있는 둥근 청록 구슬과 금색 받침·어두운 석재만 지정했다. `python3 tools/export_adaptive_icon.py`로 안전 원, 1비트 알파, 고정 팔레트를 적용하고 단색 배경을 출력했다.
- 기존 일반 아이콘은 #91 결과물을 그대로 사용한다. #91의 ChatGPT 원본은 저장소에 보관되어 있지 않다.
- 두 결과는 각각 시드에서 시작한 개별 이미지 생성 요청으로 만들었다.
