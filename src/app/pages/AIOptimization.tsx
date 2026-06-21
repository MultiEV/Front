import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, Cell, ReferenceLine,
} from "recharts";
import { generatePowerSchedule } from "../services/mockData";
import { Brain, TrendingDown, Award, Loader2, CalendarDays, ArrowRight, Zap } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";
import {
  fetchTodaySchedule, fetchTomorrowSchedule, fetchScheduleHistory,
  subscribeToTelemetry, ScheduleResponse, StationSchedule, ScheduleHistoryItem,
  LlmSummaryData,
} from "../services/api";

function normalizeMode(mode: string | undefined): string {
  return (mode ?? "").toUpperCase();
}

// 스케줄 이력 → 비용 절감 차트 데이터 변환
// history는 createdAt DESC 순서로 오므로 reverse해서 시간 오름차순 정렬
function historyToSavingsChartData(history: { costReductionKrw?: number | null; targetDate: string }[]) {
  let cumulative = 0;
  return [...history].reverse().map((item, i) => {
    const daily = item.costReductionKrw ?? 0;
    cumulative += daily;
    return {
      day: item.targetDate.slice(5),  // "MM-DD" 형식
      dailySavings: Math.round(daily),
      cumulativeSavings: Math.round(cumulative),
    };
  });
}

// 실데이터가 없거나 모두 null인 경우의 목업 폴백
const generateCostSavingsHistoryMock = () => {
  let cumulative = 0;
  return Array.from({ length: 10 }, (_, i) => {
    const dailySave = 150000 + Math.random() * 100000;
    cumulative += dailySave;
    return { day: `${i + 1}일`, dailySavings: Math.round(dailySave), cumulativeSavings: Math.round(cumulative) };
  });
};

const generateDecisionDistribution = () => [
  { action: "ESS 충전", count: 142, fill: "#22d3ee" },
  { action: "ESS 방전", count: 128, fill: "#10b981" },
  { action: "전력 융통", count: 85, fill: "#a78bfa" },
  { action: "계통 구매", count: 75, fill: "#fbbf24" },
  { action: "대기", count: 65, fill: "#475569" },
];

const generateTransferMock = () =>
  Array.from({ length: 24 }, (_, hour) => ({
    time: `${hour.toString().padStart(2, "0")}:00`,
    transfer: hour >= 5 && hour <= 20
      ? +(Math.max(0, 10 + Math.sin(hour * 0.5) * 8 + (hour % 3) * 3)).toFixed(1)
      : 0,
  }));

function scheduleToChartData(schedule: ScheduleResponse) {
  return Array.from({ length: 24 }, (_, hour) => {
    let charging = 0, discharging = 0, gridImport = 0, gridExport = 0, transferOut = 0;
    for (const station of schedule.stations) {
      const plan = station.hourlyPlan.find(p => p.hour === hour);
      if (!plan) continue;
      const mode = normalizeMode(plan.essMode);
      if (mode === "CHARGE") charging += plan.essPower;
      else if (mode === "DISCHARGE") discharging += plan.essPower;
      gridImport += Math.max(0, plan.gridUsage);
      gridExport += Math.max(0, -plan.gridUsage);
      transferOut += (plan.transfer ?? []).reduce((s, t) => s + t.power, 0);
    }
    return {
      time: `${hour.toString().padStart(2, "0")}:00`,
      charging: +charging.toFixed(1),
      discharging: +discharging.toFixed(1),
      gridImport: +gridImport.toFixed(1),
      gridExport: +gridExport.toFixed(1),
      transferOut: +transferOut.toFixed(1),
    };
  });
}

const ESS_MODE_CONFIG: Record<string, { label: string; fill: string }> = {
  CHARGE:    { label: "ESS 충전", fill: "#22d3ee" },
  DISCHARGE: { label: "ESS 방전", fill: "#10b981" },
  TRANSFER:  { label: "충전소 간 이동", fill: "#a78bfa" },
  GRID:      { label: "계통 전력 구매", fill: "#fbbf24" },
  IDLE:      { label: "대기 (수명 보호)", fill: "#475569" },
};

