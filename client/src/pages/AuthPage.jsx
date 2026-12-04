import { ArrowLeft, Gauge, LockKeyhole } from "lucide-react";
import { useCallback, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { request } from "../api";
import { useAuth } from "../auth/AuthContext";
import Field from "../components/Field";
import TurnstileWidget, { TURNSTILE_SITE_KEY } from "../components/TurnstileWidget";

export default function AuthPage({ mode }) {
  const isRegister = mode === "register";
  const isAdminLogin = mode === "admin";
  const navigate = useNavigate();
  const location = useLocation();
  const { authenticate } = useAuth();

  const [form, setForm] = useState({
    name: "",
    email: "",
    vehicleNumber: "",
    password: "",
    confirmPassword: ""
  });
  const [remember, setRemember] = useState(true);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleTurnstileToken = useCallback((token) => {
    setTurnstileToken(token);
  }, []);

  const updateField = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (isRegister && form.password !== form.confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError("Please wait for security verification to complete");
      return;
    }

    setSubmitting(true);
    try {
      const payload = isRegister
        ? {
            name: form.name,
            email: form.email,
            vehicleNumber: form.vehicleNumber,
            password: form.password,
            turnstileToken
          }
        : {
            email: form.email,
            password: form.password,
            turnstileToken
          };

      const result = await request(
        `/auth/${isRegister ? "register" : "login"}`,
        {
          method: "POST",
          body: JSON.stringify(payload)
        }
      );

      authenticate(result, isRegister ? true : remember);
      const defaultTarget =
        result.user?.role === "admin" ? "/admin" : "/dashboard";
      navigate(location.state?.from || defaultTarget, { replace: true });
    } catch (err) {
      setError(err.message);
      setCaptchaReset((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen bg-[#07111f] text-slate-100">
      <div className="hidden w-2/5 flex-col justify-between bg-cyan-950/30 p-10 lg:flex">
        <Link to="/" className="flex items-center gap-2 text-xl font-bold">
          <span className="rounded-lg bg-cyan-400 p-2 text-slate-950">
            <Gauge size={20} />
          </span>
          PARK<span className="text-cyan-300">NOVA</span>
        </Link>

        <div>
          <p className="eyebrow text-cyan-300">Your smarter commute starts here</p>
          <h1 className="mt-4 text-5xl font-bold leading-tight text-white">
            {isRegister
              ? "Reserve with certainty."
              : "Welcome back to smarter parking."}
          </h1>
          <p className="mt-5 max-w-md leading-7 text-slate-400">
            Access live availability, predictive demand insights, and a calmer
            way to arrive.
          </p>
        </div>

        <p className="text-sm text-slate-500">
          Secure access · Real-time intelligence · Built for cities
        </p>
      </div>

      <div className="flex w-full flex-col p-5 lg:w-3/5 lg:p-12">
        <Link
          to="/"
          className="mb-10 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"
        >
          <ArrowLeft size={16} /> Back to home
        </Link>

        <div className="m-auto w-full max-w-md">
          <div className="mb-8">
            <div className="mb-5 inline-flex rounded-xl bg-cyan-400/10 p-3 text-cyan-300">
              <LockKeyhole size={22} />
            </div>
            <h2 className="text-3xl font-bold text-white">
              {isRegister
                ? "Create your account"
                : isAdminLogin
                  ? "Administrator Sign In"
                  : "Sign in to ParkNova"}
            </h2>
            <p className="mt-2 text-slate-400">
              {isRegister
                ? "Start reserving smarter today."
                : isAdminLogin
                  ? "Access the SmartPark Admin Operations Dashboard."
                  : "Your live parking command center awaits."}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <>
                <Field
                  label="Full name"
                  required
                  value={form.name}
                  onChange={updateField("name")}
                  placeholder="Alex Morgan"
                />
                <Field
                  label="Vehicle number"
                  value={form.vehicleNumber}
                  onChange={updateField("vehicleNumber")}
                  placeholder="KA 01 AB 1234"
                />
              </>
            )}

            <Field
              label="Email address"
              required
              type="email"
              value={form.email}
              onChange={updateField("email")}
              placeholder="you@example.com"
            />

            <Field
              label="Password"
              required
              type="password"
              minLength="8"
              value={form.password}
              onChange={updateField("password")}
              placeholder="At least 8 characters"
            />

            {isRegister && (
              <Field
                label="Confirm password"
                required
                type="password"
                value={form.confirmPassword}
                onChange={updateField("confirmPassword")}
                placeholder="Repeat your password"
              />
            )}

            {!isRegister && (
              <label className="flex items-center gap-2 pt-1 text-sm text-slate-400">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(event) => setRemember(event.target.checked)}
                  className="accent-cyan-400"
                />
                Remember me
              </label>
            )}

            <TurnstileWidget
              onTokenChange={handleTurnstileToken}
              resetSignal={captchaReset}
            />

            <button
              disabled={submitting || (Boolean(TURNSTILE_SITE_KEY) && !turnstileToken)}
              className="mt-2 w-full rounded-xl bg-cyan-400 px-4 py-3.5 font-bold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? "Please wait..."
                : isRegister
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          <p className="mt-7 text-center text-sm text-slate-400">
            {isRegister ? "Already have an account?" : "New to ParkNova?"}{" "}
            <Link
              to={isRegister ? "/login" : "/register"}
              className="font-semibold text-cyan-300 hover:text-cyan-200"
            >
              {isRegister ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
