# 할리갈리 픽셀 (HALLI GALLI PIXEL) — 시안 5 코지 레트로 픽셀

폰 세로 화면 그대로 두 사람이 실시간으로 붙는 **온라인 2인 할리갈리**. 설치 없음, 서버 비용 0원.
브라우저 하나(`index.html`)로 돌아가며, 정적 호스팅(GitHub Pages)에 그대로 올릴 수 있다.

- 라이브: https://wkdwnghh13-star.github.io/real-holdem-poker/halligalli/
- 초대: 방 만들기 → `초대 링크 복사` → 친구가 링크를 누르면 자동 입장 (`?room=4821`)
- 혼자 연습: 홈 → `혼자 AI 연습` (쉬움 / 보통 / 어려움)

## 게임 정체성 — "반응속도 싸움"

| 요소 | 구현 값 |
|---|---|
| 카드 스냅 플립 | **140ms** (`snapFlip`, 회전 84°→0 + 밝기 플래시, 공개 시작 직후 판독 가능) |
| 공개 예약 | 호스트가 `revealAt = now + 40ms`를 정해 양쪽이 같은 시각에 뒤집힌다 |
| 벨 입력 | `pointerdown` / `touchstart` 즉시 반응 (`click` 지연 0), `touch-action: manipulation` |
| 벨 히트박스 | 트레이 폭의 58% (약 214px 정사각, 최대 230px) |
| 반응 배틀 창 | 5가 공개되면 **750ms 동안 다음 FLIP 잠금** → 두 사람이 같은 공개 시각에서 정면 반응 대결 |
| 동시 타격 판정 | 호스트 권위 + `performance.now()` 타임스탬프 + 핑/퐁 시계 보정(RTT 최소 표본) |
| 유예 | 첫 정타 도착 후 **450ms** 안에 상대 정타가 도착하면 타임스탬프로 비교 (늦게 도착해도 먼저 누른 쪽 승) |
| 반응속도 표시 | `YOU 0.31s vs CHIPPY 0.44s · +130ms 차이!` 배너 (실측, 타임스탬프 차이) |
| 헛종 | 합 5가 아닐 때 벨 → **상대에게 카드 1장 + 0.6초 벨 잠금** (연타 무시) |
| 늦은 벨 | 정산 직후 150ms 안 = 벌점 없음(mercy), 옛 판 정타 창을 가리키는 늦게 도착한 벨 = 벌점 없음(stale) |
| 위조 방지 | 미래 타임스탬프는 `now + 5ms`로 절단, 게스트 오프셋은 핑/퐁으로만 보정 |
| 카드 덱 | 56장 = 과일 4종 × (1×5장, 2×3장, 3×3장, 4×2장, 5×1장), 28/28 분배 |
| 합 5 | 보이는 윗카드(각자 가장 최근 카드)에서 **같은 과일**이 정확히 5개 (5+5=10 불인정) |
| 승패 | 덱 0장 → 상대가 딱 1장 뒤집는 **마지막 1회 기회**: 그 카드로 5가 되면 1.5초 안에 벨을 쳐서 부활, 아니면 세트 종료 |
| 매치 | 하트 3개, 세트에서 지면 -1, 0이 되면 매치 승리. 선공은 세트마다 교대 |

## 온라인 2인 구조 (평생 무료)

1. **1순위 WebRTC P2P** — PeerJS 무료 시그널링(`0.peerjs.com`) + STUN 3개. 지연 최소.
2. **2순위 MQTT 릴레이** — `wss://broker.emqx.io:8084/mqtt` 무료 공개 브로커. P2P가 1.1초 안에 안 열리면 자동 폴백, 같은 프로토콜.
3. 어느 쪽이든 **호스트가 판정 권위자**. 게스트는 `{t:'bell', p: performance.now()}`만 보내고,
   호스트는 핑/퐁으로 구한 `offGuest`를 더해 `pressHost = p + offGuest`로 비교한다.
4. 호스트는 게스트에게 덱 내용을 절대 보내지 않는다(다음 카드 미리보기 불가 = 치팅 불가).
5. 방 코드 4자리(1000~9999), `?room=1234` 링크로 자동 입장, 초대 링크 복사 버튼.
6. 3초마다 핑(ms) 표시(초록 점), 6초 넘게 핑/활동이 없으면 재연결 안내 오버레이 → 재접속하면 현재 판 상태(welcome)를 그대로 복원.

## 파일 구조

```
index.html            화면(홈·대기·게임·결과·연결 오버레이)
css/style.css         코지 레트로 픽셀 UI
js/core.js            순수 규칙 + 호스트 권위 판정 (HostGame)
js/net.js             HostNet/GuestNet (PeerJS + MQTT 폴백, 핑/시계 보정)
js/ai.js              혼자 연습 AI (공개된 뒤에만 반응, 난이도 3단계)
js/audio.js           Web Audio 합성(벨 딩·스냅 플립·헛종·5 알림·승리)
js/app.js             UI·pointerdown 입력·세션·렌더
assets/               픽셀 스프라이트(과일 4종·벨·아바타·트레이·하늘·하트·카드 뒤)
fonts/Galmuri11.subset.woff2  픽셀 폰트 서브셋(11KB)
tools/gen_assets.py   스프라이트 생성기(재현 가능)
tools/subset_font.py  폰트 서브셋 생성기
tests/                규칙 테스트 + E2E + 레이아웃 검사
```

## 테스트 (실행 방법)

```bash
export LD_LIBRARY_PATH=/workspace/.chromelibs/root/usr/lib/x86_64-linux-gnu:/workspace/.chromelibs/root/lib/x86_64-linux-gnu
python3 tests/run_core_tests.py   # 규칙 유닛 + 300판 랜덤 시뮬 + 동시입력 1000회
python3 tests/e2e_ai.py           # AI 모드 UI 로봇 플레이
python3 tests/e2e_net.py          # 온라인 프로토콜(셰임 전송·비대칭 지연 45/25ms)
python3 tests/e2e_lc.py           # 마지막 1회 기회 UI 플로우
python3 tests/layout_check.py     # 390×844 · 360×640 · 375×667 · 412×915 · 320×568 레이아웃
```

## 검증 결과
- 규칙 유닛 + 랜덤 300판 + 동시입력 1000회: **97/97 PASS** (`docs/test_report.md`)
- 온라인 프로토콜 E2E(비대칭 지연 셰임): **17/17 PASS** — 반응속도 호스트 계산 234ms vs 게스트 로컬 217ms
- 마지막 1회 기회 UI 플로우: **9/9 PASS**
- 레이아웃 5개 뷰포트 × 3화면: **깨짐 0건**
- ChatGPT 외부 검수: 원격 브라우저 세션 크레딧 소진(`energy_exhausted`)으로 미진행 — 자체 리뷰로 대체(`docs/test_report.md` 7~8절)

## 스크린샷
`docs/screens/` — 홈, 게임, 합5 반응창, 정타 배너, 헛종 배너, LAST CHANCE, 결과, 대기, 온라인(양쪽).
