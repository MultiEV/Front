# 개발 가이드라인

---

## 데이터 패칭 규칙

### SSE (실시간 텔레메트리)
- 모든 페이지에서 `subscribeToTelemetry()`는 `useEffect` 안에서 호출하고 cleanup에서 반드시 `unsubscribe()` 호출
- 초기 마운트 시에는 `fetchLatestTelemetry()`로 인메모리 최신값을 먼저 받아온 뒤 SSE 구독 시작

```typescript
// 올바른 패턴
useEffect(() => {
  fetchLatestTelemetry().then(data => {
    if (data?.stations) setStations(data.stations.map(mqttToStation));
  }).catch(console.error);
}, []);

useEffect(() => {
  const unsubscribe = subscribeToTelemetry(setStations);
  return unsubscribe;
}, []);
```

### TanStack Query (DB 조회)
- `queryKey`는 페이지 간 캐시를 공유해야 하는 경우 동일하게 맞춤
- 스케줄 데이터는 `["schedule-today"]`, `["schedule-tomorrow"]`로 통일 (날짜 suffix 붙이지 말 것)
- SSE `schedule` 이벤트 수신 시 `queryClient.setQueryData` 또는 `queryClient.invalidateQueries`로 갱신

```typescript
// schedule-today 캐시 공유 — 모든 페이지 동일하게
const { data: todaySchedule } = useQuery({
  queryKey: ["schedule-today"],
  queryFn: fetchTodaySchedule,
  staleTime: Infinity,
  refetchInterval: false,
  refetchOnMount: false,
  refetchOnWindowFocus: false,
});
```

### 스케줄 기반 차트 데이터
- `schedule.stations`를 순회할 때 station 필터가 있으면 먼저 필터링 후 집계
- 필터 값은 `station_index` 기준 (0~4 문자열), "all"이면 전체

---

## API 서비스 규칙 (`src/app/services/api.ts`)

- 새 엔드포인트 추가 시 이 파일에 함수 추가
- 백엔드 DTO와 1:1 대응하는 TypeScript 인터페이스도 이 파일에 함께 선언
- 204 No Content 응답은 `null` 반환으로 처리 (데이터 없음과 에러를 구분)

```typescript
// 올바른 패턴
export async function fetchSomething(): Promise<SomeType | null> {
  const res = await fetch('/api/something');
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`조회 실패: ${res.status}`);
  return res.json();
}
```

---

## 스타일 규칙

- 스타일 수정은 Tailwind 클래스만 사용 (인라인 style은 동적 width/color에만 허용)
- 다크모드 지원 필수: `dark:` prefix 함께 작성
- 카드 컨테이너 기본 클래스:
  ```
  rounded-2xl border bg-white dark:bg-[#0e1220]
  border-slate-200/60 dark:border-white/[0.06]
  ```
- 새 색상 추가 금지 — 기존 palette(amber/blue/emerald/cyan/violet/slate) 내에서 사용

---

## 컴포넌트 규칙

- 페이지 컴포넌트는 `src/app/pages/` 에 위치, named export 사용
- 공용 UI는 `src/app/components/ui/` (shadcn 기반)
- 페이지 전용 헬퍼 함수는 해당 페이지 파일 상단에 선언 (별도 파일 분리 불필요)
- mock 폴백 데이터는 `src/app/services/mockData.ts`에만 추가

---

## 미구현 기능 처리 방식

백엔드 API가 없는 기능(AI 토글, 긴급 정지 등)은 현재 toast 알림만 표시합니다.  
백엔드 API 추가 시:
1. `api.ts`에 함수 추가
2. 해당 핸들러에서 toast 대신 API 호출로 교체
3. `DATA_SOURCES.md` 및 `FEATURES.md` 미구현 항목에서 제거

---

## 금지 사항

- `mockData.ts`를 실제 데이터와 섞어 쓰지 말 것 (폴백 전용)
- `queryKey`에 `Date.now()` 같은 가변값 사용 금지
- SSE 콜백 내에서 직접 DOM 조작 금지 — 항상 state 경유
- 스타일 관련 클래스명 변경 시 다크모드 대응 여부 반드시 확인
