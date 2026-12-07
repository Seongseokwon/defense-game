# 마케팅 아트 생성 기록

| 날짜 | 이슈 | ChatGPT 원본 | 실제 사용 파일 |
|---|---|---|---|
| 2026-12-07 | #100 | `keyart.png` | `../../marketing/keyart.png` |
| 2026-12-07 | #101 | `appicon-foreground.png` | `../../marketing/appicon-foreground-1024.png` |

- #100은 `arrow-t1.png`, `grunt.png`, `crystal-96.png`를 시드로 레인 전투 장면을 새로 생성했다. 피부색 얼굴과 나무 곤봉, 둥근 구슬, 끊기지 않는 외곽선, 텍스트 없는 상단 로고 공간을 지정했다. `python3 tools/export_keyart.py`로 18색 고정 팔레트를 적용했다.
- #101은 `arrow-t1.png`, `crystal-96.png`, 기존 `appicon-1024.png`를 참조해 전경을 별도 생성했다. 투명한 정사각 캔버스에 크림색 반사가 있는 둥근 청록 구슬과 금색 받침·어두운 석재만 지정했다. `python3 tools/export_adaptive_icon.py`로 안전 원, 1비트 알파, 고정 팔레트를 적용하고 단색 배경을 출력했다.
- 기존 일반 아이콘은 #91 결과물을 그대로 사용한다. #91의 ChatGPT 원본은 저장소에 보관되어 있지 않다.
- 두 결과는 개별 이미지 생성 요청에서 시드부터 생성했다. 이슈에 적힌 별도 ChatGPT 대화 개설 대신 작업 세션에서 독립 호출로 실행했다.
