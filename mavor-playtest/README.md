# MICROVERSE v0.8.2 — 임시 웹 플레이 테스트판 (WebGL) · v4 Traveler (리깅 + Idle/Walk/Run/Jump)

> **임시 웹 테스트판 (WebGL) · UE 5.9 실제 렌더 아님.** 폰에서 조작감·스케일·자유도·게임 루프를 먼저 굴려보기 위한 테스트 빌드입니다.

- 데이터 소스: `world_spec.json` (`version 0.8.2`, `schemaVersion 8`)
- 엔진: three.js r128 + GLTFLoader + RGBELoader (모두 로컬 번들)
- 포함: 버섯 12그루(발광 아가미·포인트라이트) · 통나무 다리 71m · 개울 · 나무 4 · 이끼 언덕 · 픽업 6 · 거대 개미 1 · 26파츠 탐험가(폴백) · 점프대 · 도감 스캔 0/8→8/8 · 핫바·사용 · 씨앗 심기(12초) · 낮/밤 300초 · localStorage 자동 세이브 · 일시정지/설정 메뉴

## v4 (2026-12-29) 변경 — Traveler 캐릭터 교체 (adventurer_boy 제거)

- **캐릭터**: `Traveler` by **Chernorotbogdan** (Sketchfab `cd55852307494036ae51c36867d7ee57`, CC BY 4.0) · 원작 컨셉 **Yasen Stoilov** (ArtStation `OyV848`).
  사용자가 첨부한 원본 zip(`hudoi_low.fbx` 정적 A포즈 42파트 21,620 tris + PBR 6맵 2048)을 `ufbx` + numpy 로 분석·자동 리깅해 `assets/characters/traveler.glb` (**2.24 MB**, 1024 텍스처 5종 내장: BaseColor/Normal/ORM(AO·Rough·Metal)/Emission) 로 변환했다. 빌드 스크립트는 `work/mavor_traveler_build/` (extract_fbx → rig_def(스킨 웨이트) → anim(4클립) → ground_clamp(접지 보정) → build_traveler_glb).
  - **스켈레톤 22본**: `Root, Hips, Spine, Spine1, Neck, Head, Left/RightShoulder, Arm, ForeArm, Hand, Left/RightUpLeg, Leg, Foot, ToeBase` (rest 회전 = 항등, 모델 축 +X=캐릭터 왼쪽·+Y 위·+Z 정면). 정점당 최대 4본, 좌우 절대 혼합 없음.
  - **리깅 규칙**: 모자(`hapka`+깃털 장식 `verh1~10`, `c1/c2`)와 얼굴 → `Head` 1.0 강체 · **지팡이(`posoh_low`) → `LeftHand` 1.0 강체** (원본에서 지팡이는 캐릭터 왼손(+X) 쪽에 따로 떠 있어, 손바닥을 지나가도록 −0.98/+0.30 FBX 단위 이동 후 부착) · 스카프 → Neck/Spine1 · 망토 2장 → Spine1/Spine(+어깨 일부) · 장갑 → Hand↔ForeArm · 바지·부츠 → UpLeg/Leg/Foot/ToeBase · 가방·벨트·장식 → Hips/Spine/Spine1.
  - **애니메이션 4클립 (30fps, GLB 내장)**: `Idle` 2.4s 루프(호흡·머리 미세 움직임, 지팡이 세워 접지) · `Walk` 1.0s 루프(보폭 ±34°, 팔 스윙, 골반 회전, 지팡이 손은 월드 공간 역회전으로 세워 듦) · `Run` 0.667s 루프(전방 10° 숙임, 보폭 ±48°, 팔 90° 굽혀 스윙, 무릎 84° 높이, 비행 구간) · `Jump` 0.6s 원샷(0–0.10 도약 → 0.10–0.40 무릎 올린 정점 자세 → 0.40 정점 유지 → 0.44–0.60 착지 스쿼시).
  - **접지 보정**: 클립 베이크 시 프레임마다 발 메시(minY)를 계산해 Hips 높이를 보정 → Idle/Walk 는 매 프레임 지지 발 y=0.000, Run 은 스탠스 구간 0 + 비행 구간 포물선, Jump 는 도약·착지 구간 0.
  - **보폭↔속도 동기화**: `player.characters[].clips.walk.nativeSpeedMps = 1.10`, `run.nativeSpeedMps = 2.10` (접지 발이 미끄러지지 않는 속도 실측) → `timeScale = 현재 속도 / nativeSpeedMps`. 이동 속도는 `WALK_SPEED 1.5 m/s`, `SPRINT_SPEED 3.5 m/s` 로 재조정(Walk 배속 1.36, Run 1.67).
  - **상태 전환**: `crossFade 0.15s` (걷기→뛰기 0.16s, 점프 시작 0.10s). 공중에서는 Jump 를 `apexStart 0.40s` 에 멈춰 정점 자세 유지, 착지 순간 `landTime 0.44s` 부터 이어 재생 후 Idle/Walk/Run 으로 크로스페이드.
  - **접지 그림자 블롭**: 캐릭터 발밑 지형에 부착되는 방사형 그라디언트 그림자(반경 0.52m, 불투명도 0.78). 점프 높이에 따라 흐려지고 작아진다.
  - **Emission**: GLB 의 `emissiveTexture`(노란 눈) 를 three r128 에서 `emissiveIntensity 2.4` 로 올려 발광.
  - `adventurer_boy.glb`·카탈로그 엔트리·크레딧(Mono Sapiens) **전부 제거**.
