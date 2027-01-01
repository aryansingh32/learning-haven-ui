import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Send, Mic, Bot, User, Lightbulb, Bug, HelpCircle, FileText, Sparkles, Trash2, ArrowRight, AlertTriangle, Briefcase, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE } from "@/lib/motion";
import { useApiQuery, useApiMutation } from "@/hooks/useApi";
import { api } from "@/services/api.svc";
import { Skeleton } from "@/components/ui/skeleton";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { MentorContext } from "@/lib/gamification";
import { useRoadmap } from "@/context/RoadmapContext";
import { usePageCms } from "@/hooks/usePageCms";
import { useCheckout } from '@/features/checkout/CheckoutProvider';

interface Message {
  role: "user" | "assistant";
  content: string;
  isCode?: boolean;
}

// quickActions are fetched dynamically from settings API

const AICoachPage = () => {
  const navigate = useNavigate();
  const checkout = useCheckout();
  const reduce = useReducedMotion();
  const { content: coachCms } = usePageCms("ai_coach_and_onboarding", {
    mentorTitle: "AI Mentor",
    mentorSubtitle: "Contextual guidance from your progress",
    mentorUpgradeCopy: "Upgrade to Pro for unlimited AI mentoring and faster responses.",
  });
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  // Voice input (the browser's speech recognition; the button is hidden where unsupported).
  const SpeechRecognitionImpl = typeof window !== 'undefined' ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition) : null;
  const speechSupported = Boolean(SpeechRecognitionImpl);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const toggleDictation = () => {
    if (listening) { recognitionRef.current?.stop(); return; }
    const rec = new SpeechRecognitionImpl();
    rec.lang = navigator.language || 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e: any) => {
      const said = Array.from(e.results as ArrayLike<any>).map((r: any) => r[0]?.transcript ?? '').join(' ').trim();
      if (said) setInput((prev) => (prev ? `${prev} ${said}` : said));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };
  const [mentorInitiated, setMentorInitiated] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // 1. Fetch Chat History
  const { data: history, isLoading: historyLoading, refetch: refetchHistory } = useApiQuery<any[]>(
    ['ai-history'],
    '/ai/history'
  );

  // 2. Fetch Usage Info
  const { data: usage } = useApiQuery<any>(
    ['ai-usage'],
    '/ai/usage'
  );

  // 3. Fetch System Settings for Quick Actions
  const { data: settings } = useApiQuery<any>(
    ['public-settings'],
    '/settings/public'
  );

  const dynamicQuickActions = (() => {
    const raw = settings?.ai_quick_actions;
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      try { return JSON.parse(raw); } catch { return []; }
    }
    return [];
  })();

  // 4. Fetch real mentor context from user progress
  const { data: mentorContext, isLoading: mentorLoading } = useApiQuery<MentorContext>(
    ['mentor-context'],
    '/users/me/mentor-context'
  );

  // 5. Clear History Mutation
  const clearMutation = useApiMutation<any, void>(
    () => api.delete('/ai/history')
  );

  // 4. Removed chatMutation in favor of native fetch for SSE

  useEffect(() => {
    if (history && history.length > 0) {
      setMessages(history.map(m => ({
        role: m.role,
        content: m.content,
        isCode: m.content.includes('```')
      })));
      setMentorInitiated(true);
    }
  }, [history]);

  // Proactive mentor message based on REAL progress (only when no chat history)
  useEffect(() => {
    if (mentorContext && !mentorInitiated && messages.length === 0 && !historyLoading) {
      setMessages([{
        role: 'assistant',
        content: mentorContext.message,
      }]);
      setMentorInitiated(true);
    }
  }, [mentorContext, mentorInitiated, messages.length, historyLoading]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const [isTyping, setIsTyping] = useState(false);

  const handleSend = async (messageText?: string) => {
    const text = messageText || input;
    if (!text.trim() || isTyping) return;

    // Optimistic UI update
    const newUserMsg: Message = { role: "user", content: text };
    setMessages(prev => [...prev, newUserMsg]);
    if (!messageText) setInput("");
    setIsTyping(true);

    try {
      const { getAccessToken } = await import('@/lib/authSession');
      const token = getAccessToken();
      const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

      abortControllerRef.current = new AbortController();

      const response = await fetch(`${API_BASE_URL}/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ message: text }),
        signal: abortControllerRef.current.signal,
      });

      if (!response.ok) {
        throw new Error('Failed to fetch chat response');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) throw new Error('No reader');

      let done = false;
      while (!done) {
        const { value, done: doneReading } = await reader.read();
        done = doneReading;
        if (value) {
          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n');
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const dataStr = line.slice(6);
              if (dataStr === '[DONE]') continue;
              if (dataStr.startsWith('[ERROR:')) {
                const errText = dataStr.slice(7).replace(/\]$/, '').trim() || 'The AI Coach ran into an error. Please try again.';
                setMessages(prev => [...prev, { role: 'assistant', content: errText, isCode: false }]);
                continue;
              }
              try {
                const data = JSON.parse(dataStr);
                if (data.content) {
                  setMessages(prev => {
                    const last = prev[prev.length - 1];
                    if (last?.role === 'assistant') {
                      const nextContent = last.content + data.content;
                      return [...prev.slice(0, -1), { ...last, content: nextContent, isCode: nextContent.includes('```') }];
                    }
                    return [...prev, { role: 'assistant', content: data.content, isCode: data.content.includes('```') }];
                  });
                }
              } catch {
                // Ignore incomplete SSE JSON fragments until the next chunk arrives.
              }
            }
          }
        }
      }
    } catch (error: any) {
      if (error.name === 'AbortError') {
        // User-initiated cancellation — nothing to report.
      } else {
        setMessages(prev => [...prev, { role: 'assistant', content: 'Couldn\'t reach the AI Coach right now. Check your connection and try again.', isCode: false }]);
      }
    } finally {
      setIsTyping(false);
      abortControllerRef.current = null;
    }
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsTyping(false);
    }
  };

  const handleMentorAction = (action: MentorContext['actions'][0]) => {
    if (action.action === 'navigate' && action.url) {
      navigate(action.url);
    } else if (action.action === 'prompt' && action.prompt) {
      void handleSend(action.prompt);
    }
  };

  const handleClearChat = async () => {
    if (window.confirm("Are you sure you want to clear your chat history?")) {
      await clearMutation.mutateAsync();
      setMessages([]);
      setMentorInitiated(false);
      refetchHistory();
    }
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto flex flex-col min-h-[calc(100vh-6rem)]">
      {/* Header */}
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-11 w-11 rounded-xl bg-primary flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="h-5 w-5 text-primary-foreground" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-section-title font-bold text-foreground">{coachCms.mentorTitle}</h1>
            <p className="text-meta text-muted-foreground truncate">
              {mentorContext?.context.activeChapter
                ? `Focused on: ${mentorContext.context.activeChapter}`
                : usage ? `${usage.remaining || 0} queries remaining today` : coachCms.mentorSubtitle}
            </p>
          </div>
        </div>
        <button
          onClick={handleClearChat}
          className="forge-press p-2 rounded-xl hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors border border-border/40 shrink-0"
          title="Clear History"
          aria-label="Clear chat history"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* Contextual action buttons from real progress */}
      {mentorContext && mentorContext.actions.length > 0 && (
        <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {mentorContext.actions.map((action, i) => (
            <button
              key={action.label}
              onClick={() => handleMentorAction(action)}
              className={cn(
                "forge-press group flex items-center justify-between gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-colors border text-left",
                i === 0
                  ? "bg-reward text-reward-foreground border-reward/30 shadow-[0_0_16px_hsl(32_100%_50%/0.25)] hover:bg-reward/90"
                  : "card-glass text-foreground border-border/50 hover:bg-secondary/60"
              )}
            >
              <span className="min-w-0 truncate">{action.label}</span>
              <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </button>
          ))}
        </div>
      )}

      {/* Knowledge Context Panel */}
      <KnowledgeContextPanel onAskTopic={(topic) => handleSend(`Help me understand ${topic}. I'm struggling with this topic.`)} />

      {/* Quick Actions */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {dynamicQuickActions.length > 0 && dynamicQuickActions.map((action: any, i: number) => {
          let IconElement = Lightbulb;
          if (action.icon === "Bug") IconElement = Bug;
          if (action.icon === "HelpCircle") IconElement = HelpCircle;
          if (action.icon === "FileText") IconElement = FileText;

          return (
            <motion.button
              key={action.label}
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: MOTION_DURATION.ui, delay: Math.min(i, 5) * 0.025, ease: MOTION_EASE.out }}
              onClick={() => {
                setInput(`${action.label} this: `);
                inputRef.current?.focus();
              }}
              className="forge-press flex items-center gap-1.5 px-4 py-2 rounded-xl card-glass text-xs font-semibold text-foreground hover:bg-secondary/60 transition-colors border border-border/50"
            >
              <IconElement className={cn("h-3.5 w-3.5", action.color)} />
              {action.label}
            </motion.button>
          )
        })}
      </div>

      {/* Chat Area — fills available space */}
      <div className="flex-1 min-h-[320px] overflow-y-auto space-y-4 pr-1 pb-2">
        {(historyLoading || mentorLoading) && messages.length === 0 ? (
          <div className="space-y-4">
            <Skeleton className="h-12 w-2/3 rounded-2xl rounded-bl-none" />
            <Skeleton className="h-12 w-1/2 ml-auto rounded-2xl rounded-br-none" />
            <Skeleton className="h-24 w-3/4 rounded-2xl rounded-bl-none" />
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {messages.length === 0 && !mentorLoading && (
              <div className="text-center py-10 opacity-60">
                <Bot className="h-12 w-12 mx-auto mb-3" aria-hidden="true" />
                <p className="text-body">Loading your mentor context...</p>
              </div>
            )}
            {messages.map((msg, i) => (
              <motion.div
                key={i}
                initial={reduce ? false : { opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                className={cn("flex gap-3", msg.role === "user" ? "justify-end" : "justify-start")}
              >
                {msg.role === "assistant" && (
                  <div className="h-8 w-8 rounded-xl bg-primary flex-shrink-0 flex items-center justify-center shadow-md">
                    <Bot className="h-4 w-4 text-primary-foreground" />
                  </div>
                )}
                <div className={cn(
                  "max-w-[85%] min-w-0 rounded-2xl px-4 py-3 text-body leading-relaxed relative group shadow-sm",
                  msg.role === "user"
                    ? "bg-primary text-primary-foreground rounded-br-lg"
                    : "card-glass text-foreground rounded-bl-lg border border-border/50"
                )}>
                  {msg.role === 'user' ? (
                    <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                  ) : (
                    <div className="prose prose-sm dark:prose-invert max-w-none break-words overflow-x-auto">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>
                {msg.role === "user" && (
                  <div className="h-8 w-8 rounded-xl bg-secondary flex-shrink-0 flex items-center justify-center border border-border/40 shadow-sm">
                    <User className="h-4 w-4 text-secondary-foreground" />
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        )}

        {/* Typing indicator */}
        <AnimatePresence initial={false}>
          {isTyping && (
            <motion.div
              key="ai-typing-indicator"
              initial={reduce ? false : FADE_UP_PROPS.initial}
              animate={FADE_UP_PROPS.animate}
              exit={reduce ? undefined : FADE_UP_PROPS.exit}
              transition={{ duration: MOTION_DURATION.micro, ease: MOTION_EASE.out }}
              className="flex gap-3 items-start"
            >
              <div className="h-8 w-8 rounded-xl bg-primary flex-shrink-0 flex items-center justify-center shadow-md">
                <Bot className="h-4 w-4 text-primary-foreground" />
              </div>
              <div className="card-glass rounded-2xl rounded-bl-lg px-5 py-3 border border-border/50 flex items-center h-[44px]">
                <motion.span
                  className="text-sm font-medium text-muted-foreground"
                  animate={reduce ? { opacity: 1 } : { opacity: [0.4, 1, 0.4] }}
                  transition={reduce ? undefined : { duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                >
                  Thinking...
                </motion.span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={chatEndRef} />
      </div>

      {/* Upgrade CTA */}
      <AnimatePresence initial={false}>
        {usage?.remaining === 0 && (
          <motion.div
            key="ai-upgrade-cta"
            initial={reduce ? false : FADE_UP_PROPS.initial}
            animate={FADE_UP_PROPS.animate}
            exit={reduce ? undefined : FADE_UP_PROPS.exit}
            transition={FADE_UP_PROPS.transition}
            className="mt-4 p-4 rounded-xl border border-reward/30 bg-reward/5 text-center flex flex-col items-center gap-3"
          >
            <div className="w-10 h-10 rounded-full bg-reward/10 flex items-center justify-center text-reward-text mb-1">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">You've reached your daily AI limit</h3>
              <p className="text-xs text-muted-foreground mt-1">{coachCms.mentorUpgradeCopy}</p>
            </div>
            <button
              onClick={() => checkout.open({ reason: "You've reached today's AI mentor limit. Upgrade for unlimited help." })}
              className="forge-press px-6 py-2 rounded-lg bg-reward text-reward-foreground font-bold text-xs hover:bg-reward/90 transition-colors shadow-sm"
            >
              Unlock Unlimited AI
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input */}
      <div className="mt-4 flex gap-2">
        {speechSupported && (
          <button
            type="button"
            disabled={usage?.remaining === 0}
            onClick={toggleDictation}
            aria-label={listening ? 'Stop dictation' : 'Speak your question'}
            aria-pressed={listening}
            title={listening ? 'Listening… click to stop' : 'Speak your question'}
            className={`forge-press h-11 w-11 rounded-xl card-glass flex items-center justify-center transition-colors flex-shrink-0 border ${listening ? 'border-primary text-primary animate-pulse motion-reduce:animate-none' : 'border-border/50 text-muted-foreground hover:text-primary'}`}
          >
            <Mic className="h-5 w-5" />
          </button>
        )}
        <div className="flex-1 relative">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            disabled={isTyping || usage?.remaining === 0}
            placeholder={isTyping ? "Mentor is thinking..." : "Ask about your current topic..."}
            aria-label="Message AI mentor"
            className="w-full px-4 py-3 pr-12 rounded-xl card-glass text-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 transition-colors border border-border/50 disabled:opacity-50"
          />
          {isTyping ? (
            <button
              type="button"
              onClick={handleStop}
              aria-label="Stop generating"
              className="forge-press absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg bg-destructive/90 text-destructive-foreground flex items-center justify-center transition-colors shadow-sm hover:bg-destructive"
            >
              <div className="h-3 w-3 rounded-sm bg-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSend()}
              disabled={!input.trim() || usage?.remaining === 0}
              className="forge-press absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg bg-reward text-reward-foreground flex items-center justify-center transition-colors shadow-sm hover:bg-reward/90 disabled:opacity-40 disabled:grayscale focus-visible:ring-2 focus-visible:ring-reward"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default AICoachPage;

// ─── Knowledge Context Panel ─────────────────────────────────────────────────
function KnowledgeContextPanel({ onAskTopic }: { onAskTopic: (topic: string) => void }) {
  const { weakAreas, careerReadiness, knowledgeGraph, isLoading } = useRoadmap();

  if (isLoading || knowledgeGraph.length === 0) return null;

  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2">
      {/* Weak Areas */}
      {weakAreas.length > 0 && (
        <div className="rounded-xl border border-reward/25 bg-reward/5 p-4 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-reward-text mb-2.5 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Topics to Review
          </p>
          <div className="space-y-2">
            {weakAreas.slice(0, 3).map((area) => (
              <button
                key={area.topic}
                onClick={() => onAskTopic(area.topic)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-background/80 hover:bg-background border border-border/40 transition-colors text-left group min-w-0"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">{area.topic}</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <div className="w-12 h-1 bg-secondary rounded-full overflow-hidden shrink-0">
                      <div
                        className="forge-bar-fill h-full w-full bg-reward rounded-full"
                        style={{ '--bar-scale': Math.max(0, Math.min(100, area.proficiency)) / 100 } as React.CSSProperties}
                      />
                    </div>
                    <span className="text-[11px] font-bold text-reward-text tabular-nums">{area.proficiency}%</span>
                  </div>
                </div>
                <span className="text-[11px] text-primary font-semibold sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                  Ask →
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Career Readiness */}
      {careerReadiness && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-primary mb-2.5 flex items-center gap-1">
            <Briefcase className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Career Context
          </p>
          <div className="flex items-center gap-3 mb-2 min-w-0">
            <div className="text-2xl font-display font-bold text-foreground tabular-nums shrink-0">
              {careerReadiness.readinessPercent}%
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground truncate">{careerReadiness.targetRole}</p>
              {careerReadiness.salaryBand && (
                <div className="flex items-center gap-1">
                  <TrendingUp className="w-3 h-3 text-reward-text shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-bold text-reward-text truncate">{careerReadiness.salaryBand}</span>
                </div>
              )}
            </div>
          </div>
          <div className="h-1.5 bg-secondary rounded-full overflow-hidden mb-2">
            <div
              className="forge-bar-fill h-full w-full bg-primary rounded-full"
              style={{ '--bar-scale': Math.max(0, Math.min(100, careerReadiness.readinessPercent)) / 100 } as React.CSSProperties}
            />
          </div>
          {careerReadiness.skillsMissing.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {careerReadiness.skillsMissing.slice(0, 3).map(s => (
                <span key={s} className="text-[11px] px-2 py-0.5 rounded-full bg-destructive/10 text-destructive font-semibold">{s}</span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
