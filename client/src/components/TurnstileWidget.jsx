import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptPromise = null;

function loadTurnstileScript() {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${TURNSTILE_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(window.turnstile));
      existing.addEventListener("error", () =>
        reject(new Error("Failed to load Turnstile"))
      );
      return;
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => reject(new Error("Failed to load Turnstile"));
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export const TURNSTILE_SITE_KEY =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY || "").trim();

export default function TurnstileWidget({ onTokenChange, resetSignal = 0 }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const [status, setStatus] = useState(
    TURNSTILE_SITE_KEY ? "verifying" : "unconfigured"
  );
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) {
      onTokenChange?.("");
      return undefined;
    }

    let cancelled = false;
    setStatus("verifying");
    setErrorText("");
    onTokenChange?.("");

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !containerRef.current || !turnstile) return;

        if (widgetIdRef.current !== null) {
          try {
            turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore cleanup errors
          }
          widgetIdRef.current = null;
        }

        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: "dark",
          size: "flexible",
          callback: (token) => {
            if (cancelled) return;
            setStatus("success");
            setErrorText("");
            onTokenChange?.(token);
          },
          "error-callback": () => {
            if (cancelled) return;
            setStatus("error");
            setErrorText("Verification failed. Please retry.");
            onTokenChange?.("");
          },
          "expired-callback": () => {
            if (cancelled) return;
            setStatus("error");
            setErrorText("Verification expired. Please retry.");
            onTokenChange?.("");
          }
        });
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
          setErrorText("Could not load security check.");
          onTokenChange?.("");
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [onTokenChange, resetSignal]);

  const handleRetry = () => {
    if (widgetIdRef.current !== null && window.turnstile) {
      setStatus("verifying");
      setErrorText("");
      onTokenChange?.("");
      window.turnstile.reset(widgetIdRef.current);
    }
  };

  if (!TURNSTILE_SITE_KEY) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-400">
        <ShieldCheck size={15} className="shrink-0 text-slate-500" />
        <span>
          Turnstile CAPTCHA ready (add{" "}
          <code className="text-cyan-300">VITE_TURNSTILE_SITE_KEY</code> to{" "}
          <code>client/.env</code>).
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
      <div ref={containerRef} className="min-h-[65px] w-full overflow-hidden" />

      <div className="flex items-center justify-between text-xs">
        {status === "verifying" && (
          <span className="inline-flex items-center gap-1.5 text-cyan-300">
            <Loader2 size={14} className="animate-spin" />
            Verifying...
          </span>
        )}
        {status === "success" && (
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <CheckCircle2 size={14} />
            Security check passed
          </span>
        )}
        {status === "error" && (
          <div className="flex w-full items-center justify-between gap-2 text-rose-300">
            <span className="inline-flex items-center gap-1.5">
              <AlertCircle size={14} />
              {errorText}
            </span>
            <button
              type="button"
              onClick={handleRetry}
              className="rounded-lg border border-rose-500/40 px-2.5 py-1 text-[11px] font-semibold hover:bg-rose-500/10"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
