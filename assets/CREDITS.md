# 3D 모델 출처

자전거를 뺀 나머지는 모두 CC0 1.0(퍼블릭 도메인)이며 [Kenney](https://kenney.nl)가 만들었습니다.
파일은 npm 패키지 `@nice2dev/assets-3d-games` 1.1.0에 실린 glb 변환본을 썼습니다.

| 폴더 | 원본 팩 |
|---|---|
| `cars/` | [Car Kit 3.1](https://kenney.nl/assets/car-kit) |
| `city/` | [City Kit Commercial 2.1](https://kenney.nl/assets/city-kit-commercial) |
| `roads/` | [City Kit Roads 2.2](https://kenney.nl/assets/city-kit-roads) |
| `nature/` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) |
| `people/` | [Mini Characters 1.0](https://kenney.nl/assets/mini-characters) |

`people/characters.glb`는 npm 패키지 `@netforge/asset-library-files` 0.2.0의 변환본에서 12명을 관절별 조각으로 나누고 색을 정점에 구운 것입니다.

## 자전거

`bike/bike-road.glb`는 npm 패키지 [`munim-maps-vehicles`](https://www.npmjs.com/package/munim-maps-vehicles)의 `bike-road` 모델입니다. Apache License 2.0이며 전문은 `bike/LICENSE`에 있습니다. 앞뒤 바퀴, 크랭크, 조향부, 핸들바, 프레임으로 나누고 앞뒤 방향을 돌려 고쳐 썼습니다.

버스, 간판, 라이더의 팔다리, 딥림·트라이스포크·디스크 휠은 이 저장소의 코드로 만듭니다.

## 서울 지도

- `seoul/map.json`: © OpenStreetMap contributors, Overture Maps Foundation (https://overturemaps.org). [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)을 따릅니다. 이 파일을 고쳐 배포할 때도 같은 라이선스와 출처 표시가 필요합니다.
- 높이: AWS Terrain Tiles(Mapzen, SRTM 등 공개 자료)
