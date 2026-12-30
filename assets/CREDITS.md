# 3D 모델 출처

아래 표의 모델은 모두 CC0 1.0(퍼블릭 도메인)이며 [Kenney](https://kenney.nl)가 만들었습니다.
파일은 npm 패키지 `@nice2dev/assets-3d-games` 1.1.0에 실린 glb 변환본을 썼습니다.

| 폴더 | 원본 팩 |
|---|---|
| `cars/` | [Car Kit 3.1](https://kenney.nl/assets/car-kit) |
| `city/` | [City Kit Commercial 2.1](https://kenney.nl/assets/city-kit-commercial) |
| `roads/` | [City Kit Roads 2.2](https://kenney.nl/assets/city-kit-roads) |
| `nature/`(바위) | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) |
| `people/` | [Mini Characters 1.0](https://kenney.nl/assets/mini-characters) |

`people/characters.glb`는 npm 패키지 `@netforge/asset-library-files` 0.2.0의 변환본에서 12명을 관절별 조각으로 나누고 색을 정점에 구운 것입니다.

## 자전거

`bike/bike-road.glb`는 npm 패키지 [`munim-maps-vehicles`](https://www.npmjs.com/package/munim-maps-vehicles)의 `bike-road` 모델입니다. Apache License 2.0이며 전문은 `bike/LICENSE`에 있습니다. 앞뒤 바퀴, 크랭크, 조향부, 핸들바, 프레임으로 나누고 앞뒤 방향을 돌려 고쳐 썼습니다.

버스, 간판, 라이더의 팔다리, 딥림·트라이스포크·디스크 휠은 이 저장소의 코드로 만듭니다.

## 나무

`trees/trees.glb`: [Oak trees pack](https://sketchfab.com/3d-models/oak-trees-pack-17var-lods-seasons-gameready-a5e4e64f9f1d4089bdcc6170a9333393)과 [Pine trees pack](https://sketchfab.com/3d-models/pine-trees-pack-lowpoly-game-ready-lods-e1e9c07b8e2e445c943fec660beefba2), LOLIPOP([@lolipop_1707](https://sketchfab.com/lolipop_1707)) 작, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). npm 패키지 `com.mavrodiev.asset-library` 1.4.0에 실린 파일에서 한 그루씩 골라 크기를 맞추고, 텍스처를 줄이고, 참나무 잎은 단풍색을 입힐 수 있게 밝기만 남겼습니다.

## 하늘

[Poly Haven](https://polyhaven.com)의 CC0 1.0 HDRI입니다. 위쪽 절반만 남기고 지평선의 건물을 지운 뒤, 밝기를 x/(1+x)로 눌러 WebP로 담았습니다.

- `sky/day.webp`: [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky)
- `sky/sunset.webp`: [The Sky Is On Fire](https://polyhaven.com/a/the_sky_is_on_fire)
- `sky/snow.webp`: [Winter Lake 01](https://polyhaven.com/a/winter_lake_01)

## 서울 지도

- `seoul/*.json`: © OpenStreetMap contributors, Overture Maps Foundation (https://overturemaps.org). [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)을 따릅니다. 이 파일을 고쳐 배포할 때도 같은 라이선스와 출처 표시가 필요합니다.
- 높이: AWS Terrain Tiles(Mapzen, SRTM 등 공개 자료)
