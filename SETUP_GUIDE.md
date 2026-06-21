# 개발 환경 세팅 가이드

---

## 필수 요구사항

- Node.js 18 이상
- (선택) Spring Boot 백엔드 접근 가능한 환경 (JDK 17+, PostgreSQL)

---

## 1. 프론트엔드 실행

### 의존성 설치

```bash
npm install
```

### 개발 서버 실행

```bash
npm run dev
```

`http://localhost:5173` 접속.  
백엔드(`localhost:8080`)에 접근 가능하면 실제 데이터가 표시됩니다.  
백엔드 없이 실행하면 SSE 연결 실패 로그가 찍히고, 날씨 위젯과 카카오맵만 동작합니다.

### 빌드

```bash
npm run build
```

---

## 2. 백엔드 연동 확인

Vite 개발 서버는 아래 경로를 자동으로 `http://localhost:8080`으로 프록시합니다.

| 프론트 경로 | 백엔드 엔드포인트 |
|---|---|
| `/api/telemetry/latest` | 최신 MQTT 텔레메트리 (인메모리) |
| `/sse/telemetry` | SSE 실시간 스트림 |
| `/api/schedule/today` | 오늘 AI 스케줄 (DB) |
| `/api/schedule/tomorrow` | 내일 AI 스케줄 (DB) |
| `/api/schedule/history` | 스케줄 실행 이력 (DB) |
| `/api/stats/daily?days=N&stationId=N` | 일별 통계 (DB) |
| `/api/stats/solar/today` | 오늘 태양광 실측치 (DB) |
| `/api/chat/message` | LLM 챗봇 메시지 (DGX 경유) |
| `/api/control/command` | MQTT 긴급 정지/재시작 명령 |
| `/api/demo/run` | 데모 시드 + AI 요청 트리거 |
| `/ai/request` | AI 스케줄 즉시 실행 |
| `/ai/v2/preview` | AI 요청 JSON 미리보기 |
| `/ai/v2/send` | AI 서버 직접 전송 |

---

## 3. 카카오맵 API 키 설정

지도 기능을 사용하려면 카카오맵 JavaScript 키가 필요합니다.

1. [Kakao Developers](https://developers.kakao.com/) 접속
2. 내 애플리케이션 생성
3. 앱 설정 > 플랫폼 > Web에 `http://localhost:5173` 등록
4. **JavaScript 키** 복사
5. `.env.local` 의 `VITE_KAKAO_MAP_KEY` 에 붙여넣기 (`index.html` 에 자동 주입됨)

키 없이 실행하면 지도 페이지만 동작하지 않고, 나머지 기능은 모두 정상입니다.

---

## 4. 환경 변수

`.env.example` 를 복사해 `.env.local` 을 만들고 값을 채웁니다. (`.env.local` 은 git에 커밋하지 않습니다.)

```bash
cp .env.example .env.local
```

```
VITE_API_BASE=http://localhost:8080   # 백엔드 서버 주소
VITE_KMA_SERVICE_KEY=기상청_ASOS_서비스키
VITE_KMA_FORECAST_KEY=기상청_apihub_인증키
VITE_KAKAO_MAP_KEY=카카오맵_API_키
```

---

## 5. 개발 시 데이터 초기화 (Demo Run)

DB에 데이터가 없을 때 관리자 콘솔의 **Demo Run** 버튼을 누르면:
1. 최근 7일치 `hourly_snapshot` 시드 데이터 자동 생성
2. AI 스케줄링 서버에 요청 전송
3. 결과가 `/ai/result` 콜백으로 돌아오면 DB 저장 + SSE 브로드캐스트

백엔드 `reset_schema.sql` 실행 직후 이 과정을 거치면 전체 기능을 바로 확인할 수 있습니다.

---

## 6. 자주 묻는 문제

### 차트에 데이터가 안 보여요
- 백엔드 서버(`localhost:8080`) 접근 가능 여부를 확인하세요
- DB에 `hourly_snapshot` 데이터가 있는지 확인하세요 (없으면 Demo Run)
- AI 스케줄이 생성된 적 없으면 스케줄 차트는 빈 상태로 표시됩니다

### SSE 연결 오류가 콘솔에 찍혀요
- 백엔드 미실행 시 정상입니다 — 브라우저가 자동 재연결을 계속 시도합니다
- 백엔드 실행 후 새로고침하면 연결됩니다

### 지도가 안 보여요
- 카카오맵 API 키가 설정되어 있는지 확인하세요
- 브라우저 콘솔에서 카카오 SDK 에러 메시지를 확인하세요
- 플랫폼에 현재 도메인이 등록되어 있어야 합니다

### 날씨 정보가 안 나와요
- 기상청 API 키 유효성 확인
- 기상청 API는 실패해도 다른 기능에 영향 없습니다 (retry: 1회 후 포기)

### 챗봇이 응답하지 않아요
- DGX LLM 서버가 백엔드를 통해 접근 가능한지 확인하세요
- 네트워크 오류 시 챗봇 위젯에 에러 메시지가 표시됩니다
