# 시스템 시퀀스 다이어그램

## AI 스케줄링 플로우

```mermaid
sequenceDiagram
    autonumber
    actor ACTOR as SchedulerTrigger
    participant SS as SchedulingService
    participant RB as AiRequestBuilder
    participant AC as AiServerClient
    participant API as AI Scheduling API
    participant DP as DataPreprocessor
    participant FE as ForecastingEngine
    participant RL as RLInferenceEngine
    participant AB as AiResponseBuilder

    Note over RB: [AiRequestData]<br/>- request_id: String<br/>- timestamp: String<br/>- cluster_state (time_index, day_of_week, tou_price, grid_limit, transfer_enabled)<br/>- stations (station_id, current_state, constraints)<br/>-- current_state (demand_count, chargers, power, soc)<br/>-- constraints (soc_min, soc_max, ess_max_charge, ess_max_discharge)

    ACTOR->>+SS: runScheduling()

    SS->>+RB: buildAiRequest()

    RB->>RB: buildClusterState()
    RB->>RB: buildStations()

    loop station_id = 0..4
        RB->>RB: toStationDto(station)
        RB->>RB: calculateDemandCount(station)
        RB->>RB: buildChargers(station)
        RB->>RB: buildPower(station)
    end

    RB-->>-SS: requestDto: AiRequestData

    SS->>+AC: requestSchedule(requestDto)

    AC->>+API: POST /schedule(requestDto)

    API->>+DP: normalizeInputData(requestDto)

    Note right of DP: [입력 검증 + 전처리]<br/>- station_count_check == 5<br/>- charger_count_check == 5 / station<br/>- soc_range_check: 0.1 <= soc <= 0.9<br/>- min-max normalization 수행

    DP-->>-API: normData: NormalizedInputData

    alt 입력 검증 실패
        API-->>AC: errorResponseJson
        AC-->>-SS: failedDto: AiResponseData
        SS->>SS: saveAiResult(failedDto)
        SS-->>-ACTOR: scheduling failed

    else 입력 검증 성공
        API->>+FE: predictPvGeneration(normData)
        FE-->>-API: pvForecast: PvForecastData

        API->>+FE: predictChargingLoad(requestDto)
        FE-->>-API: loadForecast: LoadForecastData

        API->>+DP: buildRLInputStateVector(normData, pvForecast, loadForecast)
        DP-->>-API: rlStateVector: float[]

        API->>+DP: encodeTopologyTensor(transferTopologyData)
        DP-->>-API: topologyTensor: float[][]

        API->>+RL: runSacPolicyInference(rlStateVector, topologyTensor)

        Note right of RL: [SAC 강화학습 출력]<br/>- ess_power_ratio_schedule_by_station<br/>- pv_priority_schedule_by_station<br/>- transfer_power_ratio_schedule_by_time

        RL-->>API: rawAction: RawActionOutput

        API->>RL: applyConstraintCorrection(rawAction, constraintsList)

        Note right of RL: [제약조건 보정]<br/>- soc_min / soc_max<br/>- ess_max_charge / ess_max_discharge<br/>- grid_limit, transfer capacity<br/>- inactive_station_masking

        RL-->>-API: scaledAction: ScaledActionOutput

        API->>+AB: assembleClusterSchedule(scaledAction)

        loop station_id = 0..4
            loop hour = 0..23
                AB->>AB: hourly_plan[hour] 매핑
            end
        end

        AB-->>API: clusterSched: AssembledClusterSchedule

        API->>AB: buildAiResponse(request_id, timestamp, clusterSched)
        AB-->>-API: responseDto: AiResponseData

        API-->>-AC: 200 OK + responseJson

        AC-->>-SS: aiResponseDto: AiResponseData

        SS->>SS: saveAiResult(aiResponseDto)
        Note right of SS: DB 저장<br/>- schedule_job, schedule_result<br/>- hourly_plan, transfer, schedule_metrics

        SS-->>-ACTOR: scheduling completed
    end
```

---

## SSE 데이터 흐름

```mermaid
sequenceDiagram
    participant IoT as IoT 디바이스
    participant MQTT as MQTT Broker
    participant BE as Spring Boot
    participant DB as PostgreSQL
    participant FE as 프론트엔드

    IoT->>MQTT: publish telemetry
    MQTT->>BE: MqttSubscriber.onMessage()
    BE->>BE: DataProcessingService.process()
    BE->>DB: TelemetryPersistenceService.persist() (hourly_snapshot)
    BE->>FE: SSE telemetry 이벤트 브로드캐스트

    FE->>BE: GET /api/telemetry/latest (초기 로드)
    BE-->>FE: 인메모리 최신 데이터

    Note over FE: subscribeToTelemetry()<br/>→ setStations() 호출<br/>→ KPI·테이블·지도 즉시 갱신
```

---

## AI 결과 콜백 및 SSE 전파

```mermaid
sequenceDiagram
    participant AI as AI 서버
    participant BE as Spring Boot
    participant DB as PostgreSQL
    participant FE as 프론트엔드

    AI->>BE: POST /ai/result (AiResponseDto)
    BE->>DB: scheduleResultService.saveAiResult()
    BE->>FE: SSE schedule 이벤트 브로드캐스트

    alt ev.schedule 있음
        FE->>FE: queryClient.setQueryData(["schedule-today"], ev.schedule)
        Note right of FE: DB 재요청 없이 캐시 직접 갱신
    else ev.schedule 없음
        FE->>BE: GET /api/schedule/today (재조회)
        BE-->>FE: DB에서 읽은 스케줄
    end

    Note over FE: Dashboard·AIOptimization 동시 갱신<br/>(queryKey 공유)
```