function scheduleToDecisionData(schedule: ScheduleResponse) {
  const counts: Record<string, number> = {};
  for (const station of schedule.stations) {
    for (const plan of station.hourlyPlan) {
      const mode = normalizeMode(plan.essMode) || "IDLE";
      counts[mode] = (counts[mode] || 0) + 1;
    }
  }
  return Object.entries(counts).map(([mode, count]) => ({
    action: ESS_MODE_CONFIG[mode]?.label ?? mode,
    count,
    fill: ESS_MODE_CONFIG[mode]?.fill ?? "#475569",
  }));
}

function scheduleToTransferData(schedule: ScheduleResponse) {
  return Array.from({ length: 24 }, (_, hour) => {
    let totalTransfer = 0;
    for (const station of schedule.stations) {
      const plan = station.hourlyPlan.find(p => p.hour === hour);
      if (!plan || !plan.transfer?.length) continue;
      for (const t of plan.transfer) totalTransfer += t.power;
    }
    return { time: `${hour.toString().padStart(2, "0")}:00`, transfer: +totalTransfer.toFixed(1) };
  });
}

function formatDateTime(raw: string) {
  return String(raw).replace("T", " ").slice(0, 16);
}

const ESS_MODE_BADGE: Record<string, string> = {
  CHARGE:    "bg-cyan-500/10 text-cyan-400 border-cyan-500/20",
  DISCHARGE: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
  TRANSFER:  "bg-violet-500/10 text-violet-400 border-violet-500/20",
  GRID:      "bg-amber-500/10 text-amber-400 border-amber-500/20",
  IDLE:      "bg-slate-500/10 text-slate-400 border-slate-500/20",
};
const ESS_MODE_LABEL: Record<string, string> = {
  CHARGE: "충전", DISCHARGE: "방전", TRANSFER: "이동", GRID: "계통", IDLE: "대기",
};

