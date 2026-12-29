# MICROVERSE v0.8.1 — 임시 웹 플레이 테스트판 (WebGL) · v3 실제 캐릭터(GL B) 적용

> **임시 웹 테스트판 (WebGL) · UE 5.9 실제 렌더 아님.** 폰에서 조작감·스케일·자유도·게임 루프를 먼저 굴려보기 위한 테스트 빌드입니다.

- 데이터 소스: `world_spec.json` (MICROVERSE `version 0.7.0`, `schemaVersion 6`) **그대로** 복사 — 좌표·점프대·도감·개미·씨앗 심기 수치 무변경
- 엔진: three.js r128 + GLTFLoader + RGBELoader (모두 로컬 번들)
- 포함: 버섯 12그루(발광 아가미·포인트라이트) · 통나무 다리 71m · 개울 · 나무 4 · 이끼 언덕 · 픽업 6 · 거대 개미 1 · 26파츠 탐험가 · 점프대 · 도감 스캔 0/8→8/8 · 핫바·사용 · 씨앗 심기(12초) · 낮/밤 300초 · localStorage 자동 세이브 · 일시정지/설정 메뉴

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