- **로더(v0.8.2)**: `player { characterId:'traveler', characters[{id, glb, nativeHeightM:1.70, nativeCentered:true, heightM, yawOffsetDeg, fadeSeconds, clips{idle,walk,run,jump}, shadow}] }` — GLB 는 발바닥 y=0 · 몸통 가운데 정렬 · 모자 꼭대기 1.70 m (지팡이 끝 1.83 m 제외) 기준. `characterId:'procedural'` 이거나 glb 가 비면 26파츠 폴백.
- **배경 통나무 접지 수정**: `dead_tree_trunk_02` 스캔 원본은 한쪽 뿌리 끝만 바닥이고 몸통 밑면이 0.05~0.23(모델 단위) 떠 있어 `y=0.05` 배치가 공중에 뜬 것처럼 보였다 → 인스턴스에 `rz=-9°` 기울기 + `yOff = 0.02 - 0.142*s`(s=2.7 → −0.363) 로 몸통 밑면이 지면에 묻혀 딱 붙는다. (`placeInstances` 에 rx/rz 회전 지원 추가)
- 시작 화면/일시정지/README 표기 v0.8.2 · 크레딧 문구를 Traveler(Chernorotbogdan CC BY 4.0 · Concept Yasen Stoilov)로 교체.

## v3 (2026-12-29) 변경 — 실제 '파란 스카프 소년' 캐릭터 적용 (`world_spec.json player` 블록)

- **캐릭터**: `Adventurer boy - Walking` (Mono Sapiens @monosapiens, Sketchfab, **CC BY 4.0**, AI 생성 Rodin+Scenario.com · Mixamo 리깅/걷기) —
  사용자가 직접 내려받아 첨부한 원본 zip 의 `Walking (1).fbx`(741 KB)를 **GLB 로 변환**(`ufbx` + numpy, `work/mavor_qa/char_src/fbx2glb.py`)해 `assets/characters/adventurer_boy.glb` (2.65 MB) 로 넣었다.
  - 9,320 tris · 4,662 verts · 스킨 33본(Mixamo `mixamorig:*`) · 애니메이션 클립 **`mixamo_walk` 1.4초 루프**(43키, 제자리 걷기) · 기본색 텍스처 내장(PNG 1152×1024)
  - 좌표 변환: FBX(cm, Y-up, 오른손) → glTF(**미터·Y-up·발바닥 y=0·가운데 정렬·정면 +Z**). 원본 FBX 애니메이션은 Hips 가 Mixamo 원점(0, 97, 0 cm)에 있어 바인드 자리와 어긋나므로 Hips 이동 키에 고정 오프셋 D = (−477.17, 865.77, 1.95) cm 를 더해 맞췄다.
- **로더 훅**: `world_spec.json` 의 `player { characterId, heightM, yawOffsetDeg, walkPlayRateAtWalkSpeed, characters[{id, glb, walkClip, heightM, yawOffsetDeg, ...}] }` (version 0.8.1, schemaVersion 8 — UE 5.9 v0.8.1 과 같은 이름의 블록).
  - `characterId` 와 같은 `id` 의 항목을 찾아 `glb` 를 `GLTFLoader` 로 읽고 `AnimationMixer` 로 걷기 클립 재생. 모델 높이를 `heightM`(1.7 m) 로 균일 스케일, 발바닥 = 캡슐 바닥(−0.88 m), `yawOffsetDeg` 만큼 Y 회전.
  - 재생 배속 = `clamp(속도 / 3.3 m/s, 0, 2) × walkPlayRateAtWalkSpeed` — 정지·공중에서는 0(포즈 정지), 걷기 1.0, 달리기 최대 2.0. 절차 26파츠 몸은 숨기고 랜턴 조명(`lanternLight`)은 유지.
  - `characters[].glb` 가 비어 있으면 **요청조차 하지 않고** 26파츠 절차 탐험가(폴백)를 그대로 쓴다(404·콘솔 에러 없음). `characterId: "procedural"` 도 폴백.
  - 다른 캐릭터로 바꾸기 = `assets/characters/<id>.glb` 를 넣고 `player.characters[]` 에 항목 + `characterId` 변경 → 재빌드 없음.
- **표기**: 시작 카드에 CC BY 4.0 크레딧 문구(Mono Sapiens · Sketchfab 링크 · 변경 표시 · AI 생성 표기) 추가. `world_spec.json` `_readme` 에도 출처·라이선스 명시.
- 기존 기능(이동·점프·도감·개미·씨앗·핫바·낮밤·세이브·메뉴·터치 레이아웃) 무변경 회귀 확인.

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
