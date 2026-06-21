// =====================================================================
// 백엔드 API 서비스 (Spring Boot, port 8080)
// 로컬 개발: Vite proxy가 /api, /sse, /schedule → http://localhost:8080 으로 포워딩
// =====================================================================

// ---- MQTT 백엔드 타입 (백엔드 DTO와 1:1 매핑) -------------------------
// 주의: Jackson @JsonProperty 기준 직렬화 키명을 사용해야 함

export interface MqttHeader {
  station_id: number;
  is_physical: boolean;
  timestamp: string;
  day_idx: number;
  step: number;
}

export interface MqttChargerStatus {
  charger_id: number;
  has_demand: boolean;   // @JsonProperty("has_demand") → JSON 키는 has_demand
}

export interface MqttPowerMetrics {
  p_pv: number;
  p_load: number;
  p_ess: number;
  p_grid: number;
  p_tr: number;
}

export interface MqttStateOfCharge {
  mode: string;
  soc: number;
  capacity_wh: number;
}

export interface MqttStationPayload {
  charger_status: MqttChargerStatus[];
  power_metrics_w: MqttPowerMetrics;
  state_of_charge: MqttStateOfCharge;
}

export interface MqttStationStatus {
  is_active: boolean;    // @JsonProperty("is_active") → JSON 키는 is_active
  error_code: number;
}

export interface MqttStation {
  header: MqttHeader;
  payload: MqttStationPayload;
  status: MqttStationStatus;
}

export interface MqttTelemetry {
  stations: MqttStation[];
}

// ---- 프론트엔드 도메인 타입 -------------------------------------------

export interface ChargingStation {
  id: string;
  name: string;
  lat: number;
  lng: number;
  status: 'active' | 'warning' | 'error' | 'offline';
  currentVehicles: number;
  maxCapacity: number;
  batteryLevel: number;   // %
  solarGeneration: number; // kW
  gridConsumption: number; // kW
  essMode?: string;
  pLoad?: number;          // kW
  pEss?: number;           // kW
}

// 스테이션 ID → 이름/좌표 매핑 (실제 설치 위치로 교체하세요)
export const STATION_META: Record<number, { name: string; lat: number; lng: number }> = {
  0: { name: 'LH강남힐스테이트',      lat: 37.4820, lng: 127.0627 },
  1: { name: 'LH서울지사',            lat: 37.5002, lng: 127.0368 },
  2: { name: '강남구청 공영주차장',    lat: 37.5172, lng: 127.0473 },
  3: { name: '강남한양수자인',         lat: 37.4986, lng: 127.0302 },
  4: { name: '도곡렉슬 아파트',       lat: 37.4896, lng: 127.0436 },
};

/** MQTT 스테이션 데이터 → 프론트엔드 ChargingStation 변환 */
export function mqttToStation(s: MqttStation): ChargingStation {
  const id = s.header.station_id;
  const meta = STATION_META[id] ?? {name: `충전소 ${id}`, lat: 37.5, lng: 127.0};
  const chargers = s.payload?.charger_status ?? [];
  const power = s.payload?.power_metrics_w;
  const soc = s.payload?.state_of_charge;

  const statusCode = s.status?.error_code ?? 0;
  const isActive = s.status?.is_active ?? false;
  const stationStatus: ChargingStation['status'] = !isActive
      ? 'offline'
      : statusCode > 0
          ? 'warning'
          : 'active';

  return {
    id: String(id),
    name: meta.name,
    lat: meta.lat,
    lng: meta.lng,
    status: stationStatus,
    currentVehicles: chargers.filter(c => c.has_demand).length,
    maxCapacity: chargers.length,
    batteryLevel: (soc?.soc ?? 0) * 100,
    solarGeneration: (power?.p_pv ?? 0) / 1000,
    gridConsumption: Math.max(0, power?.p_grid ?? 0) / 1000,
    essMode: soc?.mode,
    pLoad: (power?.p_load ?? 0) / 1000,
    pEss: (power?.p_ess ?? 0) / 1000,
  };
}
export interface HourlyPlan {
  hour: number;
  essMode: string;
  essPower: number;
  gridUsage: number;
  pvPriority: number;
  transfer: { targetStationId: number; power: number }[];
}

export interface StationSchedule {
  stationId: number;
  stationName: string;
  hourlyPlan: HourlyPlan[];
}

export interface DailyStats {
  date: string;
  solar: number;
  consumption: number;
  grid: number;
  avgSoc: number;
  peakDemand: number;
}

export interface ScheduleResponse {
  requestId: string;
  targetDate: string;
  createdAt: string;
  status: string;
  stations: StationSchedule[];
  llmSummaryText?: string | null;
  llmBackendDisplayText?: string | null;
  llmGenerationMethod?: string | null;
}

