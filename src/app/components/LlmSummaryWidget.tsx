import { useState, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Brain, ChevronDown, Sparkles, RefreshCw, Cpu } from "lucide-react";
import { fetchLatestLlmSummary, subscribeToTelemetry, LlmSummaryData } from "../services/api";

function formatDate(raw: string) {
  return String(raw).replace("T", " ").slice(0, 16);
}

function MethodBadge({ method }: { method?: string | null }) {
  if (!method) return null;
  const isLlm = method.toLowerCase() === "llm";
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold border shrink-0 ${
      isLlm
        ? "bg-violet-500/15 text-violet-300 border-violet-500/25"
        : "bg-slate-500/15 text-slate-400 border-slate-500/25"
    }`}>
      {isLlm ? <Sparkles className="w-2.5 h-2.5" /> : <Cpu className="w-2.5 h-2.5" />}
      {isLlm ? "LLM" : "Rule-based"}
    </span>
  );
}

const FOCUS_EVENT = "floating-widget-focus";

export function LlmSummaryWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [hasNew, setHasNew] = useState(false);
  const [zIndex, setZIndex] = useState(50);
  const panelRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const bringToFront = () =>
    window.dispatchEvent(new CustomEvent(FOCUS_EVENT, { detail: "llm" }));

  useEffect(() => {
    const handler = (e: CustomEvent<string>) =>
      setZIndex(e.detail === "llm" ? 51 : 50);
    window.addEventListener(FOCUS_EVENT, handler as EventListener);
    return () => window.removeEventListener(FOCUS_EVENT, handler as EventListener);
  }, []);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["llm-summary"],
    queryFn: fetchLatestLlmSummary,
    staleTime: 60 * 1000,
    refetchInterval: false,
  });

  // SSE로 새 스케줄 도착 시 LLM 요약 갱신 + 뱃지 표시
  useEffect(() => {
    const unsubscribe = subscribeToTelemetry(() => {}, (ev) => {
      if (ev.llmSummaryText) {
        queryClient.setQueryData<LlmSummaryData | null>(["llm-summary"], {
          requestId: ev.requestId,
          targetDate: ev.targetDate,
          createdAt: ev.timestamp,
          llmSummaryText: ev.llmSummaryText,
          llmBackendDisplayText: ev.llmBackendDisplayText ?? null,
          llmGenerationMethod: ev.llmGenerationMethod ?? null,
        });
        if (!isOpen) setHasNew(true);
      }
    });
    return unsubscribe;
  }, [isOpen, queryClient]);

  // 패널 열면 뱃지 제거 + 포커스
  useEffect(() => {
    if (isOpen) {
      setHasNew(false);
      bringToFront();
    }
  }, [isOpen]);

  // 바깥 클릭 시 닫기 (다른 위젯의 data-widget 영역 클릭은 무시)
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest("[data-widget]")) return;
      if (panelRef.current && !panelRef.current.contains(target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen]);

  return (
    <>
      {/* LLM 요약 패널 — 버튼과 분리된 독립 레이어 */}
      {isOpen && (
        <div
          ref={panelRef}
          className="fixed bottom-20 right-6 w-[340px] sm:w-[400px] rounded-2xl border border-violet-500/25
            widget-glass-violet overflow-hidden animate-in slide-in-from-bottom-4 fade-in duration-200"
          style={{ zIndex, boxShadow: "0 25px 50px rgba(0,0,0,0.5), 0 0 40px rgba(167,139,250,0.07)" }}
          onMouseDown={bringToFront}
          data-widget="llm"
        >
          {/* 헤더 */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]
            bg-gradient-to-r from-violet-500/10 via-transparent to-transparent">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-violet-500 to-purple-700
                flex items-center justify-center shadow-lg shadow-violet-500/30">
                <Brain className="w-3.5 h-3.5 text-white" />
              </div>
              <div>
                <p className="text-xs font-bold text-white leading-none">AI 스케줄 요약</p>
                <p className="text-[10px] text-violet-300/70 mt-0.5 leading-none">Qwen LLM · 자동 생성</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => refetch()}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-white/5 transition-colors"
                title="새로고침"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-white/5 transition-colors"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 본문 */}
          <div className="p-4 max-h-[360px] overflow-y-auto">
            {isLoading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-3 rounded-full bg-white/5 animate-pulse"
                    style={{ width: `${70 + i * 10}%` }} />
                ))}
              </div>
            ) : data ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <MethodBadge method={data.llmGenerationMethod} />
                  <span className="text-[10px] text-slate-500">
                    대상일: <span className="text-slate-400">{data.targetDate}</span>
                  </span>
                  <span className="text-[10px] text-slate-500">
                    생성: <span className="text-slate-400">{formatDate(data.createdAt)}</span>
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-violet-500/5 border border-violet-500/10">
                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {data.llmBackendDisplayText ?? data.llmSummaryText}
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-center py-6">
                <Brain className="w-8 h-8 text-violet-500/30 mx-auto mb-2" />
                <p className="text-xs text-slate-500">아직 LLM 요약 데이터가 없습니다.</p>
                <p className="text-[10px] text-slate-600 mt-1">
                  AI 스케줄 실행 후 자동으로 표시됩니다.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 플로팅 버튼 — 항상 z-[100]으로 패널 위에 고정 */}
      <div className="fixed bottom-6 right-6 z-[100]" data-widget="llm">
        <button
          onClick={() => setIsOpen(v => !v)}
          className={`relative w-12 h-12 rounded-full flex items-center justify-center
            shadow-lg transition-all duration-200 active:scale-95
            ${isOpen
              ? "bg-violet-600 shadow-violet-500/40 rotate-[360deg]"
              : "bg-gradient-to-br from-violet-500 to-purple-700 shadow-violet-500/30 hover:shadow-violet-500/50 hover:scale-105"
            }`}
          title="AI LLM 스케줄 요약"
        >
          <Brain className="w-5 h-5 text-white" />
          {hasNew && !isOpen && (
            <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full
              bg-emerald-400 border-2 border-[#07090f] animate-pulse" />
          )}
          {!isOpen && (
            <span className="absolute inset-0 rounded-full bg-violet-500/25 animate-ping pointer-events-none" />
          )}
        </button>
      </div>
    </>
  );
}
