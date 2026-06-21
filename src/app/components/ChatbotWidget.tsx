import { useState, useEffect, useRef } from "react";
import { MessageSquare, X, Send, Bot, User } from "lucide-react";
import { sendChatMessage, ChatMessage } from "../services/api";

const FOCUS_EVENT = "floating-widget-focus";

export function ChatbotWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [zIndex, setZIndex] = useState(50);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const bringToFront = () =>
    window.dispatchEvent(new CustomEvent(FOCUS_EVENT, { detail: "chatbot" }));

  useEffect(() => {
    const handler = (e: CustomEvent<string>) =>
      setZIndex(e.detail === "chatbot" ? 51 : 50);
    window.addEventListener(FOCUS_EVENT, handler as EventListener);
    return () => window.removeEventListener(FOCUS_EVENT, handler as EventListener);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    if (isOpen) {
      bringToFront();
      setTimeout(() => inputRef.current?.focus(), 100);
    } else {
      setMessages([]);
      setInput("");
    }
  }, [isOpen]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isLoading) return;

    const userMsg: ChatMessage = { role: "user", content: text };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);

    try {
      const response = await sendChatMessage(newMessages);
      setMessages((prev) => [...prev, { role: "assistant", content: response }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "오류가 발생했습니다. 잠시 후 다시 시도해주세요." },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      {/* 채팅 패널 — 버튼과 분리된 독립 레이어 */}
      {isOpen && (
        <div
          className="fixed bottom-20 right-20 w-[360px] rounded-2xl border border-cyan-500/25
            widget-glass
            flex flex-col animate-in slide-in-from-bottom-4 fade-in duration-200"
          style={{ zIndex, height: "500px", boxShadow: "0 25px 50px rgba(0,0,0,0.5), 0 0 40px rgba(34,211,238,0.06)" }}
          onMouseDown={bringToFront}
          data-widget="chatbot"
        >
          {/* 헤더 */}
          <div
            className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]
              bg-gradient-to-r from-cyan-500/10 via-transparent to-transparent flex-shrink-0"
          >
            <div className="flex items-center gap-2">
              <div
                className="w-7 h-7 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-700
                  flex items-center justify-center shadow-lg shadow-cyan-500/30"
              >
                <MessageSquare className="w-3.5 h-3.5 text-white" />
              </div>
              <div>
                <p className="text-xs font-bold text-white leading-none">AI 챗봇</p>
                <p className="text-[10px] text-cyan-300/70 mt-0.5 leading-none">
                  DGX LLM · 대화형 AI
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-white/5 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 메시지 목록 */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 && !isLoading && (
              <div className="text-center py-8">
                <MessageSquare className="w-8 h-8 text-cyan-500/30 mx-auto mb-2" />
                <p className="text-xs text-slate-500">안녕하세요!</p>
                <p className="text-[10px] text-slate-600 mt-1">
                  EV 충전소에 관해 무엇이든 물어보세요.
                </p>
              </div>
            )}

            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {msg.role === "assistant" && (
                  <div
                    className="w-6 h-6 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-700
                      flex items-center justify-center flex-shrink-0 mt-0.5"
                  >
                    <Bot className="w-3.5 h-3.5 text-white" />
                  </div>
                )}
                <div
                  className={`max-w-[75%] px-3 py-2 text-xs leading-relaxed ${
                    msg.role === "user"
                      ? "bg-cyan-500/20 text-cyan-50 border border-cyan-500/20 rounded-2xl rounded-tr-sm"
                      : "bg-white/[0.06] text-slate-200 border border-white/[0.06] rounded-2xl rounded-tl-sm"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>
                {msg.role === "user" && (
                  <div
                    className="w-6 h-6 rounded-lg bg-gradient-to-br from-slate-600 to-slate-800
                      flex items-center justify-center flex-shrink-0 mt-0.5"
                  >
                    <User className="w-3.5 h-3.5 text-white" />
                  </div>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-2 justify-start">
                <div
                  className="w-6 h-6 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-700
                    flex items-center justify-center flex-shrink-0"
                >
                  <Bot className="w-3.5 h-3.5 text-white" />
                </div>
                <div className="px-3 py-2.5 rounded-2xl rounded-tl-sm bg-white/[0.06] border border-white/[0.06]">
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* 입력창 */}
          <div className="flex-shrink-0 p-3 border-t border-white/[0.06] flex gap-2 items-center">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="메시지를 입력하세요..."
              disabled={isLoading}
              className="flex-1 bg-white/[0.05] border border-white/[0.08] rounded-xl px-3 py-2
                text-xs text-slate-200 placeholder-slate-600 outline-none
                focus:border-cyan-500/40 focus:bg-white/[0.07] transition-colors
                disabled:opacity-50"
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || isLoading}
              className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-700
                flex items-center justify-center flex-shrink-0
                hover:opacity-90 active:scale-95 transition-all
                disabled:opacity-30 disabled:cursor-not-allowed
                shadow-lg shadow-cyan-500/20"
            >
              <Send className="w-3.5 h-3.5 text-white" />
            </button>
          </div>
        </div>
      )}

      {/* 플로팅 버튼 — 항상 z-[100]으로 패널 위에 고정 */}
      <div className="fixed bottom-6 right-20 z-[100]" data-widget="chatbot">
        <button
          onClick={() => setIsOpen((v) => !v)}
          className={`relative w-12 h-12 rounded-full flex items-center justify-center
            shadow-lg transition-all duration-200 active:scale-95
            ${isOpen
              ? "bg-cyan-600 shadow-cyan-500/40"
              : "bg-gradient-to-br from-cyan-500 to-blue-700 shadow-cyan-500/30 hover:shadow-cyan-500/50 hover:scale-105"
            }`}
          title="AI 챗봇"
        >
          {isOpen ? (
            <X className="w-5 h-5 text-white" />
          ) : (
            <MessageSquare className="w-5 h-5 text-white" />
          )}
          {!isOpen && (
            <span className="absolute inset-0 rounded-full bg-cyan-500/25 animate-ping pointer-events-none" />
          )}
        </button>
      </div>
    </>
  );
}