function StationScheduleTable({ station, allStations }: { station: StationSchedule; allStations: StationSchedule[] }) {
  const plans = [...station.hourlyPlan].sort((a, b) => a.hour - b.hour);
  const getStationName = (id: number) => {
    const found = allStations.find(s => s.stationId === id);
    return found ? found.stationName : `S${id}`;
  };

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-white/[0.05]">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="bg-slate-50 dark:bg-white/[0.03]">
            {["시간", "모드", "ESS(kW)", "계통(kW)", "PV우선도", "전력 융통"].map((h, i) => (
              <th key={h} className={`px-3 py-2 font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider text-[10px] border-b border-slate-100 dark:border-violet-500/[0.08] ${
                i === 0 || i === 5 ? "text-left" : i < 5 && i > 0 ? "text-center" : "text-right"
              }`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {plans.map(p => {
            const mode = normalizeMode(p.essMode);
            const transfers = p.transfer ?? [];
            return (
              <tr key={p.hour} className="border-b border-slate-50 dark:border-white/[0.03] hover:bg-slate-50/50 dark:hover:bg-white/[0.02] transition-colors">
                <td className="px-3 py-2 font-mono text-slate-500 dark:text-slate-400 text-[11px]">
                  {p.hour.toString().padStart(2, "0")}:00
                </td>
                <td className="px-3 py-2 text-center">
                  <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold border ${ESS_MODE_BADGE[mode] ?? "bg-slate-500/10 text-slate-400 border-slate-500/20"}`}>
                    {ESS_MODE_LABEL[mode] ?? mode}
                  </span>
                </td>
                <td className={`px-3 py-2 text-center font-mono text-[11px] font-semibold ${
                  mode === "CHARGE" ? "text-cyan-400" : mode === "DISCHARGE" ? "text-emerald-400" : "text-slate-500"}`}>
                  {mode === "DISCHARGE" ? "-" : mode === "CHARGE" ? "+" : ""}{p.essPower.toFixed(1)}
                </td>
                <td className={`px-3 py-2 text-center font-mono text-[11px] font-semibold ${
                  p.gridUsage > 0 ? "text-amber-400" : p.gridUsage < 0 ? "text-emerald-400" : "text-slate-500"}`}>
                  {p.gridUsage > 0 ? "+" : ""}{p.gridUsage.toFixed(1)}
                </td>
                <td className="px-3 py-2 text-center font-mono text-[11px] text-slate-400">
                  {(p.pvPriority * 100).toFixed(0)}%
                </td>
                <td className="px-3 py-2">
                  {transfers.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {transfers.map((t, i) => (
                        <span key={i} className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 bg-violet-500/10 text-violet-400 rounded-md border border-violet-500/20">
                          <ArrowRight className="w-2 h-2" />
                          {getStationName(t.targetStationId)}
                          <span className="font-mono ml-0.5">{t.power.toFixed(1)}kW</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-slate-600 dark:text-slate-700 text-[10px]">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ClusterSummary({ schedule }: { schedule: ScheduleResponse }) {
  const plans = schedule.stations.flatMap(s => s.hourlyPlan);
  const totalChargeKwh = plans.filter(p => normalizeMode(p.essMode) === "CHARGE").reduce((s, p) => s + p.essPower, 0);
  const totalDischargeKwh = plans.filter(p => normalizeMode(p.essMode) === "DISCHARGE").reduce((s, p) => s + p.essPower, 0);
  const totalGridImportKwh = plans.reduce((s, p) => s + Math.max(0, p.gridUsage), 0);
  const totalTransferKwh = plans.reduce((s, p) => s + (p.transfer ?? []).reduce((ts, t) => ts + t.power, 0), 0);

  const stats = [
    { label: "총 ESS 충전량", value: totalChargeKwh.toFixed(0), unit: "kWh", color: "text-cyan-400", bg: "bg-cyan-500/10 border-cyan-500/20" },
    { label: "총 ESS 방전량", value: totalDischargeKwh.toFixed(0), unit: "kWh", color: "text-emerald-400", bg: "bg-emerald-500/10 border-emerald-500/20" },
    { label: "총 계통 구매량", value: totalGridImportKwh.toFixed(0), unit: "kWh", color: "text-amber-400", bg: "bg-amber-500/10 border-amber-500/20" },
    { label: "총 충전소 간 융통", value: totalTransferKwh.toFixed(0), unit: "kWh", color: "text-violet-400", bg: "bg-violet-500/10 border-violet-500/20" },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-white/[0.04]">
      {stats.map(({ label, value, unit, color, bg }) => (
        <div key={label} className={`text-center p-3 rounded-xl border ${bg}`}>
          <div className="text-[11px] text-slate-400 mb-1">{label}</div>
          <div className={`text-xl font-bold ${color}`}>{value}</div>
          <div className="text-[11px] text-slate-500">{unit}</div>
        </div>
      ))}
    </div>
  );
}

const ChartTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-white/10 bg-[#0e1220]/95 backdrop-blur-xl px-4 py-3 shadow-2xl">
      <p className="text-xs font-semibold text-slate-300 mb-2">{label}</p>
      {payload.map((p: any) => (
        <div key={p.name} className="flex items-center gap-2 text-xs">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
          <span className="text-slate-400">{p.name}</span>
          <span className="font-semibold text-white ml-auto pl-4">{typeof p.value === "number" ? p.value.toFixed(1) : p.value}</span>
        </div>
      ))}
    </div>
  );
};

export function AIOptimization() {
  const [selectedStationIdx, setSelectedStationIdx] = useState<number>(0);
  const queryClient = useQueryClient();

  useEffect(() => {
    const unsubscribe = subscribeToTelemetry(() => {}, (ev) => {
      if (ev.schedule) {
        queryClient.setQueryData(["schedule-tomorrow"], ev.schedule);
      } else {
        queryClient.invalidateQueries({ queryKey: ["schedule-tomorrow"] });
      }

      // SSE로 받은 비용 절감 데이터를 history 캐시에 즉시 반영
      if (ev.costReductionKrw != null || ev.costReductionPct != null) {
        const prev = queryClient.getQueryData<ScheduleHistoryItem[]>(["schedule-history"]) ?? [];
        if (!prev.some(h => h.requestId === ev.requestId)) {
          queryClient.setQueryData<ScheduleHistoryItem[]>(["schedule-history"], [{
            requestId: ev.requestId,
            targetDate: ev.targetDate,
            createdAt: ev.timestamp,
            status: "SUCCESS",
            costReductionKrw: ev.costReductionKrw ?? null,
            costReductionPct: ev.costReductionPct ?? null,
            gridOnlyCostKrw:  ev.gridOnlyCostKrw  ?? null,
            llmSummaryText: ev.llmSummaryText ?? null,
            llmGenerationMethod: ev.llmGenerationMethod ?? null,
          }, ...prev]);
        }
      }
      queryClient.invalidateQueries({ queryKey: ["schedule-history"] });

      // LLM 요약 캐시도 즉시 갱신
      if (ev.llmSummaryText) {
        queryClient.setQueryData<LlmSummaryData | null>(["llm-summary"], {
          requestId: ev.requestId,
          targetDate: ev.targetDate,
          createdAt: ev.timestamp,
          llmSummaryText: ev.llmSummaryText,
          llmBackendDisplayText: ev.llmBackendDisplayText ?? null,
          llmGenerationMethod: ev.llmGenerationMethod ?? null,
        });
      }
    });
    return unsubscribe;
  }, [queryClient]);

  const { data: todaySchedule, isLoading: todayLoading } = useQuery({
    queryKey: ["schedule-tomorrow"],
    queryFn: async () => (await fetchTomorrowSchedule()) ?? fetchTodaySchedule(),
    staleTime: Infinity, refetchInterval: false, refetchOnMount: true, refetchOnWindowFocus: false,
  });

  const { data: mockPowerSchedule } = useQuery({ queryKey: ["power-schedule"], queryFn: () => Promise.resolve(generatePowerSchedule()) });

  // 실제 스케줄 이력으로 비용 절감 차트 생성
  const { data: scheduleHistory } = useQuery({
    queryKey: ["schedule-history"],
    queryFn: fetchScheduleHistory,
    staleTime: 30 * 1000,
    refetchInterval: 30 * 1000,
    retry: false,
  });

  const savingsHistory = (() => {
    if (scheduleHistory && scheduleHistory.length > 0 && scheduleHistory.some(h => h.costReductionKrw != null)) {
      return historyToSavingsChartData(scheduleHistory);
    }
    return generateCostSavingsHistoryMock();
  })();
  const latestPct = scheduleHistory?.find(h => h.costReductionPct != null)?.costReductionPct ?? null;
  const { data: mockDecisionDist } = useQuery({ queryKey: ["decision-distribution"], queryFn: () => Promise.resolve(generateDecisionDistribution()) });

  const activeSchedule = todaySchedule;
  const isLoadingSchedule = todayLoading;
  const isMockData = !isLoadingSchedule && !activeSchedule;

  const chartData = activeSchedule ? scheduleToChartData(activeSchedule) : (mockPowerSchedule ?? []);
  const decisionData = activeSchedule ? scheduleToDecisionData(activeSchedule) : (mockDecisionDist ?? []);
  const hasTransfers = activeSchedule
    ? activeSchedule.stations.some(s => s.hourlyPlan.some(p => (p.transfer ?? []).length > 0)) : false;
  const transferData = activeSchedule && hasTransfers
    ? scheduleToTransferData(activeSchedule)
    : generateTransferMock();

  const cardBase = "rounded-2xl border card-bg-violet border-slate-200/60 dark:border-violet-500/[0.08] shadow-sm dark:shadow-none overflow-hidden";

  return (
    <div className="space-y-6">
      {/* 헤더 */}
      <div className="animate-fade-up">
        <div className="flex items-center gap-2.5 mb-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-60" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-violet-500" />
          </span>
          <span className="text-xs text-violet-500 dark:text-violet-400 font-semibold tracking-widest uppercase">AI · SAC Optimization</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">
          <span className="text-gradient-violet">AI 강화학습</span>
          <span className="text-slate-800 dark:text-white"> 최적화</span>
        </h1>
        <p className="text-sm text-slate-500 mt-1">강화학습(SAC) 모델 기반 전력 스케줄링 및 운영 성과 분석</p>
      </div>

      {/* 스케줄 차트 */}
      <div className={`${cardBase} animate-fade-up-1`}>
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-violet-500/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">24시간 충·방전 및 전력 융통 스케줄</h2>
            <p className="text-xs text-slate-400 mt-0.5">AI 모델이 예측한 하루의 최적 제어 타임라인</p>
          </div>
          {/* 메타 정보 */}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            {activeSchedule ? (
              <>
                <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 bg-emerald-500/10 text-emerald-400 rounded-full font-semibold border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  실제 AI 스케줄 (SAC)
                </span>
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <CalendarDays className="w-3 h-3" />대상일: {activeSchedule.targetDate}
                </span>
                <span className="text-[11px] text-slate-500">· 생성: {formatDateTime(activeSchedule.createdAt)}</span>
                <span className="text-[11px] text-slate-500">· 상태: {activeSchedule.status}</span>
              </>
            ) : isMockData ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 bg-amber-500/10 text-amber-400 rounded-full font-semibold border border-amber-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                시뮬레이션 데이터 (실제 스케줄 없음)
              </span>
            ) : null}
          </div>
        </div>
        <div className="p-6">
          {isLoadingSchedule ? (
            <div className="skeleton rounded-xl h-[320px]" />
          ) : (
            <ResponsiveContainer width="100%" height={320}>
              <AreaChart data={chartData}>
                <defs>
                  {[["gradCharge","#22d3ee"],["gradDischarge","#10b981"],["gradGrid","#fbbf24"],["gradTransfer","#a78bfa"]].map(([id, color]) => (
                    <linearGradient key={id} id={id} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={color} stopOpacity={0} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="time" stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                <YAxis tickFormatter={(v) => `${v}kW`} stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                <Tooltip content={<ChartTooltip />} />
                <Legend formatter={(v) => <span style={{ color: "#94a3b8", fontSize: "11px" }}>{v}</span>} />
                <ReferenceLine
                  x={`${new Date().getHours().toString().padStart(2, "0")}:00`}
                  stroke="#22d3ee" strokeDasharray="3 3" strokeOpacity={0.6}
                  label={{ value: "NOW", position: "insideTopRight", fontSize: 9, fill: "#22d3ee", fontWeight: 700 }}
                />
                <Area type="monotone" dataKey="charging" stackId="1" stroke="#22d3ee" strokeWidth={2} fill="url(#gradCharge)" fillOpacity={1} name="ESS 충전 (kW)" />
                <Area type="monotone" dataKey="discharging" stackId="2" stroke="#10b981" strokeWidth={2} fill="url(#gradDischarge)" fillOpacity={1} name="ESS 방전 (kW)" />
                <Area type="monotone" dataKey="gridImport" stackId="3" stroke="#fbbf24" strokeWidth={2} fill="url(#gradGrid)" fillOpacity={1} name="계통 구매 (kW)" />
                {activeSchedule && <Area type="monotone" dataKey="transferOut" stackId="4" stroke="#a78bfa" strokeWidth={2} fill="url(#gradTransfer)" fillOpacity={1} name="충전소 간 융통 (kW)" />}
                {!activeSchedule && <Area type="monotone" dataKey="solarGeneration" stackId="4" stroke="#fb923c" strokeWidth={2} fill="url(#gradGrid)" fillOpacity={0.5} name="태양광 발전 (kW)" />}
              </AreaChart>
            </ResponsiveContainer>
          )}
          {activeSchedule && <ClusterSummary schedule={activeSchedule} />}
          {!activeSchedule && (
            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { label: "야간 스케줄링", time: "22:00 - 06:00", desc: "저렴한 심야 전력으로 ESS 충전", color: "text-cyan-400", bg: "bg-cyan-500/10 border-cyan-500/20" },
                { label: "피크타임 대응", time: "10:00 - 16:00", desc: "ESS 방전 및 잉여전력 수급", color: "text-emerald-400", bg: "bg-emerald-500/10 border-emerald-500/20" },
                { label: "재생에너지 활용", time: "09:00 - 17:00", desc: "태양광 우선 사용 및 잉여분 저장", color: "text-amber-400", bg: "bg-amber-500/10 border-amber-500/20" },
              ].map(({ label, time, desc, color, bg }) => (
                <div key={label} className={`text-center p-4 rounded-xl border ${bg}`}>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">{label}</div>
                  <div className={`text-lg font-bold ${color} mb-1`}>{time}</div>
                  <div className="text-xs text-slate-400">{desc}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* P2P 전력 융통 - 항상 표시 (실데이터 없으면 시뮬레이션) */}
      <div className={`${cardBase} animate-fade-up-2`}>
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-violet-500/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-violet-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">충전소 간 전력 융통 (P2P Transfer)</h2>
              <p className="text-xs text-slate-400 mt-0.5">잉여 태양광·ESS 전력의 시간대별 융통량</p>
            </div>
          </div>
          {!hasTransfers && (
            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
              시뮬레이션
            </span>
          )}
        </div>
        <div className="p-6">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={transferData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.1)" />
              <XAxis dataKey="time" stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
              <YAxis tickFormatter={(v) => `${v}kW`} stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="transfer" name="시간대별 융통량 (kW)" fill="#a78bfa" fillOpacity={0.7} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 비용 절감 + 의사결정 분포 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fade-up-2">
        <div className={cardBase}>
          <div className="px-5 pt-5 pb-4 border-b border-slate-100 dark:border-violet-500/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">누적 비용 절감 추이</h2>
              {scheduleHistory && scheduleHistory.some(h => h.costReductionKrw != null) ? (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  실데이터 ({scheduleHistory.length}건)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  시뮬레이션
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {scheduleHistory && scheduleHistory.some(h => h.costReductionKrw != null)
                ? "AI 스케줄 이력 기반 절감액 누적"
                : "AI 도입으로 인한 전기요금 절감 효과 (시뮬레이션)"}
            </p>
            {latestPct != null && (
              <div className="mt-3 flex items-center gap-3 p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/10">
                <span className="text-2xl font-bold text-emerald-400">{latestPct.toFixed(1)}%</span>
                <div>
                  <div className="text-xs font-semibold text-emerald-300">AI 비용 절감률</div>
                  <div className="text-[11px] text-slate-400">계통 단독 운영 대비 · 최근 스케줄 기준</div>
                </div>
              </div>
            )}
          </div>
          <div className="p-5">
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={savingsHistory}>
                <defs>
                  <linearGradient id="gradSavings" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="day" stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                <YAxis tickFormatter={(v) => `₩${(v / 10000).toFixed(0)}만`} width={70} stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="cumulativeSavings" stroke="#10b981" strokeWidth={2.5}
                  fillOpacity={1} fill="url(#gradSavings)" name="누적 비용 절감액" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={cardBase}>
          <div className="px-5 pt-5 pb-4 border-b border-slate-100 dark:border-violet-500/[0.08]">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">AI 실시간 의사결정 분포</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {activeSchedule
                ? `실제 스케줄 기반 (${activeSchedule.stations.length}개 충전소 × 24시간)`
                : "강화학습 에이전트의 제어 명령 비율 (시뮬레이션)"}
            </p>
          </div>
          <div className="p-5">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={decisionData} layout="horizontal">
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="action" stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                <YAxis stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="count" name="결정 횟수" radius={[4, 4, 0, 0]}>
                  {decisionData.map((entry, i) => <Cell key={`cell-${i}`} fill={entry.fill} fillOpacity={0.8} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.04]">
              {decisionData.map((item) => (
                <div key={item.action} className="flex items-center gap-1.5 text-xs">
                  <div className="w-2 h-2 rounded-full shrink-0" style={{ background: item.fill }} />
                  <span className="text-slate-400 dark:text-slate-500 truncate">{item.action}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 충전소별 24시간 스케줄 상세 */}
      {activeSchedule && activeSchedule.stations.length > 0 && (
        <div className={`${cardBase} animate-fade-up-3`}>
          <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-violet-500/[0.08] flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">충전소별 24시간 스케줄 상세</h2>
              <p className="text-xs text-slate-400 mt-0.5">각 충전소의 시간대별 ESS 제어 명령 및 전력 융통 계획</p>
            </div>
            <Select value={String(selectedStationIdx)} onValueChange={v => setSelectedStationIdx(Number(v))}>
              <SelectTrigger className="w-44 h-8 text-xs rounded-xl border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.04] shrink-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {activeSchedule.stations.map((st, i) => (
                  <SelectItem key={st.stationId} value={String(i)}>
                    {st.stationName || `충전소 ${st.stationId}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="p-6">
            {activeSchedule.stations[selectedStationIdx] && (
              <StationScheduleTable station={activeSchedule.stations[selectedStationIdx]} allStations={activeSchedule.stations} />
            )}
            {activeSchedule.stations[selectedStationIdx] && (() => {
              const plans = activeSchedule.stations[selectedStationIdx].hourlyPlan;
              const chargeHours = plans.filter(p => normalizeMode(p.essMode) === "CHARGE").length;
              const dischargeHrs = plans.filter(p => normalizeMode(p.essMode) === "DISCHARGE").length;
              const idleHours = plans.filter(p => normalizeMode(p.essMode) === "IDLE").length;
              const totalGrid = plans.reduce((s, p) => s + Math.max(0, p.gridUsage), 0);
              const totalTransfer = plans.reduce((s, p) => s + (p.transfer ?? []).reduce((ts, t) => ts + t.power, 0), 0);
              return (
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[
                    { label: "충전 시간", value: `${chargeHours}h`, color: "text-cyan-400", bg: "bg-cyan-500/10 border-cyan-500/20" },
                    { label: "방전 시간", value: `${dischargeHrs}h`, color: "text-emerald-400", bg: "bg-emerald-500/10 border-emerald-500/20" },
                    { label: "대기 시간", value: `${idleHours}h`, color: "text-slate-400", bg: "bg-slate-500/10 border-slate-500/20" },
                    { label: "계통 총사용량", value: `${totalGrid.toFixed(0)}kWh`, color: "text-amber-400", bg: "bg-amber-500/10 border-amber-500/20" },
                    { label: "융통 송전량", value: `${totalTransfer.toFixed(0)}kWh`, color: "text-violet-400", bg: "bg-violet-500/10 border-violet-500/20" },
                  ].map(({ label, value, color, bg }) => (
                    <div key={label} className={`text-center p-3 rounded-xl border ${bg}`}>
                      <div className="text-[11px] text-slate-400 mb-1">{label}</div>
                      <div className={`text-base font-bold ${color}`}>{value}</div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* AI 모델 정보 */}
      <div className={`${cardBase} animate-fade-up-3`}>
        <div className="px-5 pt-5 pb-4 border-b border-slate-100 dark:border-violet-500/[0.08] flex items-center gap-2">
          <Brain className="w-4 h-4 text-violet-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">강화학습 모델 아키텍처</h2>
            <p className="text-xs text-slate-400 mt-0.5">다중 충전소 관제에 적용된 하이퍼파라미터 및 구조</p>
          </div>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {[
              { title: "알고리즘", icon: <Brain className="w-3.5 h-3.5 text-cyan-400" />, items: [["종류", "SAC (Soft Actor-Critic)"], ["버전", "ev-rl-scheduler-v3"], ["후처리", "Rule-based Transfer"]] },
              { title: "학습 설정", icon: <TrendingDown className="w-3.5 h-3.5 text-violet-400" />, items: [["학습률", "3e-4"], ["학습 스텝", "1M steps"], ["디바이스", "CUDA (GPU)"]] },
            ].map(({ title, icon, items }) => (
              <div key={title} className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/[0.05]">
                <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2.5 flex items-center gap-1.5">
                  {icon}{title}
                </h4>
                <div className="space-y-1.5">
                  {items.map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="text-[11px] text-slate-400">{k}</span>
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="p-3 rounded-xl bg-violet-500/5 border border-violet-500/15">
            <h4 className="text-xs font-semibold text-violet-300 mb-2 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5" />최적화 목표 (Objective Function)
            </h4>
            <ul className="text-[11px] text-violet-300/70 space-y-1 list-disc list-inside">
              <li>전력 구매 비용 최소화 (피크시간대 계통 전력 회피)</li>
              <li>충전소 간 P2P 전력 융통을 통한 자급률 극대화</li>
              <li>ESS 배터리 급격한 충방전(고심도 DoD) 방지로 수명 연장</li>
            </ul>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(ESS_MODE_CONFIG).map(([key, cfg]) => (
              <span key={key} className="inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-full border"
                style={{ background: cfg.fill + "15", borderColor: cfg.fill + "40", color: cfg.fill }}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: cfg.fill }} />
                {cfg.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
