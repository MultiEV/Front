import { useEffect, useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Zap, Sun, BatteryCharging, Activity, CalendarCheck, Loader2,
  Droplets, Wind, Cloud, CloudRain, Snowflake, TrendingUp, Wifi
} from "lucide-react";
import { fetchCurrentWeather, fetchWeatherForecast, skyToLabel, precipToLabel, ForecastHour } from "../services/weatherApi";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, ReferenceLine,
} from "recharts";
import {
  fetchLatestTelemetry, mqttToStation, subscribeToTelemetry,
  fetchTodaySchedule, fetchTomorrowSchedule, ChargingStation, ScheduleResponse,
} from "../services/api";

// ── 숫자 카운트업 훅 ──────────────────────────────────────
function useCountUp(target: number, duration = 700): number {
  const safeTarget = isNaN(target) ? 0 : target;
  const [current, setCurrent] = useState(safeTarget);
  const rafRef = useRef<number>();
  const prevTargetRef = useRef<number | null>(null);

  useEffect(() => {
    const from = prevTargetRef.current ?? 0;
    prevTargetRef.current = safeTarget;
    if (from === safeTarget) return;
    const startTime = performance.now();
    const tick = (now: number) => {
      const t = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setCurrent(from + (safeTarget - from) * eased);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [safeTarget, duration]);

  return current;
}

// ── KPI 카드 컬러 설정 ─────────────────────────────────────
const kpiColors = {
  amber:   { iconBg: "bg-amber-400/10",   topLine: "top-line-amber",   glow: "card-glow-amber",   cardBg: "card-bg-amber",   border: "border-amber-200/80 dark:border-amber-500/[0.12]" },
  blue:    { iconBg: "bg-blue-400/10",    topLine: "top-line-blue",    glow: "card-glow-blue",    cardBg: "card-bg-blue",    border: "border-blue-200/80 dark:border-blue-500/[0.12]" },
  emerald: { iconBg: "bg-emerald-400/10", topLine: "top-line-emerald", glow: "card-glow-emerald", cardBg: "card-bg-emerald", border: "border-emerald-200/80 dark:border-emerald-500/[0.12]" },
  cyan:    { iconBg: "bg-cyan-400/10",    topLine: "top-line-cyan",    glow: "card-glow-cyan",    cardBg: "card-bg-cyan",    border: "border-cyan-200/80 dark:border-cyan-500/[0.12]" },
} as const;
type KpiColor = keyof typeof kpiColors;

function SkyIcon({ sky, pty }: { sky: number; pty: number }) {
  if (pty === 1 || pty === 4) return <CloudRain className="w-5 h-5 text-blue-400" />;
  if (pty === 3) return <Snowflake className="w-5 h-5 text-blue-200" />;
  if (pty === 2) return <CloudRain className="w-5 h-5 text-slate-400" />;
  if (sky === 1) return <Sun className="w-5 h-5 text-amber-400" />;
  if (sky === 3) return <Cloud className="w-5 h-5 text-slate-400" />;
  return <Cloud className="w-5 h-5 text-slate-500" />;
}

function scheduleToHourlyData(schedule: ScheduleResponse) {
  return Array.from({ length: 24 }, (_, hour) => {
    let gridUsage = 0, essPower = 0;
    for (const station of schedule.stations) {
      const plan = station.hourlyPlan.find(p => p.hour === hour);
      if (!plan) continue;
      gridUsage += Math.max(0, plan.gridUsage);
      essPower += plan.essPower;
    }
    return {
      time: `${hour.toString().padStart(2, "0")}:00`,
      gridUsage: +gridUsage.toFixed(1),
      essPower: +essPower.toFixed(1),
    };
  });
}

interface KpiCardProps {
  icon: React.ReactNode;
  label: string;
  value: number;
  unit: string;
  decimals?: number;
  suffix?: string;
  color: KpiColor;
  delay?: string;
}
function KpiCard({ icon, label, value, unit, decimals = 1, suffix, color, delay = "" }: KpiCardProps) {
  const animated = useCountUp(value);
  const cfg = kpiColors[color];
  const displayValue = decimals === 0 ? Math.round(animated).toString() : animated.toFixed(decimals);

  return (
    <div className={`relative rounded-2xl p-5 border overflow-hidden
      transition-all duration-300 hover:-translate-y-1 hover:scale-[1.01] group cursor-default
      ${cfg.cardBg} ${cfg.border}
      shadow-sm dark:shadow-none ${cfg.glow}
      animate-fade-up ${delay}`}>
      {/* 상단 그라디언트 액센트 라인 */}
      <div className={`absolute top-0 left-0 right-0 h-[2px] ${cfg.topLine}`} />
      <div className="flex items-start justify-between mb-4">
        <div className={`p-2.5 rounded-xl ${cfg.iconBg}`}>
          {icon}
        </div>
        <TrendingUp className="w-3.5 h-3.5 text-slate-300 dark:text-slate-700 group-hover:text-slate-400 transition-colors" />
      </div>
      <p className="text-xs text-slate-500 font-medium mb-1.5">{label}</p>
      <div className="flex items-baseline gap-1.5">
        <span className="text-2xl font-bold text-slate-800 dark:text-white leading-none tabular-nums stat-value">
          {displayValue}
        </span>
        {unit && <span className="text-sm text-slate-400 dark:text-slate-500">{unit}</span>}
        {suffix && <span className="text-sm text-slate-500 dark:text-slate-600">{suffix}</span>}
      </div>
    </div>
  );
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-white/10 bg-[#0e1220]/95 backdrop-blur-xl px-4 py-3 shadow-2xl shadow-black/50">
      <p className="text-xs font-semibold text-slate-300 mb-2">{label}</p>
      {payload.map((p: any) => (
        <div key={p.name} className="flex items-center gap-2 text-xs">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
          <span className="text-slate-400">{p.name}</span>
          <span className="font-semibold text-white ml-auto pl-4">{p.value} kW</span>
        </div>
      ))}
    </div>
  );
};

export function Dashboard() {
  const [stations, setStations] = useState<ChargingStation[]>([]);
  const queryClient = useQueryClient();

  useEffect(() => {
    fetchLatestTelemetry().then(data => {
      if (data?.stations) setStations(data.stations.map(mqttToStation));
    }).catch(console.error);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToTelemetry(setStations, (ev) => {
      if (ev.schedule) {
        queryClient.setQueryData(["schedule-today"], ev.schedule);
        queryClient.setQueryData(["schedule-tomorrow"], ev.schedule);
      } else {
        queryClient.invalidateQueries({ queryKey: ["schedule-today"] });
        queryClient.invalidateQueries({ queryKey: ["schedule-tomorrow"] });
      }
    });
    return unsubscribe;
  }, [queryClient]);

  const { data: todaySchedule, isLoading: todayLoading } = useQuery({
    queryKey: ["schedule-today"], queryFn: fetchTodaySchedule,
    staleTime: Infinity, refetchInterval: false, refetchOnMount: false, refetchOnWindowFocus: false,
  });
  const { data: tomorrowSchedule, isLoading: tomorrowLoading } = useQuery({
    queryKey: ["schedule-tomorrow"], queryFn: fetchTomorrowSchedule,
    staleTime: Infinity, refetchInterval: false, refetchOnMount: false, refetchOnWindowFocus: false,
  });

  const { data: weather, isLoading: weatherLoading, isError: weatherError } = useQuery({
    queryKey: ["current-weather"], queryFn: fetchCurrentWeather,
    staleTime: 10 * 60 * 1000, retry: 1,
  });
  const { data: forecast = [] } = useQuery({
    queryKey: ["weather-forecast"], queryFn: fetchWeatherForecast,
    staleTime: 30 * 60 * 1000, retry: false,
  });

  const scheduleLoading = todayLoading || tomorrowLoading;
  const displaySchedule = todaySchedule ?? tomorrowSchedule ?? null;
  const scheduleLabel = "오늘";

  const totalSolar = stations.reduce((sum, s) => sum + s.solarGeneration, 0);
  const totalGrid = stations.reduce((sum, s) => sum + s.gridConsumption, 0);
  const avgBattery = stations.length > 0
    ? stations.reduce((sum, s) => sum + s.batteryLevel, 0) / stations.length : 0;
  const activeCount = stations.filter(s => s.status === "active").length;

  const hourlyData = displaySchedule ? scheduleToHourlyData(displaySchedule) : [];

  const currentHour = new Date().getHours();
  const currentForecastSky = forecast.find((f: ForecastHour) => parseInt(f.time) === currentHour)?.sky;
  const displayWeather = weather && currentForecastSky != null
    ? { ...weather, skyCondition: currentForecastSky } : weather;

  const cardBase = "rounded-2xl border card-bg-cyan border-slate-200/60 dark:border-cyan-500/[0.08] shadow-sm dark:shadow-none overflow-hidden";

  return (
    <div className="space-y-6">
      {/* 페이지 헤더 */}
      <div className="animate-fade-up">
        <div className="flex items-center gap-2.5 mb-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-60" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500" />
          </span>
          <span className="text-xs text-cyan-500 dark:text-cyan-400 font-semibold tracking-widest uppercase">Live Monitoring</span>
          <span className="h-3 w-px bg-slate-200 dark:bg-white/10" />
          <span className="text-xs text-slate-400">
            {new Date().toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" })}
          </span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">
          <span className="text-gradient-hero">통합 관제</span>
          <span className="text-slate-800 dark:text-white"> 대시보드</span>
        </h1>
        <p className="text-sm text-slate-500 mt-1">AI 예측 모델 기반 실시간 모니터링 · 강화학습 SAC 최적화</p>
      </div>

      {/* KPI 카드 4개 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          icon={<Sun className="w-4.5 h-4.5 text-amber-400" />}
          label="태양광 발전량"
          value={totalSolar}
          unit="kW"
          decimals={4}
          color="amber"
          delay="animate-fade-up-1"
        />
        <KpiCard
          icon={<Zap className="w-4.5 h-4.5 text-blue-400" />}
          label="계통 소비량"
          value={totalGrid}
          unit="kW"
          color="blue"
          delay="animate-fade-up-2"
        />
        <KpiCard
          icon={<BatteryCharging className="w-4.5 h-4.5 text-emerald-400" />}
          label="평균 ESS 충전율"
          value={avgBattery}
          unit="%"
          color="emerald"
          delay="animate-fade-up-2"
        />
        <KpiCard
          icon={<Activity className="w-4.5 h-4.5 text-cyan-400" />}
          label="활성 충전소"
          value={activeCount}
          unit=""
          decimals={0}
          suffix={`/ ${stations.length}`}
          color="cyan"
          delay="animate-fade-up-3"
        />
      </div>

      {/* 기상 + 스케줄 현황 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 기상 카드 */}
        <div className={`${cardBase} animate-fade-up-1`}>
          <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-cyan-500/[0.06]">
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">실시간 기상 현황</h2>
              <p className="text-xs text-slate-400 mt-0.5">기상청 초단기실황 · 단기예보</p>
            </div>
            <Cloud className="w-4 h-4 text-slate-300 dark:text-slate-600" />
          </div>
          <div className="p-5 space-y-4">
            {weatherError ? (
              <div className="rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-500/20 px-4 py-3 text-sm text-red-400">
                날씨 정보를 불러오지 못했습니다
              </div>
            ) : weatherLoading ? (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-slate-100 dark:border-white/[0.04] p-3">
                  <div className="flex items-center gap-3">
                    <div className="skeleton w-8 h-8 rounded-lg flex-shrink-0" />
                    <div className="space-y-2 flex-1">
                      <div className="skeleton h-6 w-20 rounded" />
                      <div className="skeleton h-3 w-16 rounded" />
                    </div>
                    <div className="space-y-2">
                      <div className="skeleton h-3 w-12 rounded" />
                      <div className="skeleton h-3 w-10 rounded" />
                    </div>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="skeleton h-[68px] flex-1 rounded-xl" />
                  ))}
                </div>
              </div>
            ) : displayWeather ? (
              <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/[0.04] px-4 py-3">
                <div className="flex items-center gap-3">
                  <SkyIcon sky={displayWeather.skyCondition} pty={displayWeather.precipType} />
                  <div>
                    <p className="text-3xl font-bold text-slate-800 dark:text-white leading-none">
                      {displayWeather.temperature.toFixed(1)}<span className="text-lg font-normal text-slate-400">°C</span>
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      {displayWeather.precipType > 0 ? precipToLabel(displayWeather.precipType) : skyToLabel(displayWeather.skyCondition)}
                    </p>
                  </div>
                </div>
                <div className="text-right space-y-1.5">
                  <p className="text-sm text-slate-500 flex items-center justify-end gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-blue-400" />
                    {displayWeather.humidity.toFixed(0)}%
                  </p>
                  <p className="text-sm text-slate-500 flex items-center justify-end gap-1.5">
                    <Wind className="w-3.5 h-3.5 text-slate-400" />
                    {displayWeather.windSpeed.toFixed(1)} m/s
                  </p>
                  <p className="text-[11px] text-slate-400">{displayWeather.observedAt}</p>
                </div>
              </div>
            ) : null}

            {/* 시간별 예보 */}
            {forecast.length > 0 && (
              <div className="overflow-x-auto">
                <div className="flex gap-1.5 pb-1" style={{ minWidth: "max-content" }}>
                  {forecast.slice(0, 10).map((f: ForecastHour, i: number) => (
                    <div key={i} className="flex flex-col items-center gap-1.5 rounded-xl border
                      border-slate-100 dark:border-white/[0.05] bg-slate-50 dark:bg-white/[0.02]
                      px-2.5 py-2 min-w-[50px] hover:border-cyan-200 dark:hover:border-cyan-500/20 transition-colors">
                      <p className="text-[10px] text-slate-400">{f.time}</p>
                      <SkyIcon sky={f.sky} pty={f.pty} />
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{f.tmp.toFixed(0)}°</p>
                      <p className="text-[10px] text-blue-400">{f.pop}%</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* AI 스케줄 상태 카드 */}
        <div className={`${cardBase} animate-fade-up-2`}>
          <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-slate-100 dark:border-cyan-500/[0.06]">
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {scheduleLabel}의 AI 스케줄 현황
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">강화학습(SAC) 기반 최적 스케줄</p>
            </div>
            <CalendarCheck className="w-4 h-4 text-violet-400" />
          </div>
          <div className="p-5">
            {scheduleLoading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="skeleton h-11 rounded-xl" />
                ))}
              </div>
            ) : displaySchedule ? (
              <div className="space-y-2.5">
                {[
                  { label: "스케줄 상태", value: displaySchedule.status, accent: "text-emerald-500 dark:text-emerald-400" },
                  { label: "대상 날짜", value: displaySchedule.targetDate, accent: "text-slate-700 dark:text-slate-200" },
                  { label: "스케줄 충전소 수", value: `${displaySchedule.stations.length}개소`, accent: "text-cyan-600 dark:text-cyan-400" },
                  { label: "생성 시각", value: displaySchedule.createdAt.replace("T", " ").slice(0, 16), accent: "text-slate-700 dark:text-slate-200" },
                ].map(({ label, value, accent }) => (
                  <div key={label} className="flex items-center justify-between rounded-xl px-3.5 py-2.5
                    bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/[0.04]">
                    <span className="text-sm text-slate-500 dark:text-slate-500">{label}</span>
                    <span className={`text-sm font-semibold ${accent}`}>{value}</span>
                  </div>
                ))}
                <div className="mt-2 flex items-center gap-1.5 px-1">
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-xs text-emerald-500 dark:text-emerald-400 font-medium">실시간 스케줄 수신 중</span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 text-slate-400 py-8">
                <CalendarCheck className="w-10 h-10 opacity-20" />
                <p className="text-sm text-slate-500">오늘 생성된 AI 스케줄이 없습니다</p>
                <p className="text-xs text-slate-400">매일 22:10에 AI 스케줄이 자동 생성됩니다</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 시간별 전력 계획 차트 */}
      <div className={`${cardBase} animate-fade-up-2`}>
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-cyan-500/[0.06]">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {scheduleLabel}의 AI 전력 운용 계획 (시간별)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            AI가 수립한 계통 구매량 및 ESS 운용 계획
            {!displaySchedule && !scheduleLoading && " · 스케줄 없음 — AI 분석 대기 중"}
          </p>
        </div>
        <div className="p-6">
          {scheduleLoading ? (
            <div className="skeleton rounded-xl h-[320px]" />
          ) : hourlyData.length > 0 ? (
            <ResponsiveContainer width="100%" height={320}>
              <AreaChart data={hourlyData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradGrid" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradEss" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="time" stroke="#64748b" fontSize={11} tickMargin={8} tick={{ fill: "#64748b" }} />
                <YAxis stroke="#64748b" fontSize={11} tickFormatter={(v) => `${v}kW`} tick={{ fill: "#64748b" }} />
                <Tooltip content={<CustomTooltip />} />
                <Legend
                  wrapperStyle={{ paddingTop: "16px", fontSize: "12px" }}
                  formatter={(value) => <span style={{ color: "#94a3b8" }}>{value}</span>}
                />
                <ReferenceLine
                  x={`${currentHour.toString().padStart(2, "0")}:00`}
                  stroke="#22d3ee" strokeDasharray="3 3" strokeOpacity={0.6}
                  label={{ value: "NOW", position: "insideTopRight", fontSize: 9, fill: "#22d3ee", fontWeight: 700 }}
                />
                <Area type="monotone" dataKey="gridUsage" stroke="#3b82f6" strokeWidth={2.5}
                  fillOpacity={1} fill="url(#gradGrid)" name="계통 구매 계획 (kW)" animationDuration={1200} />
                <Area type="monotone" dataKey="essPower" stroke="#10b981" strokeWidth={2.5}
                  fillOpacity={1} fill="url(#gradEss)" name="ESS 운용 계획 (kW)" animationDuration={1200} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-48 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-100 dark:border-white/[0.04]">
              <div className="text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center mx-auto mb-3">
                  <Zap className="w-5 h-5 text-slate-300 dark:text-slate-600" />
                </div>
                <p className="text-sm font-medium text-slate-500">스케줄 데이터 없음</p>
                <p className="text-xs text-slate-400 mt-0.5">AI 스케줄이 생성되면 차트가 표시됩니다</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 충전소별 실시간 상태 테이블 */}
      <div className={`${cardBase} animate-fade-up-3`}>
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-cyan-500/[0.06] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">충전소별 실시간 상태</h2>
            <p className="text-xs text-slate-400 mt-0.5">SSE 실시간 스트림 기반</p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-60" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-cyan-500" />
            </span>
            <span className="text-[11px] text-cyan-500 dark:text-cyan-400 font-medium">LIVE</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-cyan-500/[0.06]">
                {["충전소명", "상태", "충전 차량", "ESS 잔량", "현재 발전량"].map((h, i) => (
                  <th key={h} className={`py-3 px-4 text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider
                    ${i === 0 ? "text-left" : i >= 2 ? "text-right" : "text-left"}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-10 h-10 rounded-xl bg-cyan-500/10 flex items-center justify-center">
                        <Activity className="w-5 h-5 text-cyan-400 animate-pulse" />
                      </div>
                      <p className="text-sm font-medium text-slate-500">실시간 데이터 수신 대기 중...</p>
                      <p className="text-xs text-slate-400">SSE 스트림 연결 중</p>
                    </div>
                  </td>
                </tr>
              ) : stations.map((station) => (
                <tr key={station.id}
                  className="border-b border-slate-50 dark:border-white/[0.03] hover:bg-slate-50/50 dark:hover:bg-white/[0.02] transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-200">{station.name}</td>
                  <td className="py-3.5 px-4">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                      station.status === "active"
                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-500/20"
                        : station.status === "warning"
                        ? "bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-500/20"
                        : station.status === "error"
                        ? "bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-500/20"
                        : "bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-white/10"
                    }`}>
                      <span className="relative flex h-3 w-3 flex-shrink-0 items-center justify-center">
                      {(station.status === "active" || station.status === "warning") && (
                        <span className={`animate-ping absolute inline-flex h-2.5 w-2.5 rounded-full opacity-40 ${
                          station.status === "active" ? "bg-emerald-400" : "bg-amber-400"
                        }`} />
                      )}
                      <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${
                        station.status === "active" ? "bg-emerald-500"
                        : station.status === "warning" ? "bg-amber-500"
                        : station.status === "error" ? "bg-red-500"
                        : "bg-slate-400"
                      }`} />
                    </span>
                      {station.status === "active" ? "정상"
                        : station.status === "warning" ? "경고"
                        : station.status === "error" ? "오류"
                        : "오프라인"}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{station.currentVehicles}</span>
                    <span className="text-slate-400"> / {station.maxCapacity}</span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-2.5">
                      <div className="w-16 bg-slate-100 dark:bg-white/[0.06] rounded-full h-1.5 hidden sm:block">
                        <div
                          className={`h-1.5 rounded-full transition-all ${station.batteryLevel > 30 ? "bg-emerald-400" : "bg-red-400"}`}
                          style={{ width: `${station.batteryLevel}%` }}
                        />
                      </div>
                      <span className="tabular-nums text-slate-600 dark:text-slate-300 font-medium">
                        {station.batteryLevel.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-amber-500 dark:text-amber-400">
                    {station.solarGeneration.toFixed(4)} kW
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
