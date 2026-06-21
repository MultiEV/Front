# 데이터 소스 분류표

각 페이지·요소가 어디서 데이터를 가져오는지 정리한 문서입니다.

---

## 데이터 소스 종류

| 소스 | 경로 | 특징 |
|---|---|---|
| **SSE + 인메모리** | `/sse/telemetry` + `/api/telemetry/latest` | MQTT 실시간, DB 미저장 |
| **DB** | `/api/schedule/*`, `/api/stats/daily` | `schedule_job`, `hourly_snapshot` 등 영구 저장 |
| **외부 API** | 기상청 KMA | 날씨·예보 |
| **LLM REST** | `/api/chat/message` | DGX LLM 서버 경유 챗봇 응답 |
| **로컬 상태** | — | 백엔드 미연결, UI 동작만 |
| **하드코딩** | — | `STATION_META` 상수, 정적 텍스트 |

---

## Dashboard

| 요소 | 소스 |
|---|---|
| KPI 4개 (태양광 발전량·계통 소비량·평균 ESS 충전율·활성 충전소) | **SSE** |
| 충전소별 실시간 상태 테이블 | **SSE** |
| 실시간 기상 현황 + 시간별 예보 | **외부 API** (기상청) |
| AI 스케줄 현황 카드 (상태·대상날짜·충전소 수·생성시각) | **DB + SSE** |
| AI 전력 운용 계획 차트 (계통/ESS 시간별) | **DB + SSE** |

### DB + SSE 상세 동작 (스케줄 카드·차트)
```
초기 렌더 : DB  /api/schedule/today → hourly_plan 테이블
실시간 갱신: SSE schedule 이벤트 도착
  → ev.schedule 있으면 → 캐시에 직접 주입 (DB 재요청 없이)
  → ev.schedule 없으면 → DB 재요청 트리거
```

---

## AIOptimization

| 요소 | 소스 |
|---|---|
| 24시간 충·방전·융통 스케줄 차트 | **DB + SSE** / 스케줄 없으면 mock |
| 스케줄 메타 (대상일, 생성시각, 상태) | **DB + SSE** |
| ClusterSummary (총 충전량·방전량·계통 구매량·융통량) | **DB** `hourly_plan` 계산 파생 |
| P2P 전력 융통 바 차트 | **DB** `transfer` 테이블 / 없으면 mock |
| 누적 비용 절감 추이 차트 | **DB** `schedule_metrics.cost_reduction_krw` / 없으면 mock |
| AI 비용 절감률 (%) | **DB** `schedule_metrics.cost_reduction_pct` |
| AI 실시간 의사결정 분포 차트 | **DB** `hourly_plan.ess_mode` 집계 / 없으면 mock |
| 충전소별 24시간 스케줄 상세 테이블 | **DB** |
| AI 모델 아키텍처 정보 | **하드코딩** (정적 텍스트) |

> Dashboard와 동일한 `queryKey: ["schedule-today"]` 사용 → 캐시 공유.  
> SSE `schedule` 이벤트 도착 시 Dashboard와 동시에 갱신됨.

---

## Statistics

| 요소 | 소스 |
|---|---|
| 충전소 선택 필터 드롭다운 | UI 컨트롤 (선택 시 아래 항목 전체 재조회) |
| 오늘 전력 사용 KPI | **DB** `hourly_snapshot` |
| 오늘 태양광 발전량 KPI | **DB** `hourly_snapshot` |
| 일별 전력 소비 추이 차트 (최근 7일) | **DB** `hourly_snapshot` |
| AI 스케줄 기반 계통 구매·ESS 운용 계획 차트 | **DB** `hourly_plan` (today schedule) |
| CSV 리포트 다운로드 | 클라이언트 사이드 생성 (BOM 인코딩) |

> 충전소 필터는 `/api/stats/daily?stationId=N` 쿼리 파라미터로 전달됨.  
> 스케줄 차트는 SSE와 무관하며 DB에서만 옴.

---

## EnergyMonitoring

| 요소 | 소스 |
|---|---|
| KPI 4개 (태양광·계통·재생에너지 비율·평균 ESS 충전율) | **SSE** |
| 에너지원별 구성 차트 (태양광·계통·ESS 방전) | **SSE** |
| 태양광 예측 발전량 라인 | **외부 API** (기상청 예보 → `estimateSolar`) |
| 태양광 실제값 (현재 시간 1개 점) | **SSE** (`totalSolarGen`) |
| 24시간 에너지 소비 라인 | **DB** `hourly_plan.gridUsage` 파생 |
| 24시간 태양광 생산 라인 | **외부 API** (기상청 예보 → `estimateSolar`) |

