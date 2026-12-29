# 픽시 질주

고정기어 자전거로 도심의 차와 장애물 사이를 뚫고 제한시간 안에 배달하는 3D 웹 게임입니다. 기획은 [docs/기획서.md](docs/기획서.md)에 있습니다.

## 실행

빌드 과정이 없습니다. ES 모듈을 쓰기 때문에 파일을 바로 열지 말고 서버로 여세요.

```
npm start          # http://localhost:8080
python3 -m http.server 8080   # Node가 없을 때
```

GitHub Pages에서는 저장소 설정의 Pages에서 `main` 브랜치, `/ (root)`를 고르면 그대로 배포됩니다.

## 조작

| 키 | 동작 |
|---|---|
| W | 페달 밟기 |
| S | 다리로 버티기 |
| A / D | 좌우 조향 |
| Space | 스키드. 짧게 끊으면 풀 때 잠깐 가속 |
| Shift | 댄싱. 체력을 쓰고 빨라짐 |
| Esc / R / M | 일시정지 / 다시 시작 / 소리 |

방향키도 됩니다.

## 코드

| 파일 | 내용 |
|---|---|
| `src/sim.js` | 물리, 교통, 충돌, 점수. 화면과 분리된 순수 로직 |
| `src/world.js` | 도로 경로와 도심 |
| `src/bike.js`, `src/actors.js`, `src/fx.js` | 자전거와 라이더, 차와 보행자, 효과 |
| `src/audio.js` | 합성 효과음과 음악 |
| `src/garage.js` | 기록 저장과 해금 |
| `src/main.js` | 입력, 화면, 진행 |

## 검증

```
npm test                              # 규칙 테스트
node test/balance.js                  # 봇으로 기어별 난이도 확인
node test/shots.cjs <출력 폴더>        # 봇이 달리는 화면 촬영 (Playwright 필요)
```

3D 모델 출처는 [assets/CREDITS.md](assets/CREDITS.md)에 있습니다. 모두 CC0입니다.
