# 기능 상세 설명

현재 구현된 기능 기준으로 작성되었습니다.  
데이터 소스(SSE/DB/외부 API) 분류는 `DATA_SOURCES.md` 참조.

---

## 1. Dashboard (`/`)

### KPI 카드 4개 (SSE 실시간)
- **태양광 발전량** — 전체 충전소 합산 pPv (kW)
- **계통 소비량** — 전체 충전소 합산 pGrid (kW)
- **평균 ESS 충전율** — 전체 충전소 평균 SoC (%)
- **활성 충전소** — status=active 인 충전소 수 / 전체

숫자 변화 시 카운트업 애니메이션 적용 (700ms cubic ease-out).

### 실시간 기상 현황 (기상청 API)
- 현재 기온·습도·풍속·강수형태
- 시간별 예보 슬라이더 (최대 10시간)
- 기상청 초단기실황 + 단기예보 혼합 표시

### AI 스케줄 현황 카드 (DB + SSE)
- 오늘/내일 스케줄 상태·대상날짜·충전소 수·생성 시각
- SSE `schedule` 이벤트 수신 시 실시간 갱신

### AI 전력 운용 계획 차트 (DB + SSE)
- 시간별 계통 구매 계획(kW) + ESS 운용 계획(kW) — Area Chart
- 데이터 없으면 빈 상태 표시 (mock 사용 안 함)

### 충전소별 실시간 상태 테이블 (SSE)
- 충전소명 / 상태 뱃지 / 충전 차량(현재/최대) / ESS 잔량 바 / 태양광 발전량

---

## 2. MapView (`/map`)

### 카카오맵 연동 (SSE + 하드코딩)
- 충전소 5개 마커 표시 (좌표는 `STATION_META` 상수로 하드코딩)
- 마커 클릭 → 미니 오버레이 (상태 뱃지, ESS 잔량, 세부정보 버튼)
- "충전소 세부정보 보기" → 하단 패널 슬라이드업

### 하단 세부정보 패널 (SSE)
- 전기차 충전 현황 (진행률 바)
- ESS 배터리 상태 (SoC 진행률 바 + AI 권장 동작 안내)
- 실시간 전력 흐름 (태양광·계통 구매·총 소비)
- AI 시스템 진단 메시지 (SSE 데이터 기반 로컬 로직으로 생성)

### 좌측 패널 (SSE)
- 전체/정상/경고 충전소 수 요약
- 충전소 목록 (클릭 시 지도 이동)

---

## 3. EnergyMonitoring (`/energy`)

### KPI 카드 4개 (SSE)
- 태양광 발전량 / 계통 소비량 / 재생에너지 비율 / 평균 ESS 충전율
- 각 항목에 설비 대비 진행률 바 표시

### 태양광 예측 vs 실제 차트 (외부 API + SSE)
- 예측: 기상청 예보 sky값 → `estimateSolar()` 함수로 추정
- 실제: 현재 시간 한 개 점만 SSE 값으로 표시 — Area Chart

### 에너지원별 구성 (SSE)
- 태양광 / 계통전력 / ESS 방전 — Horizontal Bar Chart

### 24시간 에너지 생산·소비 (DB + 외부 API)
- 소비: 오늘 AI 스케줄 `hourly_plan.gridUsage` 합산 — Line Chart
- 생산: 기상청 예보 기반 `estimateSolar()` 추정값

---

## 4. AIOptimization (`/ai`)

### 24시간 충·방전·융통 스케줄 차트 (DB + SSE)
- ESS 충전·방전·계통 구매·충전소 간 융통량 — Area Chart (누적)
- 실제 스케줄 없으면 mock 데이터(generatePowerSchedule)로 폴백
- 실제 데이터 표시 시 "실제 AI 스케줄 (SAC)" 뱃지 표시

### P2P 전력 융통 차트 (DB)
- 시간대별 충전소 간 융통량 — Bar Chart
- 실제 transfer 데이터 없으면 mock으로 폴백

### ClusterSummary (DB)
- 오늘 스케줄 전체 충전소 합산: ESS 충전량·방전량·계통 구매량·융통량 (kWh)

### 누적 비용 절감 추이 (DB)
- `schedule_metrics.cost_reduction_krw` 기반 일별·누적 절감액 — Area Chart
- 실데이터 있으면 실데이터, 없으면 mock으로 폴백
- 최근 스케줄의 `cost_reduction_pct` 절감률 카드 표시

### AI 의사결정 분포 (DB)
- `hourly_plan.ess_mode` 집계 → 모드별 빈도 — Bar Chart
- 실제 스케줄 없으면 mock으로 폴백

