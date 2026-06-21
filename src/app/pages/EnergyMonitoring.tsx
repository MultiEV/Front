import { useEffect, useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LineChart, Line, BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, Cell, ReferenceLine,
} from "recharts";
import { fetchLatestTelemetry, mqttToStation, subscribeToTelemetry, fetchTodaySchedule, fetchTodaySolarActual, ChargingStation, ScheduleResponse } from "../services/api";
import { fetchWeatherForecast, estimateSolar, ForecastHour } from "../services/weatherApi";
import { Sun, Zap, BatteryCharging, Activity } from "lucide-react";

const SOLAR_MAX_KW = 200;

function scheduleToEnergyHourly(schedule: ScheduleResponse, forecast: ForecastHour[]) {
  return Array.from({ length: 24 }, (_, h) => {
    let consumption = 0;
    for (const station of schedule.stations) {
      const plan = station.hourlyPlan.find((p) => p.hour === h);
      if (plan) consumption += Math.max(0, plan.gridUsage);
    }
    const match = forecast.find((f) => parseInt(f.time) === h);
    return {
      hour: `${String(h).padStart(2, "0")}:00`,
      consumption: +consumption.toFixed(1),
      generation: estimateSolar(match?.sky ?? 1, h, SOLAR_MAX_KW),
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
          <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
          <span className="text-slate-400">{p.name}</span>
          <span className="font-semibold text-white ml-auto pl-4">{p.value} kW</span>
        </div>
      ))}
    </div>
  );
};

