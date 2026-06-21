import { Outlet, NavLink, useLocation } from "react-router";
import {
  LayoutDashboard, Map, Zap, Brain, BarChart3, Settings, X,
  PanelLeftClose, PanelLeftOpen, Moon, Sun, ChevronRight, Activity
} from "lucide-react";
import { useState, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LlmSummaryWidget } from "./LlmSummaryWidget";
import { ChatbotWidget } from "./ChatbotWidget";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchInterval: 5000, staleTime: 3000 },
  },
});

const navigation = [
  { name: "대시보드",       path: "/",           icon: LayoutDashboard, color: "text-cyan-400",    hex: "#22d3ee" },
  { name: "지도 뷰",        path: "/map",         icon: Map,             color: "text-blue-400",    hex: "#60a5fa" },
  { name: "에너지 모니터링", path: "/energy",      icon: Zap,             color: "text-amber-400",   hex: "#fbbf24" },
  { name: "AI 최적화",      path: "/ai",          icon: Brain,           color: "text-violet-400",  hex: "#a78bfa" },
  { name: "통계 및 리포트",  path: "/statistics",  icon: BarChart3,       color: "text-emerald-400", hex: "#34d399" },
  { name: "관리자 콘솔",    path: "/admin",        icon: Settings,        color: "text-slate-400",   hex: "#94a3b8" },
];

const pageLabels: Record<string, string> = {
  "/": "대시보드",
  "/map": "지도 뷰",
  "/energy": "에너지 모니터링",
  "/ai": "AI 최적화",
  "/statistics": "통계 및 리포트",
  "/admin": "관리자 콘솔",
};

