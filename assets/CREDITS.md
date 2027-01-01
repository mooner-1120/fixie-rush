# 3D 모델 출처

아래 표의 모델은 모두 CC0 1.0(퍼블릭 도메인)이며 [Kenney](https://kenney.nl)가 만들었습니다.
파일은 npm 패키지 `@nice2dev/assets-3d-games` 1.1.0에 실린 glb 변환본을 썼습니다.

| 폴더 | 원본 팩 |
|---|---|
| `cars/` | [Car Kit 3.1](https://kenney.nl/assets/car-kit) |
| `city/` | [City Kit Commercial 2.1](https://kenney.nl/assets/city-kit-commercial) |
| `roads/` | [City Kit Roads 2.2](https://kenney.nl/assets/city-kit-roads) |
| `nature/`(바위) | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) |

## 사람

`people/*.glb`와 `people/crowd/*.glb`(보행자용으로 줄인 것)는 [MakeHuman](http://www.makehumancommunity.org)의 몸, 옷, 피부, 신발 자료(CC0 1.0, Data Collection AB, Joel Palmius, Jonas Hauquier)로 만든 12명입니다. 머리 모양 가운데 셋은 커뮤니티 제작자 Margaret Toigo와 Elvaerwyn의 CC0 작품입니다. npm 패키지 `ara3d-data` 1.4.0에 실린 데이터를 읽어 체형을 정하고, 손을 쥐게 하고, 티셔츠와 머리 색을 바꾸고, 면을 줄이고, 게임 뼈대에 맞췄습니다.

## 자전거

`bike/parts.glb`의 바퀴, 크랭크, 페달, 안장, 드롭바는 [Road Bicycle](https://tevy.dev/models/road-bicycle)(tevy, CC0 1.0)에서 떼어 낸 것입니다. npm 패키지 `virtualbike` 0.4.1에 실린 파일을 썼습니다.

프레임 24종은 내려받은 모델이 아니라, 실제로 팔린 프레임의 공개된 지오메트리(각도와 길이)로 `src/frames.js`가 만듭니다. 관의 굵기와 단면, 포크 모양은 표에 없어 비슷하게 맞춘 것이고, 표에 없던 포크 오프셋(비고렐리, 비앙키, 키세나, 페더)과 로프로의 BB드롭은 흔한 값으로 채웠습니다. 탑튜브 기울기와 휨, 시트스테이가 붙는 자리, 색 배치도 서로 구별되게 꾸민 것입니다. 이름은 어떤 프레임인지 알리려고 적었을 뿐 이 게임은 각 브랜드와 관계가 없습니다. 프레임에는 모델 이름만 이 게임의 글꼴로 적었고, 각 브랜드의 실제 로고는 쓰지 않았습니다. 싯포스트는 프레임마다 어울리게 꾸민 것이고 실제 부품이 아닙니다. 다리가 짧은 라이더가 타면 각도와 바퀴 자리는 그대로 두고 헤드튜브와 시트튜브를 줄여 작은 크기처럼 만듭니다.

| 프레임 | 지오메트리 |
|---|---|
| 치넬리 비고렐리 (M, 2018) | [Bike Insights](https://bikeinsights.com/bikes/5becba6a9b3bf600168e1198-cinelli-vigorelli?version=2018). 스택과 리치는 탑튜브 550mm와 헤드튜브 136mm에서 계산 |
| 치넬리 티포 피스타 (M, 2018) | [Bike Insights](https://bikeinsights.com/bike-geometries/5becbd389b3bf600168e11fd-2018-cinelli-tipo-pista-base-m) |
| 비앙키 피스타 스틸 (55, 2010) | [Bike Insights](https://bikeinsights.com/bike-geometries/65e9b86d5ab7c0001a7facdc-2010-bianchi-pista-steel-55cm) |
| 엔진11 볼텍스 (M, 2021) | [Bike Insights](https://bikeinsights.com/bike-geometries/617f6856e9559f0025f343fb-2021-engine11-vortex-base-medium) |
| 돌란 프리커사 (54, 2024) | [Bike Insights](https://bikeinsights.com/bikes/5c590a4834edac00170c85ca-dolan-bikes-pre-cursa). 체인스테이, BB드롭, 오프셋은 58/60 값 |
| 어피니티 로프로 (M) | [Blue Lug](https://global.bluelug.com/affinity-cycles-lo-pro-track-frame-brick-red.html) |
| 어피니티 키세나 (M, 2024) | [Bike Insights](https://bikeinsights.com/bike-geometries/6625dca6e34f120022b802a9-2024-affinity-cycles-kissena-base-m) |
| 룩 875 매디슨 RS (M, 2020) | [Bike Insights](https://bikeinsights.com/bike-geometries/5e9107ddfbad240017ac8125-2020-look-cycle-875-madison-rs-base-m) |
| 스페셜라이즈드 랭스터 프로 (54, 2014) | [Bike Insights](https://bikeinsights.com/bike-geometries/609da9ab36b7f6002823eb26-2014-specialized-bicycles-langster-pro-540) |
| 후지 페더 (54, 2022/2023) | [2023](https://bikeinsights.com/bike-geometries/66c45500f4ff11001b375d9b-2023-fuji-bikes-feather-base-54), [2022](https://bikeinsights.com/bike-geometries/64731250e1d4cc0021f20378-2022-fuji-bikes-feather-base-54cm) |
| 후지 트랙 클래식 (54, 2014) | [Bike Insights](https://bikeinsights.com/bike-geometries/5ddd3445d4013f00173cc954-2014-fuji-bikes-track-classic-base-m54cm) |
| 치넬리 매시 히스토그램 (M, 2012-2016) | [Bike Insights](https://bikeinsights.com/bike-geometries/6b0ed1040e5780001b06d675-2012-2016-cinelli-mash-histogram-base-m) |
| 펠트 TK2 (54, 2017) | [Bike Insights](https://bikeinsights.com/bike-geometries/66e19e746060e2001a0f47cf-2017-felt-bicycles-tk2-base-54) |
| BMC 트랙머신 02 (M, 2022) | [Bike Insights](https://bikeinsights.com/bike-geometries/62554389dd76d500228c1a8c-2022-bmc-switzerland-trackmachine-tr02-base-m). 포크 오프셋은 L 값 |
| 스페셜라이즈드 알레 스프린트 트랙 (54, 2019) | [Bike Insights](https://bikeinsights.com/bike-geometries/5c4933726f4b210017d0167d-2019-specialized-bicycles-allez-sprint-track-base-54) |
| 서벨로 T4 (56, 2017) | [Bike Insights](https://bikeinsights.com/bike-geometries/68602620012ac7001b1a4de8-2017-cervelo-cycles-track-t4-56). 체인스테이는 다른 크기 값 |
| 아르곤 18 일렉트론 프로 RIO (M, 2024) | [Bike Insights](https://bikeinsights.com/bikes/662e47543fbca00021fa10e3-argon-18-electron-pro-rio) |
| 트렉 T1 (56, 2010) | [Bike Insights](https://bikeinsights.com/bike-geometries/5ecf0924a1faea0017e9b4de-2010-trek-bikes-t1-base-56cm) |
| 자이언트 옴니엄 (M, 2018) | [Bike Insights](https://bikeinsights.com/bike-geometries/6671b28b84e830001baf0fe0-2018-giant-bicycles-omnium-base-m). 포크 오프셋은 2016년 휠베이스에서 계산 |
| 아벤톤 마타로 (55, 2017) | [Bike Insights](https://bikeinsights.com/bike-geometries/5d60d86ba3265c001703c456-2017-aventon-bikes-mataro-base-55cm). 포크 오프셋은 흔한 값 |
| 스테이트 6061 블랙 라벨 v2 (57, 2019) | [Bike Insights](https://bikeinsights.com/bike-geometries/5c1a77ecd6603e0016bb6396-2019-state-bicycle-co-6061-black-label-v2-57). 제조사 표와 체인스테이, 오프셋이 다르다 |
| 봄트랙 니들 (M, 2019) | [Bike Insights](https://bikeinsights.com/bike-geometries/5cbcca61cc851600174ee52e-2019-bombtrack-bicycle-company-needle-base-m) |
| 올시티 빅 블록 (55, 2021) | [Bike Insights](https://bikeinsights.com/bike-geometries/61854e3b19ca28001eb37ec4-2021-all-city-cycles-big-block-base-55cm) |
| 설리 스팀롤러 (53, 2020) | [Bike Insights](https://bikeinsights.com/bike-geometries/5e1612c147e926001739c0e1-2020-surly-bikes-steamroller-base-53cm) |

버스, 간판, 헬멧, 가방, 일자바와 불혼, 스포크를 뺀 휠 11종은 이 저장소의 코드로 만듭니다.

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
