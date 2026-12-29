# MICROVERSE v0.7.0 rc1 — 임시 웹 플레이 테스트판 (WebGL) · v2 CC0 스캔 에셋

> **임시 웹 테스트판 (WebGL) · UE 5.9 실제 렌더 아님.** 폰에서 조작감·스케일·자유도·게임 루프를 먼저 굴려보기 위한 테스트 빌드입니다.

- 데이터 소스: `world_spec.json` (MICROVERSE `version 0.7.0`, `schemaVersion 6`) **그대로** 복사 — 좌표·점프대·도감·개미·씨앗 심기 수치 무변경
- 엔진: three.js r128 + GLTFLoader + RGBELoader (모두 로컬 번들)
- 포함: 버섯 12그루(발광 아가미·포인트라이트) · 통나무 다리 71m · 개울 · 나무 4 · 이끼 언덕 · 픽업 6 · 거대 개미 1 · 26파츠 탐험가 · 점프대 · 도감 스캔 0/8→8/8 · 핫바·사용 · 씨앗 심기(12초) · 낮/밤 300초 · localStorage 자동 세이브 · 일시정지/설정 메뉴

## v2 (2026-12-29) 변경

### 캐릭터 버그 수정
- `PartDefs`의 원통 메시 이름 `'cyl'`이 메시 표(`'cylinder'`)와 어긋나 `GEO.cyl`이 `undefined`가 되고, 11개 원통 파츠(코트·목·스카프·팔·벨트·허벅지·종아리·담요)가 **빈 BufferGeometry**로 만들어져 아예 사라지던 문제 수정 → 머리·몸통·팔·다리·부츠가 하나로 이어진 실루엣.
- UE Roll(전방 X축 회전) → three Z축 회전 부호 반전 보정, 랜턴 글로우 스프라이트 추가.

### 무료 CC0 스캔 에셋 (Poly Haven, 로컬 캐시 · 총 ~25MB)
- 지면 PBR `forrest_ground_01` (1k: color/normal/roughness-arm, 260 타일) · 통나무 껍질 PBR `pine_bark` (1k) · HDRI `mossy_forest` (1k → PMREM 환경광, 낮/밤에 따라 세기 변화)
- 실제 스캔 모델 8종 (GLTF 1k): `fern_02`, `grass_medium_01`, `grass_medium_02`, `shrub_02`, `rock_moss_set_01`, `rock_moss_set_02`, `dead_tree_trunk_02`, `tree_stump_01` — `InstancedMesh`로 배치 (고사리 93 · 풀 148 · 관목 9 · 이끼 바위 14 · 고목 2 · 그루터기 1)
- 식생은 gltf에 빠진 알파 PNG를 직접 물려 alphaTest 컷아웃 처리
- 버섯: Lathe 곡면 갓 + 점무늬/노멀/발광 텍스처, 120줄 방사형 발광 아가미 텍스처, 스커트 링, 광원
- 개미: 절차적 키틴 텍스처(노멀 포함) 적용
- 개울: HDRI 반사 + 흐르는 물결 노멀맵 · 포자 입자 170개(Points) · 안개·노출·색 보정
- 이끼 언덕 메시 스케일 수정(4H) — 충돌 지형(`hillsSurfaceZ`)과 일치하게 표시

- 제약: UE 5.9 실제 렌더 아님(WebGL 근사), 오디오 없음.