### 충전소별 24시간 스케줄 상세 테이블 (DB)
- 충전소 선택 드롭다운
- 시간별: 모드 뱃지 / ESS 전력(kW) / 계통(kW) / PV 우선도 / 전력 융통 대상

### AI 모델 아키텍처 정보 (하드코딩)
- 알고리즘: SAC (Soft Actor-Critic), ev-rl-scheduler-v3
- 학습률 3e-4, 1M steps, CUDA

---

## 5. Statistics (`/statistics`)

### 충전소 필터 드롭다운
- 전체 / 충전소별 선택 시 모든 차트·KPI 재조회 (`?stationId=N` 파라미터)

### KPI 카드 (DB)
- 오늘 전력 사용 (kWh) — `hourly_snapshot.p_load` 합산
- 오늘 태양광 발전량 (kWh) — `hourly_snapshot.p_pv` 합산

### 일별 전력 소비 추이 (DB)
- 최근 7일 소비량·태양광 발전량 — Area Chart
- 충전소 필터 적용 시 해당 충전소 데이터만 표시

### AI 스케줄 기반 계통·ESS 운용 계획 차트 (DB)
- 오늘 AI 스케줄 `hourly_plan` 기반 시간별 계획 — Bar Chart
- 충전소 필터 적용 시 해당 충전소 스케줄만 표시

### 리포트 다운로드
- 현재 필터 기준 CSV 파일 생성 (클라이언트 사이드, BOM 인코딩)
- 데이터 없으면 버튼 비활성화

---

## 6. AdminConsole (`/admin`)

### 상태 카드 (SSE)
- 시스템 상태 (연결됨/대기 중, 충전소 연결 수)
- 알림·경고 건수 및 내용

### AI 자동 제어 토글 (로컬 상태만)
- ON/OFF 전환 → toast 알림만 표시
- 백엔드 API 미연결 (추후 구현 필요)

### AI 스케줄 즉시 실행 (REST)
- "지금 실행" → `POST /ai/request` (확인 다이얼로그)
- 현재 실시간 텔레메트리 기반으로 AI 스케줄 즉시 계산 요청

### Demo Run (REST)
- `POST /api/demo/run` — DB에 7일치 hourly_snapshot 시드 후 AI 요청

### AI 서버 직접 제어 (REST)
- AI 요청 미리보기: `GET /ai/v2/preview` — 전송할 JSON 팝업 표시
- AI 서버 직접 전송: `POST /ai/v2/send` (확인 다이얼로그)

### AI 스케줄 실행 이력 테이블 (DB + SSE)
- `schedule_history` 30초 폴링 + SSE schedule 이벤트 시 즉시 갱신
- 생성시각 / 대상날짜 / 요청 ID / 상태

### 수동 제어 패널 (REST + SSE)
- 충전소 목록 버튼: SSE에서 받은 실제 충전소 목록 표시
- **긴급 정지 / 재시작: `POST /api/control/command` MQTT 명령 전송** (완료)
- MQTT 명령 로그 히스토리 뷰어 (모달)

### 충전소별 제어 테이블 (SSE + REST)
- ESS 잔량 바·계통 전력·상태 뱃지 — SSE 실시간
- 재시작·긴급 정지 버튼 → MQTT 명령 전송

---

## 7. ChatbotWidget (전역 플로팅 위젯)

### DGX LLM 기반 AI 챗봇
- 모든 페이지 우하단 고정 플로팅 버튼 (z-index: 50)
- 클릭 → 360×500 채팅 패널 열림
- 대화 이력 관리 (세션 내 유지, 닫으면 초기화)
- 타이핑 인디케이터 (바운싱 도트)
- Enter 키 전송 / Shift+Enter 줄바꿈
- 로딩 중 중복 전송 방지

### 백엔드 연동
- API: `POST /api/chat/message`
- 전체 대화 이력(role + content) 배열로 전송
- Spring Boot → DGX LLM 서버 라우팅 → 응답 반환

---

## 8. LlmSummaryWidget (전역 플로팅 위젯)

### LLM 자동 생성 스케줄 요약
- AI 스케줄 실행 완료 시 SSE schedule 이벤트 트리거
- 스케줄 요약 텍스트를 LLM(Qwen 모델)이 자동 생성
- 생성 방식 배지: `LLM` 또는 `Rule-based`
- 새 요약 도착 시 뱃지 알림 표시
- TanStack Query 캐시를 통해 Dashboard·AIOptimization과 상태 공유