export interface ScheduleHistoryItem {
  requestId: string;
  targetDate: string;
  createdAt: string;
  status: string;
  costReductionKrw?: number | null;
  costReductionPct?: number | null;
  gridOnlyCostKrw?: number | null;
  llmSummaryText?: string | null;
  llmBackendDisplayText?: string | null;
  llmGenerationMethod?: string | null;
}

export interface LlmSummaryData {
  requestId: string;
  targetDate: string;
  createdAt: string;
  llmSummaryText: string;
  llmBackendDisplayText?: string | null;
  llmGenerationMethod?: string | null;
}

// ---- 스케줄 응답 변환 (백엔드 snake_case → 프론트 camelCase) -----------
// HourlyPlanDto / TransferDto의 @JsonProperty가 snake_case를 강제하므로
// REST와 SSE 양쪽 모두 수신 즉시 이 함수로 정규화한다.

function transformScheduleResponse(raw: any): ScheduleResponse {
  return {
    ...raw,
    stations: (raw.stations ?? []).map((s: any) => ({
      ...s,
      hourlyPlan: (s.hourlyPlan ?? []).map((p: any) => ({
        hour: p.hour,
        essMode:   p.ess_mode       ?? p.essMode   ?? '',
        essPower:  p.ess_power_kw   ?? p.essPower  ?? 0,
        gridUsage: p.grid_usage_kw  ?? p.gridUsage ?? 0,
        pvPriority: p.pv_priority   ?? p.pvPriority ?? 0,
        transfer: (p.transfer ?? []).map((t: any) => ({
          targetStationId: t.target_station_id ?? t.targetStationId,
          power:           t.transfer_power_kw ?? t.power ?? 0,
        })),
      })),
    })),
  };
}

// ---- REST API 함수 ---------------------------------------------------

/** 최신 텔레메트리 1회 조회 (SSE 연결 전 초기값용) */
export async function fetchLatestTelemetry(): Promise<MqttTelemetry | null> {
  const res = await fetch('/api/telemetry/latest');
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`텔레메트리 조회 실패: ${res.status}`);
  return res.json();
}

/** 오늘 AI 스케줄 조회 */
export async function fetchTodaySchedule(): Promise<ScheduleResponse | null> {
  const res = await fetch('/api/schedule/today');
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`스케줄 조회 실패: ${res.status}`);
  return transformScheduleResponse(await res.json());
}

/** 내일 AI 스케줄 조회 */
export async function fetchTomorrowSchedule(): Promise<ScheduleResponse | null> {
  const res = await fetch('/api/schedule/tomorrow');
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`스케줄 조회 실패: ${res.status}`);
  return transformScheduleResponse(await res.json());
}

/** 특정 날짜 스케줄 조회 */
export async function fetchScheduleByDate(date: string): Promise<ScheduleResponse | null> {
  const res = await fetch(`/api/schedule/date/${date}`);
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`스케줄 조회 실패: ${res.status}`);
  return transformScheduleResponse(await res.json());
}

/** 최근 스케줄 실행 이력 조회 (최대 10건) */
export async function fetchScheduleHistory(): Promise<ScheduleHistoryItem[]> {
  const res = await fetch('/api/schedule/history');
  if (!res.ok) throw new Error(`이력 조회 실패: ${res.status}`);
  return res.json();
}

/** 가장 최근에 생성된 LLM 요약 조회 */
export async function fetchLatestLlmSummary(): Promise<LlmSummaryData | null> {
  const res = await fetch('/api/schedule/llm-summary');
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`LLM 요약 조회 실패: ${res.status}`);
  return res.json();
}

/** 최근 N일 일별 통계 조회 (stationId = station_index 0~4, 없으면 전체 합산) */
export async function fetchDailyStats(days = 30, stationId?: number): Promise<DailyStats[]> {
  const params = new URLSearchParams({ days: String(days) });
  if (stationId != null) params.append('stationId', String(stationId));
  const res = await fetch(`/api/stats/daily?${params}`);
  if (!res.ok) throw new Error(`통계 조회 실패: ${res.status}`);
  return res.json();
}

/** DB hourly_snapshot + 기상청 데이터 기반으로 AI 스케줄 즉시 요청
 *  (22:10 자동 스케줄러와 동일한 buildRawAiRequest() 호출, 인메모리 MQTT 미사용) */
export async function triggerScheduleRunNow(): Promise<void> {
  const res = await fetch('/ai/request', { method: 'POST' });
  if (!res.ok) throw new Error(`스케줄 실행 실패: ${res.status}`);
}

/** AI 서버로 전송할 Raw 요청 JSON 미리보기 (전송하지 않음) */
export async function fetchAiRequestPreview(): Promise<Record<string, unknown>> {
  const res = await fetch('/ai/v2/preview');
  if (!res.ok) throw new Error(`AI 요청 미리보기 실패: ${res.status}`);
  return res.json();
}

