import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, ReferenceLine,
} from "recharts";
import { fetchDailyStats, fetchTodaySchedule, fetchTomorrowSchedule, ScheduleResponse, STATION_META } from "../services/api";
import { Calendar, Sun, Download, BarChart3 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";

function scheduleToHourlyData(schedule: ScheduleResponse, stationFilter = "all") {
  const filtered = stationFilter !== "all"
    ? schedule.stations.filter(s => String(s.stationId) === stationFilter)
    : schedule.stations;
  return Array.from({ length: 24 }, (_, hour) => {
    let gridUsage = 0, essPower = 0;
    for (const station of filtered) {
      const plan = station.hourlyPlan.find(p => p.hour === hour);
      if (!plan) continue;
      gridUsage += Math.max(0, plan.gridUsage);
      essPower += Math.abs(plan.essPower);
    }
    return {
      time: `${hour.toString().padStart(2, "0")}:00`,
      gridUsage: +gridUsage.toFixed(1),
      essOperation: +essPower.toFixed(1),
    };
  });
}

const ChartTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-white/10 bg-[#0e1220]/95 backdrop-blur-xl px-4 py-3 shadow-2xl">
      <p className="text-xs font-semibold text-slate-300 mb-2">{label}</p>
      {payload.map((p: any) => (
        <div key={p.name} className="flex items-center gap-2 text-xs">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color ?? p.fill }} />
          <span className="text-slate-400">{p.name}</span>
          <span className="font-semibold text-white ml-auto pl-4">{typeof p.value === "number" ? p.value.toFixed(1) : p.value}</span>
        </div>
      ))}
    </div>
  );
};

