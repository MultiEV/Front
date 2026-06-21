import { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Switch } from "../components/ui/switch";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "../components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog";
import {
  fetchLatestTelemetry, mqttToStation, subscribeToTelemetry, fetchScheduleHistory,
  triggerScheduleRunNow, triggerDemoRun, fetchAiRequestPreview, sendRawAiRequest,
  sendControlCommand, ControlCommandResult,
  ChargingStation, ScheduleHistoryItem,
} from "../services/api";
import {
  Power, RefreshCw, AlertTriangle, CheckCircle, Activity,
  PlayCircle, Loader2, CalendarDays, History, Zap, Eye, Send, Brain,
  Terminal, Radio,
} from "lucide-react";
import { toast } from "sonner";

export function AdminConsole() {
  const [aiEnabled, setAIEnabled] = useState(true);
  const [selectedStation, setSelectedStation] = useState<string | null>(null);
  const [stations, setStations] = useState<ChargingStation[]>([]);
  const [isRunningSchedule, setIsRunningSchedule] = useState(false);
  const [isDemoRunning, setIsDemoRunning] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewJson, setPreviewJson] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isSendingAi, setIsSendingAi] = useState(false);

  // MQTT 메시지 뷰어 상태
  const [mqttLogOpen, setMqttLogOpen] = useState(false);
  const [mqttLog, setMqttLog] = useState<Array<{ ts: string; result: ControlCommandResult }>>([]);
  const [controlLoading, setControlLoading] = useState<string | null>(null); // "stationId-type"

  const queryClient = useQueryClient();
  const prevRequestIdRef = useRef<string | null>(null);

  useEffect(() => {
    fetchLatestTelemetry().then(data => {
      if (data?.stations) setStations(data.stations.map(mqttToStation));
    }).catch(console.error);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToTelemetry(setStations, (ev) => {
      toast.success(`AI 스케줄 도착! 대상일: ${ev.targetDate}`, { duration: 8000 });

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
          }, ...prev]);
        }
      }

      queryClient.invalidateQueries({ queryKey: ["schedule-history"] });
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

  const { data: scheduleHistory, isLoading: historyLoading } = useQuery<ScheduleHistoryItem[]>({
    queryKey: ["schedule-history"], queryFn: fetchScheduleHistory,
    staleTime: 30 * 1000, refetchInterval: 30 * 1000, retry: false,
  });

  useEffect(() => {
    if (!scheduleHistory || scheduleHistory.length === 0) return;
    const latestId = scheduleHistory[0].requestId;
    if (prevRequestIdRef.current !== null && prevRequestIdRef.current !== latestId) {
      toast.success("AI 스케줄이 업데이트되었습니다. 최적화 페이지에서 확인하세요.", { duration: 6000 });
      queryClient.invalidateQueries({ queryKey: ["schedule-today"] });
      queryClient.invalidateQueries({ queryKey: ["schedule-tomorrow"] });
    }
    prevRequestIdRef.current = latestId;
  }, [scheduleHistory, queryClient]);

  const warningStations = stations.filter(s => s.status !== "active");
  const warningText = warningStations.length === 0
    ? "모든 충전소 정상"
    : warningStations.slice(0, 2).map(s => `${s.name}: ${s.status === "offline" ? "오프라인" : "점검 필요"}`).join(", ");

  const handleToggleAI = (enabled: boolean) => {
    setAIEnabled(enabled);
    if (enabled) toast.success("AI 자동 제어가 활성화되었습니다");
    else toast.warning("AI 자동 제어가 비활성화되었습니다");
  };

  const handlePreviewAiRequest = async () => {
    setIsPreviewLoading(true);
    setPreviewJson(null);
    setPreviewOpen(true);
    try {
      const data = await fetchAiRequestPreview();
      setPreviewJson(JSON.stringify(data, null, 2));
    } catch {
      toast.error("AI 요청 미리보기 실패. 백엔드 연결을 확인해주세요.");
      setPreviewOpen(false);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleSendAiRequest = async () => {
    setIsSendingAi(true);
    try {
      const msg = await sendRawAiRequest();
      toast.success(`AI 서버 전송 완료: ${msg}`);
      queryClient.invalidateQueries({ queryKey: ["schedule-history"] });
    } catch (e: any) {
      const msg: string = e?.message ?? "";
      if (msg.includes("502")) toast.error("AI 서버 연결 실패. AI 서버가 실행 중인지 확인해주세요.");
      else if (msg.includes("500")) toast.error("AI 요청 빌드 실패. 기상청 API 또는 DB 상태를 확인해주세요.");
      else toast.error(`전송 실패: ${msg || "백엔드 연결을 확인해주세요."}`);
    } finally {
      setIsSendingAi(false);
    }
  };

  const handleDemoRun = async () => {
    setIsDemoRunning(true);
    try {
      await triggerDemoRun();
      toast.success("데모 데이터 생성 완료! AI 결과를 기다리세요.");
      queryClient.invalidateQueries({ queryKey: ["schedule-history"] });
      queryClient.invalidateQueries({ queryKey: ["schedule-today"] });
      queryClient.invalidateQueries({ queryKey: ["schedule-tomorrow"] });
    } catch {
      toast.error("데모 실행 실패");
    } finally {
      setIsDemoRunning(false);
    }
  };

  const handleRunScheduleNow = async () => {
    setIsRunningSchedule(true);
    try {
      await triggerScheduleRunNow();
      toast.success("AI 스케줄 요청이 전송되었습니다. AI 서버 응답 후 이력에 표시됩니다.");
      queryClient.invalidateQueries({ queryKey: ["schedule-history"] });
      queryClient.invalidateQueries({ queryKey: ["schedule-today"] });
      queryClient.invalidateQueries({ queryKey: ["schedule-tomorrow"] });
    } catch {
      toast.error("스케줄 실행에 실패했습니다. 백엔드 연결을 확인해주세요.");
    } finally {
      setIsRunningSchedule(false);
    }
  };

  // 실 MQTT 제어 명령 전송 - 백엔드 /api/control/command → MQTT /control/station
  const handleControlCommand = async (
    stationId: string,
    stationName: string,
    type: "emergency_stop" | "restart"
  ) => {
    const key = `${stationId}-${type}`;
    setControlLoading(key);
    try {
      const result = await sendControlCommand(Number(stationId), type);
      const ts = new Date().toLocaleTimeString("ko-KR");
      setMqttLog(prev => [{ ts, result }, ...prev.slice(0, 19)]);

      if (type === "emergency_stop") {
        toast.error(`${stationName} 긴급 정지 명령 전송 완료`, { duration: 5000 });
      } else {
        toast.success(`${stationName} 재시작 명령 전송 완료`, { duration: 5000 });
      }
    } catch (e: any) {
      toast.error(`제어 명령 전송 실패: ${e?.message ?? "백엔드 연결 오류"}`);
    } finally {
      setControlLoading(null);
    }
  };

  function formatDateTime(raw: string) { return String(raw).replace("T", " ").slice(0, 16); }
  function shortenRequestId(id: string) { return id.length > 20 ? `${id.slice(0, 20)}…` : id; }

  const cardBase = "rounded-2xl border card-bg-slate border-slate-200/60 dark:border-slate-500/[0.14] shadow-sm dark:shadow-none";

  return (
    <div className="space-y-6">
      {/* 헤더 */}
      <div className="animate-fade-up">
        <div className="flex items-center gap-2.5 mb-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-slate-400 opacity-60" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-slate-400" />
          </span>
          <span className="text-xs text-slate-500 font-semibold tracking-widest uppercase">System Admin</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">
          <span className="text-gradient-hero">관리자</span>
          <span className="text-slate-800 dark:text-white"> 콘솔</span>
        </h1>
        <p className="text-sm text-slate-500 mt-1">시스템 제어 및 수동 조작 패널</p>
      </div>

      {/* 상태 카드 4개 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 animate-fade-up-1">
        {/* 시스템 상태 */}
        <div className={`${cardBase} p-5`}>
          <div className="flex items-center gap-2 mb-3">
            <Activity className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-500 uppercase tracking-wider">시스템 상태</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xl font-bold text-slate-800 dark:text-white">
              {stations.length > 0 ? "연결됨" : "대기 중"}
            </span>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
              stations.length > 0
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                : "bg-slate-500/10 text-slate-400 border-slate-500/20"
            }`}>
              <CheckCircle className="w-3 h-3" />
              {stations.length > 0 ? "ONLINE" : "WAITING"}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-2">충전소 {stations.length}개 연결됨</p>
        </div>

        {/* AI 자동 제어 */}
        <div className={`${cardBase} p-5`}>
          <div className="flex items-center gap-2 mb-3">
            <Brain className="w-4 h-4 text-violet-400" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-500 uppercase tracking-wider">AI 자동 제어</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xl font-bold text-slate-800 dark:text-white">
              {aiEnabled ? "활성화" : "비활성화"}
            </span>
            <Switch checked={aiEnabled} onCheckedChange={handleToggleAI} />
          </div>
          <p className="text-xs text-slate-400 mt-2">{aiEnabled ? "AI가 자동으로 최적화 중" : "수동 제어 모드"}</p>
        </div>

        {/* 알림 및 경고 */}
        <div className={`${cardBase} p-5`}>
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-500 uppercase tracking-wider">알림 및 경고</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xl font-bold text-slate-800 dark:text-white">{warningStations.length}건</span>
            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${
              warningStations.length > 0
                ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
            }`}>
              {warningStations.length > 0 ? "경고" : "정상"}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-2 truncate" title={warningText}>{warningText}</p>
        </div>

        {/* AI 스케줄 실행 */}
        <div className={`${cardBase} p-5`}>
          <div className="flex items-center gap-2 mb-3">
            <PlayCircle className="w-4 h-4 text-cyan-400" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-500 uppercase tracking-wider">AI 스케줄 실행</span>
          </div>
          <div className="space-y-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button disabled={isRunningSchedule || stations.length === 0}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold
                    bg-cyan-500 hover:bg-cyan-400 text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed">
                  {isRunningSchedule ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />실행 중...</> : <><PlayCircle className="w-3.5 h-3.5" />지금 실행</>}
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="bg-[#0e1220] border border-white/[0.08] text-white">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-white">AI 스케줄 즉시 실행</AlertDialogTitle>
                  <AlertDialogDescription className="text-slate-400">
                    DB에 저장된 최근 7일치 텔레메트리 이력과 기상청 데이터를 기반으로 내일({new Date(Date.now() + 86400000).toLocaleDateString("ko-KR")})의 AI 최적 스케줄을 즉시 요청합니다. 매일 22:10 자동 실행과 동일한 요청입니다.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="border-white/10 text-slate-300 hover:bg-white/5">취소</AlertDialogCancel>
                  <AlertDialogAction onClick={handleRunScheduleNow} className="bg-cyan-500 hover:bg-cyan-400 text-white">실행</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <p className="text-[11px] text-slate-500 text-center">DB 이력 기반 · 매일 22:10 자동 실행과 동일</p>
            <button disabled={isDemoRunning} onClick={handleDemoRun}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold
                bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 transition-all disabled:opacity-50">
              {isDemoRunning ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />시드 중...</> : <><Zap className="w-3.5 h-3.5" />Demo Run</>}
            </button>
            <p className="text-[11px] text-amber-500/50 text-center">DB 비어있을 때 시뮬레이션 시드 포함</p>
          </div>
        </div>
      </div>

      {/* AI 서버 직접 제어 */}
      <div className={`${cardBase} p-6 animate-fade-up-2`}>
        <div className="flex items-center gap-2 mb-1">
          <Send className="w-4 h-4 text-violet-400" />
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">AI 서버 직접 제어</h2>
        </div>
        <p className="text-xs text-slate-400 mb-4">현재 텔레메트리 기반의 AI 요청 페이로드를 미리 확인하거나, AI 서버에 직접 전송합니다.</p>
        <div className="flex flex-wrap gap-3">
          <button onClick={handlePreviewAiRequest} disabled={isPreviewLoading}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold
              border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300
              hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-all disabled:opacity-50">
            {isPreviewLoading ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />불러오는 중...</> : <><Eye className="w-3.5 h-3.5" />AI 요청 미리보기</>}
          </button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button disabled={isSendingAi}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold
                  bg-violet-500/10 hover:bg-violet-500/20 text-violet-400 border border-violet-500/20 transition-all disabled:opacity-50">
                {isSendingAi ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />전송 중...</> : <><Send className="w-3.5 h-3.5" />AI 서버 직접 전송</>}
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent className="bg-[#0e1220] border border-white/[0.08] text-white">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-white">AI 서버 직접 전송</AlertDialogTitle>
                <AlertDialogDescription className="text-slate-400">
                  현재 텔레메트리 데이터를 AI 서버에 직접 전송합니다. AI 서버가 스케줄을 계산하여 /ai/result로 콜백을 보내면 스케줄이 저장됩니다.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="border-white/10 text-slate-300 hover:bg-white/5">취소</AlertDialogCancel>
                <AlertDialogAction onClick={handleSendAiRequest} className="bg-violet-500 hover:bg-violet-400 text-white">전송</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {/* AI 요청 미리보기 다이얼로그 */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col bg-[#0c0e1a] border border-white/[0.08]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-white">
              <Eye className="w-4 h-4 text-violet-400" />AI 요청 페이로드 미리보기
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-auto mt-2">
            {isPreviewLoading ? (
              <div className="flex items-center justify-center h-48 gap-2 text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
                <span className="text-sm">불러오는 중...</span>
              </div>
            ) : previewJson ? (
              <pre className="text-xs bg-black/40 text-green-300 p-4 rounded-xl overflow-x-auto leading-relaxed border border-white/[0.05]">
                {previewJson}
              </pre>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {/* AI 스케줄 실행 이력 */}
      <div className={`${cardBase} overflow-hidden animate-fade-up-2`}>
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-500/[0.10] flex items-center gap-2">
          <History className="w-4 h-4 text-slate-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">AI 스케줄 실행 이력</h2>
            <p className="text-xs text-slate-400 mt-0.5">최근 AI가 생성한 스케줄 이력 (최대 10건)</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          {historyLoading ? (
            <div className="flex items-center justify-center h-24 gap-2 text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              <span className="text-sm">이력 불러오는 중...</span>
            </div>
          ) : !scheduleHistory || scheduleHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-24 text-slate-400">
              <CalendarDays className="w-6 h-6 mb-2 opacity-30" />
              <p className="text-sm text-slate-400">아직 실행된 스케줄이 없습니다.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-500/[0.10]">
                  {["생성 시각", "대상 날짜", "요청 ID", "상태"].map((h, i) => (
                    <th key={h} className={`py-3 px-4 text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider ${i === 3 ? "text-center" : "text-left"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {scheduleHistory.map((item, i) => (
                  <tr key={i} className="border-b border-slate-50 dark:border-white/[0.03] hover:bg-slate-50/50 dark:hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">{formatDateTime(item.createdAt)}</td>
                    <td className="py-3 px-4 text-sm font-medium text-slate-700 dark:text-slate-200">{String(item.targetDate)}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-400">{shortenRequestId(item.requestId)}</td>
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* 수동 제어 패널 */}
      <div className={`${cardBase} p-6 animate-fade-up-3 ${!aiEnabled ? "ring-2 ring-cyan-500/30" : ""}`}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">수동 제어 패널</h2>
            <p className="text-xs text-slate-400 mt-0.5">비상 시 직접 제어 기능</p>
          </div>
          {!aiEnabled && (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">수동 모드 활성</span>
          )}
        </div>
        <div className="mb-4">
          <p className="text-xs text-slate-400 mb-2 font-medium">제어 대상 충전소 선택</p>
          <div className="flex flex-wrap gap-2">
            {stations.map((station) => (
              <button key={station.id} onClick={() => setSelectedStation(station.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                  selectedStation === station.id
                    ? "bg-cyan-500 text-white border-cyan-500"
                    : "border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-slate-400 hover:border-cyan-500/40 hover:text-cyan-400"
                }`}>
                {station.name}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button disabled={!selectedStation}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold
                  bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                <AlertTriangle className="w-3.5 h-3.5" />선택 충전소 긴급 정지
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent className="bg-[#0e1220] border border-white/[0.08]">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-white">긴급 정지</AlertDialogTitle>
                <AlertDialogDescription className="text-slate-400">
                  선택한 충전소에 긴급 정지 명령을 MQTT로 전송합니다. 실제 IoT 보드는 연결하지 않으므로 메시지 발행까지만 실행됩니다.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="border-white/10 text-slate-300">취소</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    const s = stations.find(st => st.id === selectedStation);
                    if (s) handleControlCommand(s.id, s.name, "emergency_stop");
                  }}
                  className="bg-red-600 hover:bg-red-700">
                  긴급 정지 전송
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
        {aiEnabled && (
          <div className="mt-4 p-3 rounded-xl bg-cyan-500/5 border border-cyan-500/15">
            <p className="text-xs text-cyan-300/70">
              <strong className="text-cyan-300">안내:</strong> AI 자동 제어가 활성화되어 있습니다. 수동 제어를 사용하려면 AI 자동 제어를 비활성화해주세요.
            </p>
          </div>
        )}
      </div>

      {/* 충전소별 제어 테이블 */}
      <div className={`${cardBase} overflow-hidden animate-fade-up-3`}>
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-500/[0.10] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">충전소별 제어 패널</h2>
            <p className="text-xs text-slate-400 mt-0.5">제어 버튼 클릭 시 MQTT /control/stop 토픽으로 명령이 발행됩니다</p>
          </div>
          {mqttLog.length > 0 && (
            <button
              onClick={() => setMqttLogOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold
                bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-all">
              <Terminal className="w-3.5 h-3.5" />
              MQTT 로그 ({mqttLog.length})
            </button>
          )}
        </div>
        {stations.length === 0 ? (
          <div className="flex items-center justify-center h-24 text-slate-400 text-sm">
            <Loader2 className="w-4 h-4 animate-spin mr-2 text-cyan-400" />실시간 데이터 대기 중...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-500/[0.10]">
                  {["충전소", "상태", "ESS 잔량", "계통 전력", "제어"].map((h, i) => (
                    <th key={h} className={`py-3 px-4 text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider ${i === 4 ? "text-right" : "text-left"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stations.map((station) => (
                  <tr key={station.id} className="border-b border-slate-50 dark:border-white/[0.03] hover:bg-slate-50/50 dark:hover:bg-white/[0.02] transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-200">{station.name}</td>
                    <td className="py-3.5 px-4">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                        station.status === "active" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                        : station.status === "warning" ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                        : station.status === "offline" ? "bg-slate-500/10 text-slate-400 border-slate-500/20"
                        : "bg-red-500/10 text-red-400 border-red-500/20"
                      }`}>
                        {station.status === "active" ? "정상" : station.status === "warning" ? "경고" : station.status === "offline" ? "오프라인" : "오류"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-20 bg-slate-100 dark:bg-white/[0.06] rounded-full h-1.5">
                          <div className={`h-1.5 rounded-full ${station.batteryLevel > 30 ? "bg-emerald-400" : "bg-red-400"}`}
                            style={{ width: `${Math.min(station.batteryLevel, 100)}%` }} />
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400">{station.batteryLevel.toFixed(0)}%</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-sm text-slate-600 dark:text-slate-300 font-mono">{station.gridConsumption.toFixed(1)} kW</td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      {/* 재시작 버튼 - 확인 없이 바로 전송 */}
                      <button
                        disabled={controlLoading === `${station.id}-restart`}
                        onClick={() => handleControlCommand(station.id, station.name, "restart")}
                        title="재시작 명령 MQTT 전송"
                        className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 dark:border-white/[0.08]
                          text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-white/20 transition-all
                          disabled:opacity-40 disabled:cursor-not-allowed">
                        {controlLoading === `${station.id}-restart`
                          ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          : <RefreshCw className="w-3.5 h-3.5" />}
                      </button>
                      {/* 긴급 정지 버튼 - 확인 다이얼로그 */}
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <button
                            disabled={!!controlLoading}
                            title="긴급 정지 명령 MQTT 전송"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 transition-all
                              disabled:opacity-40 disabled:cursor-not-allowed">
                            {controlLoading === `${station.id}-emergency_stop`
                              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              : <Power className="w-3.5 h-3.5" />}
                          </button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="bg-[#0e1220] border border-white/[0.08]">
                          <AlertDialogHeader>
                            <AlertDialogTitle className="text-white">{station.name} 긴급 정지</AlertDialogTitle>
                            <AlertDialogDescription className="text-slate-400">
                              긴급 정지 명령을 MQTT <code className="text-cyan-300">/control/stop</code> 토픽으로 발행합니다.<br />
                              실제 IoT 보드는 연결하지 않으므로 메시지 발행까지만 실행됩니다.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel className="border-white/10 text-slate-300">취소</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleControlCommand(station.id, station.name, "emergency_stop")}
                              className="bg-red-600 hover:bg-red-700">
                              명령 전송
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MQTT 발행 로그 다이얼로그 */}
      <Dialog open={mqttLogOpen} onOpenChange={setMqttLogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col bg-[#0c0e1a] border border-white/[0.08]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-white">
              <Radio className="w-4 h-4 text-emerald-400" />
              MQTT 제어 명령 로그
              <span className="ml-auto text-xs font-normal text-slate-500">토픽: /control/stop</span>
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-auto mt-2 space-y-3">
            {mqttLog.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">아직 전송된 명령이 없습니다.</p>
            ) : mqttLog.map((entry, i) => (
              <div key={i} className="rounded-xl border border-white/[0.06] overflow-hidden">
                <div className="flex items-center gap-2 px-3 py-2 bg-white/[0.03] border-b border-white/[0.04]">
                  <span className={`w-2 h-2 rounded-full ${entry.result.payload.type === "emergency_stop" ? "bg-red-400" : "bg-emerald-400"}`} />
                  <span className="text-xs font-semibold text-slate-300">
                    {entry.result.payload.type === "emergency_stop" ? "긴급 정지" : "재시작"}
                  </span>
                  <span className="text-xs text-slate-500 ml-auto">{entry.ts}</span>
                </div>
                <pre className="text-xs text-green-300 bg-black/30 p-3 overflow-x-auto leading-relaxed">
                  {JSON.stringify(entry.result.payload, null, 2)}
                </pre>
                <div className="px-3 py-1.5 bg-white/[0.02] border-t border-white/[0.04]">
                  <span className="text-[11px] text-slate-500">토픽: <span className="text-cyan-400 font-mono">{entry.result.topic}</span></span>
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