export function DashboardLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const location = useLocation();

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 1024;
      setIsMobile(mobile);
      if (mobile) setIsSidebarOpen(false);
      else setIsSidebarOpen(true);
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const stored = localStorage.getItem("theme");
    const isDark = stored === "dark" || (stored === null);
    setIsDarkMode(isDark);
    if (isDark) document.documentElement.classList.add("dark");
    else document.documentElement.classList.remove("dark");
  }, []);

  const toggleTheme = () => {
    if (isDarkMode) {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("theme", "light");
      setIsDarkMode(false);
    } else {
      document.documentElement.classList.add("dark");
      localStorage.setItem("theme", "dark");
      setIsDarkMode(true);
    }
  };

  const pageLabel = pageLabels[location.pathname] ?? "EV 관제 센터";

  return (
    <QueryClientProvider client={queryClient}>
      <div className="min-h-screen bg-[#f0f4fa] dark:bg-[#07090f] bg-dot-grid transition-colors duration-300">

        {/* 배경 그라디언트 오버레이 (다크모드) */}
        <div className="fixed inset-0 pointer-events-none dark:opacity-100 opacity-0 transition-opacity duration-500">
          <div className="absolute top-0 left-1/4 w-[600px] h-[400px] bg-cyan-500/5 rounded-full blur-3xl animate-float-orb-1" />
          <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[300px] bg-violet-500/5 rounded-full blur-3xl animate-float-orb-2" />
          <div className="absolute top-1/2 left-3/4 w-[350px] h-[250px] bg-blue-500/[0.03] rounded-full blur-3xl animate-float-orb-1" style={{ animationDelay: "-7s" }} />
        </div>

        {/* 배경 그라디언트 오버레이 (라이트모드) */}
        <div className="fixed inset-0 pointer-events-none dark:opacity-0 opacity-100 transition-opacity duration-500">
          <div className="absolute -top-32 right-1/4 w-[550px] h-[500px] bg-sky-400/[0.07] rounded-full blur-3xl animate-float-orb-2" />
          <div className="absolute bottom-1/4 -left-16 w-[450px] h-[400px] bg-violet-400/[0.05] rounded-full blur-3xl animate-float-orb-1" />
        </div>

        {/* 모바일 백드롭 */}
        {isMobile && isSidebarOpen && (
          <div
            className="fixed inset-0 bg-black/60 z-40 backdrop-blur-sm transition-opacity"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        {/* ── 사이드바 ─────────────────────────────────────── */}
        <aside
          className={`fixed top-0 left-0 z-50 h-screen w-64 transform transition-transform duration-300 ease-in-out
            sidebar-glass border-r border-white/[0.06] shadow-2xl shadow-black/60
            ${isSidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
        >
          {/* 브랜드 헤더 */}
          <div className="relative p-5 border-b border-white/[0.06] overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/10 via-transparent to-violet-500/5" />
            <div className="relative flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="relative flex-shrink-0">
                  <div className="absolute -inset-0.5 rounded-xl bg-cyan-500/25 blur-sm" />
                  <div className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/30">
                    <Activity className="w-5 h-5 text-white" />
                  </div>
                </div>
                <div>
                  <h1 className="font-bold text-sm text-white tracking-tight leading-none">EV 충전소 관제</h1>
                  <p className="text-[11px] text-cyan-400/80 mt-0.5 leading-none">Smart Grid System</p>
                </div>
              </div>
              <button
                onClick={() => setIsSidebarOpen(false)}
                className="lg:hidden text-slate-500 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 네비게이션 */}
          <nav className="p-3 space-y-0.5 overflow-y-auto max-h-[calc(100vh-168px)]">
            <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-widest px-3 pb-2 pt-1">메뉴</p>
            {navigation.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/"}
                onClick={() => isMobile && setIsSidebarOpen(false)}
                className={({ isActive }) =>
                  `group relative flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 overflow-hidden ${
                    isActive
                      ? "bg-white/[0.07] text-white"
                      : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {/* 컬러 왼쪽 액센트 바 */}
                    <div
                      className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] rounded-r-full transition-all duration-300 ease-out ${
                        isActive ? "h-6 opacity-90" : "h-0 opacity-0"
                      }`}
                      style={{ background: item.hex }}
                    />
                    <div
                      className="p-1.5 rounded-lg transition-all duration-200 flex-shrink-0"
                      style={isActive ? { background: `${item.hex}1a` } : {}}
                    >
                      <item.icon className={`w-4 h-4 transition-colors ${isActive ? item.color : "text-slate-500 group-hover:text-slate-300"}`} />
                    </div>
                    <span className={`text-sm font-medium flex-1 ${isActive ? "text-white" : ""}`}>
                      {item.name}
                    </span>
                    {isActive && (
                      <div
                        className="w-1.5 h-1.5 rounded-full flex-shrink-0 opacity-70"
                        style={{ background: item.hex }}
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* 하단 상태 */}
          <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-white/[0.05]">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500 neon-pulse" />
                </span>
                <span className="text-xs text-slate-400 font-medium">시스템 정상</span>
              </div>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {currentTime.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            </div>
            <div className="h-px bg-white/5 mb-3" />
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center text-[11px] font-bold text-white shadow">
                A
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-300 truncate">관리자</p>
                <p className="text-[10px] text-slate-600 truncate">admin@evcharge.kr</p>
              </div>
            </div>
          </div>
        </aside>

        {/* ── 메인 콘텐츠 ───────────────────────────────────── */}
        <div className={`transition-all duration-300 ease-in-out flex flex-col min-h-screen ${
          isSidebarOpen ? "lg:pl-64" : "lg:pl-0"
        }`}>

          {/* 헤더 */}
          <header className="sticky top-0 z-30 transition-colors duration-300 relative
            bg-white/70 dark:bg-[#07090f]/80 backdrop-blur-xl
            border-b border-black/[0.06] dark:border-white/[0.05]">
            {/* 하단 그라디언트 강조선 */}
            <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-cyan-500/25 to-transparent pointer-events-none" />
            <div className="flex items-center justify-between px-4 sm:px-6 py-3">
              {/* 왼쪽: 토글 + 페이지명 */}
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white
                    hover:bg-slate-100 dark:hover:bg-white/5 transition-all duration-200"
                >
                  {isSidebarOpen
                    ? <PanelLeftClose className="w-4.5 h-4.5" />
                    : <PanelLeftOpen className="w-4.5 h-4.5" />}
                </button>
                <div className="hidden sm:flex items-center gap-2.5">
                  <span className="text-slate-400 dark:text-slate-500 text-xs">EV 관제</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-700" />
                  <span className="font-semibold text-slate-700 dark:text-slate-200 text-sm">{pageLabel}</span>
                  <span className="hidden md:flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                    <span className="w-1 h-1 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-[10px] font-semibold text-emerald-400 leading-none">LIVE</span>
                  </span>
                </div>
              </div>

              {/* 오른쪽: 테마 토글 + 유저 */}
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleTheme}
                  className="relative flex items-center w-[52px] h-[26px] rounded-full px-[2px]
                    transition-colors duration-300 cursor-pointer flex-shrink-0
                    bg-slate-200 dark:bg-slate-700/70
                    border border-slate-300/60 dark:border-white/[0.08]"
                  aria-label="테마 변경"
                >
                  <div className={`w-[22px] h-[22px] rounded-full flex items-center justify-center
                    transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] shadow-sm flex-shrink-0
                    bg-white dark:bg-slate-500
                    ${isDarkMode ? "translate-x-[26px]" : "translate-x-0"}`}>
                    {isDarkMode
                      ? <Moon className="w-[11px] h-[11px] text-blue-300" />
                      : <Sun className="w-[11px] h-[11px] text-amber-500" />
                    }
                  </div>
                </button>
                <div className="h-5 w-px bg-slate-200 dark:bg-white/8 mx-1 hidden sm:block" />
                <div className="hidden sm:block text-right">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-none">관리자</p>
                  <p className="text-[11px] text-slate-400 leading-none mt-0.5">admin@evcharge.kr</p>
                </div>
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600
                  flex items-center justify-center text-xs font-bold text-white shadow-md shadow-cyan-500/20 cursor-pointer">
                  A
                </div>
              </div>
            </div>
          </header>

          {/* 페이지 콘텐츠 */}
          <main className="p-4 sm:p-6 lg:p-8 flex-1 w-full max-w-7xl mx-auto">
            <Outlet />
          </main>
        </div>

        {/* 챗봇 플로팅 위젯 */}
        <ChatbotWidget />

        {/* LLM 요약 플로팅 위젯 */}
        <LlmSummaryWidget />
      </div>
    </QueryClientProvider>
  );
}