export function EnergyMonitoring() {
  const [stations, setStations] = useState<ChargingStation[]>([]);

  useEffect(() => {
    fetchLatestTelemetry().then(data => {
      if (data?.stations) setStations(data.stations.map(mqttToStation));
    }).catch(console.error);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToTelemetry(setStations);
    return unsubscribe;
  }, []);

  const { data: todaySchedule } = useQuery({
    queryKey: ["schedule-today"], queryFn: fetchTodaySchedule,
    staleTime: Infinity, refetchInterval: false, refetchOnMount: false, refetchOnWindowFocus: false,
  });
  const { data: weatherForecast = [] } = useQuery({
    queryKey: ["weather-forecast"], queryFn: fetchWeatherForecast,
    staleTime: 30 * 60 * 1000, retry: false,
  });

  const { data: solarActualData = [] } = useQuery({
    queryKey: ["solar-actual-today"],
    queryFn: fetchTodaySolarActual,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const totalSolarGen = stations.reduce((sum, s) => sum + s.solarGeneration, 0);
  const totalGridConsumption = stations.reduce((sum, s) => sum + s.gridConsumption, 0);

  const hourlyData = useMemo(() => {
    if (!todaySchedule) return [];
    return scheduleToEnergyHourly(todaySchedule, weatherForecast);
  }, [todaySchedule, weatherForecast]);

  const solarForecast = useMemo(() => {
    const currentHour = new Date().getHours();
    const hasDbData = solarActualData.length > 0;

    return Array.from({ length: 24 }, (_, h) => {
      const match = weatherForecast.find((f: ForecastHour) => parseInt(f.time) === h);
      let actual: number | undefined;

      if (hasDbData) {
        const dbPoint = solarActualData.find(d => d.hour === h);
        if (dbPoint) {
          actual = +dbPoint.actualKw.toFixed(4);
        } else if (h <= currentHour) {
          // 이미 지난 시간인데 DB에 없으면 0 (야간 등 발전량 없는 시간대)
          actual = 0;
        }
        // 미래 시간은 undefined 유지 → 차트에 미표시
      } else {
        actual = h === currentHour ? +totalSolarGen.toFixed(4) : undefined;
      }

      return {
        hour: `${String(h).padStart(2, "0")}:00`,
        predicted: estimateSolar(match?.sky ?? 1, h, SOLAR_MAX_KW),
        actual,
      };
    });
  }, [weatherForecast, totalSolarGen, solarActualData]);

  const energyMix = useMemo(() => {
    const essDischarge = stations.reduce((s, st) => s + Math.max(0, -(st.pEss ?? 0)), 0);
    return [
      { name: "태양광", value: +totalSolarGen.toFixed(4), fill: "#fbbf24" },
      { name: "계통전력", value: +totalGridConsumption.toFixed(1), fill: "#3b82f6" },
      { name: "ESS 방전", value: +essDischarge.toFixed(1), fill: "#10b981" },
    ];
  }, [stations, totalSolarGen, totalGridConsumption]);

  const avgBattery = stations.length > 0
    ? stations.reduce((s, st) => s + st.batteryLevel, 0) / stations.length : 0;
  const activeCount = stations.filter(s => s.status === "active").length;
  const renewableRatio = totalSolarGen + totalGridConsumption > 0
    ? (totalSolarGen / (totalSolarGen + totalGridConsumption)) * 100 : 0;

  const cardBase = "rounded-2xl border card-bg-amber border-slate-200/60 dark:border-amber-500/[0.08] shadow-sm dark:shadow-none overflow-hidden";

  const kpis = [
    { label: "태양광 발전량", value: totalSolarGen.toFixed(4), unit: "kW", icon: <Sun className="w-5 h-5 text-amber-400" />, bar: (totalSolarGen / SOLAR_MAX_KW) * 100, barColor: "bg-amber-400", accent: "from-amber-400/20 to-amber-400/5", topLine: "top-line-amber", glow: "card-glow-amber",   cardBg: "card-bg-amber",   border: "border-amber-200/80 dark:border-amber-500/[0.14]" },
    { label: "계통 소비량", value: totalGridConsumption.toFixed(1), unit: "kW", icon: <Zap className="w-5 h-5 text-blue-400" />, bar: (totalGridConsumption / (SOLAR_MAX_KW * 3)) * 100, barColor: "bg-blue-400", accent: "from-blue-400/20 to-blue-400/5", topLine: "top-line-blue", glow: "card-glow-blue",     cardBg: "card-bg-blue",    border: "border-blue-200/80 dark:border-blue-500/[0.14]" },
    { label: "재생에너지 비율", value: renewableRatio.toFixed(1), unit: "%", icon: <Activity className="w-5 h-5 text-emerald-400" />, bar: renewableRatio, barColor: "bg-emerald-400", accent: "from-emerald-400/20 to-emerald-400/5", topLine: "top-line-emerald", glow: "card-glow-emerald", cardBg: "card-bg-emerald", border: "border-emerald-200/80 dark:border-emerald-500/[0.14]" },
    { label: "평균 ESS 충전율", value: stations.length > 0 ? avgBattery.toFixed(1) : "—", unit: "%", icon: <BatteryCharging className="w-5 h-5 text-cyan-400" />, bar: avgBattery, barColor: "bg-cyan-400", accent: "from-cyan-400/20 to-cyan-400/5", topLine: "top-line-cyan", glow: "card-glow-cyan",   cardBg: "card-bg-cyan",    border: "border-cyan-200/80 dark:border-cyan-500/[0.14]" },
  ];

  return (
    <div className="space-y-6">
      {/* 헤더 */}
      <div className="animate-fade-up">
        <div className="flex items-center gap-2.5 mb-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-60" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
          </span>
          <span className="text-xs text-amber-500 dark:text-amber-400 font-semibold tracking-widest uppercase">Energy Analytics</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">
          <span className="text-gradient-amber">신재생 에너지</span>
          <span className="text-slate-800 dark:text-white"> 모니터링</span>
        </h1>
        <p className="text-sm text-slate-500 mt-1">태양광 발전 현황 및 기상 데이터 실시간 분석</p>
      </div>

      {/* KPI 카드 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 animate-fade-up-1">
        {kpis.map(({ label, value, unit, icon, bar, barColor, accent, topLine, glow, cardBg, border }, i) => (
          <div key={label} className={`relative rounded-2xl p-5 border overflow-hidden
            ${cardBg} ${border} shadow-sm dark:shadow-none
            transition-all duration-300 hover:-translate-y-1 hover:scale-[1.01] ${glow}
            animate-fade-up`} style={{ animationDelay: `${i * 0.08}s` }}>
            {/* 상단 컬러 라인 */}
            <div className={`absolute top-0 left-0 right-0 h-[2px] ${topLine}`} />
            <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${accent} flex items-center justify-center mb-3`}>
              {icon}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-500 mb-1">{label}</p>
            <div className="flex items-baseline gap-1 mb-3">
              <span className="text-2xl font-bold text-slate-800 dark:text-white tabular-nums">{value}</span>
              <span className="text-sm text-slate-400">{unit}</span>
            </div>
            <div className="w-full bg-slate-100 dark:bg-white/[0.06] rounded-full h-1.5 overflow-hidden">
              <div
                className={`h-1.5 rounded-full transition-all duration-700 ${barColor}`}
                style={{ width: `${Math.min(100, bar || 0)}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* 종합 모니터링 */}
      <div className="space-y-4 animate-fade-up-2">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 태양광 예측 vs 실제 */}
            <div className={`${cardBase}`}>
              <div className="px-5 pt-5 pb-3 border-b border-slate-100 dark:border-amber-500/[0.08]">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">태양광 발전량 예측 vs 실제</h3>
              </div>
              <div className="p-5">
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={solarForecast}>
                    <defs>
                      <linearGradient id="gradPredicted" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#fbbf24" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#fbbf24" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="gradActual" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f97316" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.1)" />
                    <XAxis dataKey="hour" stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                    <YAxis stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend formatter={(v) => <span style={{ color: "#94a3b8", fontSize: "11px" }}>{v}</span>} />
                    <ReferenceLine
                      x={`${new Date().getHours().toString().padStart(2, "0")}:00`}
                      stroke="#fbbf24" strokeDasharray="3 3" strokeOpacity={0.6}
                      label={{ value: "NOW", position: "insideTopRight", fontSize: 9, fill: "#fbbf24", fontWeight: 700 }}
                    />
                    <Area type="monotone" dataKey="predicted" stroke="#fbbf24" strokeWidth={2}
                      fill="url(#gradPredicted)" name="예측 발전량 (kW)" />
                    <Area type="monotone" dataKey="actual" stroke="#f97316" strokeWidth={2.5}
                      fill="url(#gradActual)" name="실제 발전량 (kW)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 에너지원별 구성 */}
            <div className={`${cardBase}`}>
              <div className="px-5 pt-5 pb-3 border-b border-slate-100 dark:border-amber-500/[0.08]">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">에너지원별 구성</h3>
              </div>
              <div className="p-5">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={energyMix} layout="vertical" margin={{ left: 0, right: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.1)" />
                    <XAxis type="number" stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                    <YAxis dataKey="name" type="category" width={60} stroke="#64748b" fontSize={11} tick={{ fill: "#94a3b8" }} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="value" radius={[0, 8, 8, 0]}>
                      {energyMix.map((entry, i) => (
                        <Cell key={`cell-${i}`} fill={entry.fill} fillOpacity={0.85} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                <div className="mt-4 space-y-2 border-t border-slate-100 dark:border-white/[0.04] pt-4">
                  {energyMix.map((item) => (
                    <div key={item.name} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full" style={{ background: item.fill }} />
                        <span className="text-slate-500 dark:text-slate-400">{item.name}</span>
                      </div>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{item.value} kW</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 24시간 에너지 생산·소비 */}
          <div className="rounded-2xl border bg-white dark:bg-[#0e1220] border-slate-200/60 dark:border-white/[0.06] overflow-hidden">
            <div className="px-5 pt-5 pb-3 border-b border-slate-100 dark:border-amber-500/[0.08]">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">24시간 에너지 생산·소비</h3>
            </div>
            <div className="p-5">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={hourlyData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="hour" stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                  <YAxis stroke="#64748b" fontSize={10} tick={{ fill: "#64748b" }} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend formatter={(v) => <span style={{ color: "#94a3b8", fontSize: "11px" }}>{v}</span>} />
                  <ReferenceLine
                    x={`${new Date().getHours().toString().padStart(2, "0")}:00`}
                    stroke="#22d3ee" strokeDasharray="3 3" strokeOpacity={0.6}
                    label={{ value: "NOW", position: "insideTopRight", fontSize: 9, fill: "#22d3ee", fontWeight: 700 }}
                  />
                  <Line type="monotone" dataKey="consumption" stroke="#3b82f6" strokeWidth={2.5}
                    dot={false} name="소비 (kW)" />
                  <Line type="monotone" dataKey="generation" stroke="#10b981" strokeWidth={2.5}
                    dot={false} name="태양광 생산 (kW)" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
      </div>
    </div>
  );
}