export function Statistics() {
  const [stationFilter, setStationFilter] = useState("all");

  const today = new Date().toISOString().slice(0, 10);
  const stationIdParam = stationFilter !== "all" ? parseInt(stationFilter) : undefined;

  const { data: rawDailyStats } = useQuery({
    queryKey: ["daily-stats", stationFilter],
    queryFn: () => fetchDailyStats(7, stationIdParam),
    staleTime: 10 * 60 * 1000,
  });

  const { data: todaySchedule } = useQuery({
    queryKey: ["schedule-tomorrow"],
    queryFn: async () => (await fetchTomorrowSchedule()) ?? fetchTodaySchedule(),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const hourlyData = todaySchedule ? scheduleToHourlyData(todaySchedule, stationFilter) : [];

  const todayData = useMemo(() => (rawDailyStats ?? []).filter(d => d.date === today), [rawDailyStats, today]);
  const todayConsumption = useMemo(() => todayData.reduce((s, d) => s + d.consumption, 0), [todayData]);
  const todaySolar = useMemo(() => todayData.reduce((s, d) => s + d.solar, 0), [todayData]);

  const handleDownloadReport = () => {
    if (!rawDailyStats?.length) return;
    const headers = ["날짜", "총 소비량(kWh)", "태양광 발전량(kWh)", "계통 전력(kWh)", "평균 SoC(%)", "최대 수요(대)"];
    const rows = rawDailyStats.map(d => [
      d.date,
      d.consumption.toFixed(1),
      d.solar.toFixed(4),
      d.grid.toFixed(1),
      d.avgSoc.toFixed(1),
      d.peakDemand.toString(),
    ]);
    const csv = [headers, ...rows].map(row => row.join(",")).join("\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `전력통계_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardBase = "rounded-2xl border card-bg-emerald border-slate-200/60 dark:border-emerald-500/[0.08] shadow-sm dark:shadow-none overflow-hidden transition-shadow duration-300";

  return (
    <div className="space-y-6">
      {/* 헤더 */}
      <div className="flex items-start justify-between gap-4 animate-fade-up">
        <div>
          <div className="flex items-center gap-2.5 mb-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <span className="text-xs text-emerald-500 dark:text-emerald-400 font-semibold tracking-widest uppercase">Statistics & Reports</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">
            <span className="text-gradient-emerald">통계 및</span>
            <span className="text-slate-800 dark:text-white"> 리포트</span>
          </h1>
          <p className="text-sm text-slate-500 mt-1">전력 사용 분석 및 AI 최적화 운영 현황</p>
        </div>
        <button
          onClick={handleDownloadReport}
          disabled={!rawDailyStats?.length}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold
            border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300
            hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-all mt-1
            disabled:opacity-40 disabled:cursor-not-allowed">
          <Download className="w-3.5 h-3.5" />리포트 다운로드
        </button>
      </div>

      {/* 필터 */}
      <div className="flex gap-3 animate-fade-up-1">
        <Select value={stationFilter} onValueChange={setStationFilter}>
          <SelectTrigger className="w-48 rounded-xl border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.04] text-sm">
            <SelectValue placeholder="충전소 선택" />
          </SelectTrigger>
          <SelectContent className="dark:bg-[#0e1220] dark:border-white/[0.08]">
            <SelectItem value="all">전체 충전소</SelectItem>
            {Object.entries(STATION_META).map(([id, meta]) => (
              <SelectItem key={id} value={id}>{meta.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* KPI 카드 2개 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-fade-up-2">
        <div className={`${cardBase} p-5`}>
          <div className="flex items-center gap-2 mb-3">
            <Calendar className="w-4 h-4 text-violet-400" />
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">오늘 전력 사용</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-bold text-slate-800 dark:text-white">
              {todayConsumption > 0 ? todayConsumption.toFixed(0) : "—"}
            </span>
            <span className="text-sm text-slate-400">{todayConsumption > 0 ? "kWh" : ""}</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">{todayConsumption > 0 ? "오늘 누적" : "데이터 없음"}</p>
          {todayConsumption > 0 && (
            <div className="mt-3 w-full bg-slate-100 dark:bg-white/[0.06] rounded-full h-1.5">
              <div className="bg-violet-400 h-1.5 rounded-full" style={{ width: "60%" }} />
            </div>
          )}
        </div>

        <div className={`${cardBase} p-5`}>
          <div className="flex items-center gap-2 mb-3">
            <Sun className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">오늘 태양광 발전량</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-bold text-slate-800 dark:text-white">
              {todaySolar > 0 ? todaySolar.toFixed(4) : "—"}
            </span>
            <span className="text-sm text-slate-400">{todaySolar > 0 ? "kWh" : ""}</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">{todaySolar > 0 ? "오늘 태양광 발전" : "데이터 없음"}</p>
          {todaySolar > 0 && (
            <div className="mt-3 w-full bg-slate-100 dark:bg-white/[0.06] rounded-full h-1.5">
              <div className="bg-amber-400 h-1.5 rounded-full"
                style={{ width: `${Math.min(100, (todaySolar / Math.max(todayConsumption, 1)) * 100)}%` }} />
            </div>
          )}
        </div>
      </div>

      {/* 일별 전력 소비 추이 */}
      <div className={`${cardBase} animate-fade-up-3`}>
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-emerald-500/[0.08] flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-blue-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">일별 전력 소비 추이 (최근 7일)</h2>
            <p className="text-xs text-slate-400 mt-0.5">소비량 및 태양광 발전량</p>
          </div>
        </div>
        <div className="p-6">
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={rawDailyStats}>
              <defs>
                <linearGradient id="gradConsumption" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradSolar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#fbbf24" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.1)" />
              <XAxis dataKey="date" stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
              <YAxis stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
              <Tooltip content={<ChartTooltip />} />
              <Legend formatter={(v) => <span style={{ color: "#94a3b8", fontSize: "11px" }}>{v}</span>} />
              <ReferenceLine
                x={today}
                stroke="#22d3ee" strokeDasharray="3 3" strokeOpacity={0.6}
                label={{ value: "오늘", position: "insideTopRight", fontSize: 9, fill: "#22d3ee", fontWeight: 700 }}
              />
              <Area type="monotone" dataKey="consumption" stroke="#3b82f6" strokeWidth={2.5}
                fill="url(#gradConsumption)" fillOpacity={1} name="총 소비량 (kWh)" />
              <Area type="monotone" dataKey="solar" stroke="#fbbf24" strokeWidth={2.5}
                fill="url(#gradSolar)" fillOpacity={1} name="태양광 발전 (kWh)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 시간대별 패턴 */}
      <div className={`${cardBase} animate-fade-up-3`}>
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-emerald-500/[0.08]">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">AI 스케줄 기반 계통 구매 · ESS 운용 계획</h2>
          <p className="text-xs text-slate-400 mt-0.5">오늘의 시간대별 AI 에너지 운용 계획</p>
        </div>
        <div className="p-6">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={hourlyData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.1)" />
              <XAxis dataKey="time" stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
              <YAxis stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
              <Tooltip content={<ChartTooltip />} />
              <Legend formatter={(v) => <span style={{ color: "#94a3b8", fontSize: "11px" }}>{v}</span>} />
              <ReferenceLine
                x={`${new Date().getHours().toString().padStart(2, "0")}:00`}
                stroke="#22d3ee" strokeDasharray="3 3" strokeOpacity={0.6}
                label={{ value: "NOW", position: "insideTopRight", fontSize: 9, fill: "#22d3ee", fontWeight: 700 }}
              />
              <Bar dataKey="gridUsage" fill="#3b82f6" fillOpacity={0.8} name="계통 구매 계획 (kW)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="essOperation" fill="#10b981" fillOpacity={0.8} name="ESS 운용량 (kW)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