/** Raw 데이터를 AI 서버에 직접 전송 (응답은 AI 서버가 /ai/result로 콜백) */
export async function sendRawAiRequest(): Promise<string> {
  const res = await fetch('/ai/v2/send', { method: 'POST' });
  if (!res.ok) throw new Error(`AI 서버 전송 실패: ${res.status}`);
  return res.text();
}

// ---- 태양광 실측 ---------------------------------------------------

export interface HourlySolarActual {
  hour: number;
  actualKw: number;
}

/** 오늘 0시~현재 시간까지의 시간별 실제 태양광 발전량 (DB hourly_snapshot 기반) */
export async function fetchTodaySolarActual(): Promise<HourlySolarActual[]> {
  const res = await fetch('/api/stats/solar/today');
  if (res.status === 204) return [];
  if (!res.ok) throw new Error(`태양광 실측 조회 실패: ${res.status}`);
  return res.json();
}

/** 데모용 스냅샷 시드 + AI 즉시 요청 (중간발표 시연용) */
export async function triggerDemoRun(): Promise<void> {
  const res = await fetch('/api/demo/run', { method: 'POST' });
  if (!res.ok) throw new Error(`데모 실행 실패: ${res.status}`);
}

// ---- 챗봇 API ---------------------------------------------------

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * 챗봇 메시지 전송 (전체 history 포함)
 * 프론트가 history를 보유하고, 질문마다 전체 history를 백엔드로 전달.
 * 백엔드는 그대로 DGX LLM 서버 /chat으로 포워딩.
 */
export async function sendChatMessage(messages: ChatMessage[]): Promise<string> {
  const history = messages.slice(0, -1);
  const current = messages[messages.length - 1];
  const res = await fetch('/api/chat/message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: '',
      message: current.content,
      history,
    }),
  });
  if (!res.ok) throw new Error(`챗봇 오류: ${res.status}`);
  const data = await res.json();
  return data.answer ?? '';
}

// ---- MQTT 제어 명령 ---------------------------------------------------

export type ControlCommandType = 'emergency_stop' | 'restart';

export interface ControlCommandResult {
  topic: string;
  payload: {
    type: ControlCommandType;
    station_id: number;
    timestamp: string;
  };
  message: string;
}

/**
 * 백엔드를 통해 MQTT /control/station 토픽으로 제어 명령을 발행한다.
 * 반환값에 실제로 발행된 JSON payload가 포함된다.
 */
export async function sendControlCommand(
  stationId: number,
  type: ControlCommandType
): Promise<ControlCommandResult> {
  const res = await fetch('/api/control/command', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stationId, type }),
  });
  if (!res.ok) throw new Error(`제어 명령 전송 실패: ${res.status}`);
  return res.json();
}

// ---- SSE 실시간 구독 ---------------------------------------------------

export interface ScheduleUpdateEvent {
  requestId: string;
  targetDate: string;
  timestamp: string;
  schedule?: ScheduleResponse;
  costReductionKrw?: number | null;
  costReductionPct?: number | null;
  gridOnlyCostKrw?: number | null;
  llmSummaryText?: string | null;
  llmBackendDisplayText?: string | null;
  llmGenerationMethod?: string | null;
}

/**
 * 백엔드 SSE 스트림 구독
 * @param onData           텔레메트리 수신 콜백
 * @param onScheduleUpdate 스케줄 업데이트 이벤트 콜백 (선택)
 * @returns                구독 해제 함수 (컴포넌트 cleanup에서 호출)
 */
export function subscribeToTelemetry(
  onData: (stations: ChargingStation[]) => void,
  onScheduleUpdate?: (event: ScheduleUpdateEvent) => void
): () => void {
  const es = new EventSource('/sse/telemetry');

  es.addEventListener('telemetry', (event: MessageEvent) => {
    try {
      const telemetry: MqttTelemetry = JSON.parse(event.data);
      if (telemetry.stations) {
        onData(telemetry.stations.map(mqttToStation));
      }
    } catch (e) {
      console.error('[SSE] 파싱 오류:', e);
    }
  });

  if (onScheduleUpdate) {
    es.addEventListener('schedule', (event: MessageEvent) => {
      try {
        const raw = JSON.parse(event.data);
        onScheduleUpdate({
          ...raw,
          schedule: raw.schedule ? transformScheduleResponse(raw.schedule) : undefined,
        });
      } catch (e) {
        console.error('[SSE] 스케줄 이벤트 파싱 오류:', e);
      }
    });
  }

  es.onerror = (e) => {
    console.error('[SSE] 연결 오류:', e);
  };

  return () => es.close();
}
