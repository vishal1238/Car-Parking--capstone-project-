import {
  Bot,
  CarFront,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { request } from "../api";

export default function AiVoiceChatbot() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi! I am your SmartPark AI Assistant. Ask me about live parking availability, reservations, pricing, or platform features."
    }
  ]);

  const recognitionRef = useRef(null);
  const bottomRef = useRef(null);

  const speechSupported =
    typeof window !== "undefined" &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speak = (text) => {
    if (!voiceEnabled || typeof window === "undefined" || !window.speechSynthesis) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    window.speechSynthesis.speak(utterance);
  };

  const sendMessage = async (textToSend) => {
    const clean = String(textToSend || "").trim();
    if (!clean || sending) return;

    const userMsg = { id: crypto.randomUUID(), role: "user", text: clean };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    try {
      const data = await request("/chat/ask", {
        method: "POST",
        body: JSON.stringify({
          message: clean,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text }))
        })
      });

      const botMsg = {
        id: crypto.randomUUID(),
        role: "assistant",
        text: data.answer,
        bookableSlots: data.bookableSlots || [],
        action: data.action || null
      };
      setMessages((current) => [...current, botMsg]);
      speak(data.answer);
    } catch (err) {
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: err.message || "Sorry, I could not process that request."
        }
      ]);
    } finally {
      setSending(false);
    }
  };

  const toggleListening = () => {
    if (!speechSupported) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript.trim()) {
        sendMessage(transcript);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    sendMessage(input);
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open SmartPark AI Voice Assistant"
          className="flex items-center gap-2 rounded-full bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 shadow-2xl shadow-cyan-500/30 transition hover:bg-cyan-300"
        >
          <Bot size={20} />
          <span className="hidden sm:inline">SmartPark AI</span>
        </button>
      ) : (
        <div className="card flex h-[32rem] w-[22rem] flex-col overflow-hidden border-cyan-500/30 bg-slate-950/95 shadow-2xl sm:w-[25rem]">
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-cyan-400/15 p-1.5 text-cyan-300">
                <MessageSquare size={16} />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">SmartPark AI</p>
                <p className="text-[11px] text-slate-400">
                  {listening ? "Listening..." : "Voice & Live Slot Assistant"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !voiceEnabled;
                  setVoiceEnabled(next);
                  if (!next && window.speechSynthesis) window.speechSynthesis.cancel();
                }}
                title={voiceEnabled ? "Mute spoken replies" : "Enable spoken replies"}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                {voiceEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                    msg.role === "user"
                      ? "bg-cyan-400 font-medium text-slate-950"
                      : "border border-slate-800 bg-slate-900 text-slate-200"
                  }`}
                >
                  {msg.text}
                </div>

                {msg.bookableSlots?.length > 0 && (
                  <div className="mt-2 grid w-full max-w-[90%] gap-1.5">
                    {msg.bookableSlots.map((slot) => (
                      <button
                        key={slot.slot_id}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          navigate(`/dashboard?reserve=${slot.slot_id}`);
                        }}
                        className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-left text-[11px] text-emerald-200 hover:border-emerald-400"
                      >
                        <span className="flex items-center gap-1.5 font-semibold">
                          <CarFront size={13} />
                          {slot.slot_id} · {slot.floor}
                        </span>
                        <span className="text-cyan-300">Reserve →</span>
                      </button>
                    ))}
                  </div>
                )}

                {msg.action && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate(msg.action.path);
                    }}
                    className="mt-2 rounded-xl border border-cyan-400/40 bg-cyan-400/10 px-3 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-400/20"
                  >
                    {msg.action.label} →
                  </button>
                )}
              </div>
            ))}

            {sending && (
              <div className="text-xs text-slate-400">Thinking...</div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-slate-800 bg-slate-900/70 p-3"
          >
            {speechSupported && (
              <button
                type="button"
                onClick={toggleListening}
                aria-label={listening ? "Stop listening" : "Start voice input"}
                className={`rounded-xl p-2.5 transition ${
                  listening
                    ? "animate-pulse bg-rose-500 text-white"
                    : "border border-slate-700 text-slate-300 hover:border-cyan-400 hover:text-white"
                }`}
              >
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            )}

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? "Listening..." : "Ask about slots or rules..."}
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
            />

            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="rounded-xl bg-cyan-400 p-2.5 text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
            >
              <Send size={15} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