---

## MapView

| 요소 | 소스 |
|---|---|
| 충전소 마커 위치 (위도·경도) | **하드코딩** `STATION_META` 상수 |
| 마커 상태 색상 | **SSE** |
| 좌측 충전소 목록 (ESS 잔량, 차량 수, 상태) | **SSE** |
| 마커 클릭 오버레이 (상태, ESS 잔량) | **SSE** |
| 세부정보 패널 — 전기차 충전 현황 | **SSE** |
| 세부정보 패널 — ESS 배터리 상태 | **SSE** |
| 세부정보 패널 — 실시간 전력 흐름 | **SSE** |
| 세부정보 패널 — AI 시스템 진단 메시지 | **SSE** 기반 로컬 함수 (`getAIDiagnosis`) |
| 요약 통계 (전체/정상/경고 수) | **SSE** |

---

## AdminConsole

| 요소 | 소스 |
|---|---|
| 시스템 상태 카드 (연결됨/대기 중) | **SSE** |
| 알림·경고 건수 카드 | **SSE** |
| AI 자동 제어 토글 | **로컬 상태만** (백엔드 미연결) |
| AI 스케줄 실행 이력 테이블 | **DB + SSE** |
| 충전소별 제어 테이블 (ESS, 계통 전력, 상태) | **SSE** |
| 긴급 정지 버튼 | REST `POST /api/control/command` (MQTT 전송) |
| 재시작 버튼 | REST `POST /api/control/command` (MQTT 전송) |
| MQTT 명령 로그 히스토리 | 로컬 상태 (명령 전송 이력 누적) |
| 지금 실행 버튼 | REST `POST /ai/request` |
| Demo Run 버튼 | REST `POST /api/demo/run` |
| AI 요청 미리보기 | REST `GET /ai/v2/preview` |
| AI 서버 직접 전송 | REST `POST /ai/v2/send` |

### DB + SSE 상세 동작 (스케줄 실행 이력 테이블)
```
평상시 : DB 30초 폴링  /api/schedule/history
SSE schedule 이벤트 도착 시 → 즉시 DB 재요청 트리거 (queryClient.invalidateQueries)
```

---

## ChatbotWidget (전역)

| 요소 | 소스 |
|---|---|
| 사용자 메시지 입력 | 로컬 상태 |
| AI 응답 | **LLM REST** `POST /api/chat/message` |
| 대화 이력 | 로컬 상태 (세션 내 유지) |

```
사용자 입력
    ↓
POST /api/chat/message { messages: [{role, content}, ...] }
    ↓
Spring Boot → DGX LLM 서버
    ↓
응답 문자열 반환 → 채팅 패널 표시
```

---

## LlmSummaryWidget (전역)

| 요소 | 소스 |
|---|---|
| 스케줄 요약 텍스트 (`llmSummaryText`) | **SSE** schedule 이벤트 |
| 백엔드 표시 텍스트 (`llmBackendDisplayText`) | **SSE** schedule 이벤트 |
| 생성 방식 (`llmGenerationMethod`) | **SSE** schedule 이벤트 |

```
AI 스케줄 완료
    ↓
Spring Boot SSE schedule 이벤트 (llmSummaryText 포함)
    ↓
LlmSummaryWidget 자동 표시 + 뱃지 알림
```

---

## SSE × DB 교차 요약

스케줄 데이터가 SSE와 DB의 교차점입니다.

```
SSE telemetry 이벤트 ──→ 실시간 전력·충전 상태 (인메모리, DB 미저장)
                              ↓
SSE schedule 이벤트  ──→ 스케줄 캐시 직접 주입 or DB 재요청 트리거
                              ↓
DB REST 조회          ──→ 스케줄·통계의 초기값 및 이력 (영구 저장)
```

| 페이지 | DB + SSE 동시 사용 요소 |
|---|---|
| Dashboard | AI 스케줄 현황 카드, AI 전력 운용 계획 차트 |
| AIOptimization | 스케줄 기반 차트 전체 |
| AdminConsole | AI 스케줄 실행 이력 테이블 |

---

## 미연결 항목 (추후 구현 필요)

| 항목 | 현재 상태 | 필요 작업 |
|---|---|---|
| AI 자동 제어 토글 | 로컬 상태만 | 백엔드 ON/OFF API 연결 |
