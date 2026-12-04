import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BrainCircuit,
  CarFront,
  Check,
  ChevronRight,
  CircleDot,
  Cpu,
  Gauge,
  MapPin,
  QrCode,
  Radio,
  Route,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Waves,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
import { request } from "../api";

const features = [
  [
    Radio,
    "Real-time parking",
    "Live occupancy signals from connected sensors.",
  ],
  [ScanLine, "QR verification", "A secure, frictionless arrival experience."],
  [
    BrainCircuit,
    "Demand intelligence",
    "Make decisions with data-backed forecasts.",
  ],
  [Zap, "Dynamic pricing", "Transparent pricing that responds to demand."],
  [ShieldCheck, "Trusted operations", "Alerts and device health in one view."],
  [Gauge, "Parking analytics", "Spot patterns across every connected floor."],
];
const steps = [
  ["01", "Discover parking", "See live availability before you leave.", MapPin],
  [
    "02",
    "Reserve your slot",
    "Choose a space that fits your vehicle.",
    CarFront,
  ],
  ["03", "Scan your pass", "Verify your booking at the entrance.", QrCode],
  ["04", "Park and go", "Your bay is ready when you arrive.", Route],
];
const DEMO_FORECAST = [
  { label: "09", predicted: 34 },
  { label: "10", predicted: 42 },
  { label: "11", predicted: 58 },
  { label: "12", predicted: 76 },
  { label: "13", predicted: 82 },
  { label: "14", predicted: 67 },
  { label: "15", predicted: 49 },
];

function MiniMap({ slots = [] }) {
  const shown = slots.slice(0, 12);
  return (
    <div className="parking-grid" aria-label="Live parking space visualization">
      {shown.length
        ? shown.map((slot) => {
            const status = slot.status || slot.current_status || "offline";
            return (
              <div
                key={slot.slot_id}
                className={`parking-slot slot-${status}`}
                title={`${slot.slot_id}: ${status}`}
              >
                <span>{slot.slot_id}</span>
                <i />
              </div>
            );
          })
        : Array.from({ length: 12 }, (_, index) => (
            <div key={index} className="parking-slot slot-offline">
              <span>—</span>
              <i />
            </div>
          ))}
    </div>
  );
}

export default function Home() {
  const [summary, setSummary] = useState(null);
  const [slots, setSlots] = useState([]);
  const [forecast, setForecast] = useState(null);
  const [error, setError] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [activeForecast, setActiveForecast] = useState(3);
  useEffect(() => {
    Promise.all([
      request("/slots/summary"),
      request("/slots"),
      request("/ml/occupancy-prediction"),
    ])
      .then(([summaryData, slotsData, forecastData]) => {
        setSummary(summaryData);
        setSlots(slotsData);
        setForecast(forecastData);
      })
      .catch(() => setError(true));
  }, []);
  const overall = summary?.overall;
  const occupancy = overall?.total
    ? Math.round((overall.occupied / overall.total) * 100)
    : null;
  const availability = overall?.available ?? null;
  const liveChart = useMemo(
    () => forecast?.actualVsPredicted?.slice(-7) || [],
    [forecast],
  );
  const hasLiveForecast = Boolean(forecast?.sufficientData && liveChart.length);
  const chart =
    hasLiveForecast && !demoMode
      ? liveChart.map((point) => ({
          label: new Date(point.timestamp)
            .getHours()
            .toString()
            .padStart(2, "0"),
          predicted: point.predicted,
        }))
      : DEMO_FORECAST;
  const selectedForecast = chart[activeForecast] || chart[0];
  return (
    <main className="landing-shell overflow-hidden text-slate-100">
      <div className="hero-orb hero-orb-one" />
      <div className="hero-orb hero-orb-two" />
      <nav className="landing-nav mx-auto flex max-w-7xl items-center justify-between px-5 py-5 lg:px-8">
        <Link to="/" className="brand-mark">
          <span>
            <Gauge size={19} />
          </span>{" "}
          PARK<span>NOVA</span>
        </Link>
        <div className="hidden items-center gap-8 text-sm text-slate-400 md:flex">
          <a href="#live">Live availability</a>
          <a href="#platform">Platform</a>
          <a href="#intelligence">Intelligence</a>
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
          <Link
            to="/admin-login"
            className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:border-amber-400"
          >
            Admin Login
          </Link>
          <Link to="/login" className="nav-login">
            Log in
          </Link>
          <Link to="/register" className="button-primary">
            Get started <ArrowRight size={15} />
          </Link>
        </div>
      </nav>
      <section className="relative mx-auto grid max-w-7xl gap-14 px-5 pb-24 pt-16 lg:grid-cols-[1.02fr_.98fr] lg:px-8 lg:pb-32 lg:pt-24">
        <div className="relative z-10 self-center">
          <p className="signal-pill">
            <span /> Live urban mobility infrastructure
          </p>
          <h1 className="hero-title mt-7">
            Parking smarter.
            <br />
            <em>Moving faster.</em>
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-8 text-slate-400">
            ParkNova connects live sensor data, intelligent reservations, and
            demand insights to remove the guesswork from every arrival.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link to="/register" className="button-primary button-large">
              Find parking <ArrowRight size={18} />
            </Link>
            <a href="#platform" className="button-secondary button-large">
              Explore platform <ChevronRight size={18} />
            </a>
          </div>
          <div className="mt-12 flex flex-wrap gap-x-9 gap-y-4 text-sm">
            {["Sensor-powered", "Reservation ready", "Live insights"].map(
              (t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-2 text-slate-300"
                >
                  <Check size={16} className="text-cyan-300" /> {t}
                </span>
              ),
            )}
          </div>
        </div>
        <div className="hero-visual relative min-h-[430px] lg:min-h-[510px]">
          <div className="visual-grid" />
          <div className="visual-ring ring-one" />
          <div className="visual-ring ring-two" />
          <div className="command-card">
            <div className="flex items-center justify-between">
              <p className="eyebrow text-cyan-200">PARKNOVA LIVE</p>
              <span className="live-dot" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-white">
              Lovely Professional University
            </p>
            <div className="mt-6">
              <MiniMap slots={slots} />
            </div>
            <div className="mt-5 flex items-end justify-between">
              <div>
                <p className="text-xs text-slate-400">Available now</p>
                <p className="text-3xl font-bold text-white">
                  {availability ?? "—"}
                  <span className="ml-1 text-sm font-medium text-slate-500">
                    spaces
                  </span>
                </p>
              </div>
              <Link
                to="/register"
                className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-950"
              >
                View map
              </Link>
            </div>
          </div>
          <div className="float-card float-card-top">
            <span className="icon-box">
              <Waves size={17} />
            </span>
            <div>
              <p className="text-xs text-slate-400">System status</p>
              <p className="font-semibold text-emerald-300">All systems live</p>
            </div>
          </div>
          <div className="float-card float-card-bottom">
            <span className="icon-box violet">
              <BrainCircuit size={17} />
            </span>
            <div>
              <p className="text-xs text-slate-400">AI forecast</p>
              <p className="font-semibold text-white">
                {forecast?.sufficientData
                  ? `${forecast.predicted_1_hour}% demand in 1h`
                  : "Learning local demand"}
              </p>
            </div>
          </div>
        </div>
      </section>
      <section
        id="live"
        className="relative border-y border-white/5 bg-white/[.025] py-20"
      >
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="section-kicker">LIVE PARKING AVAILABILITY</p>
              <h2 className="section-title">Know before you go.</h2>
            </div>
            <Link
              to="/register"
              className="text-sm font-semibold text-cyan-300"
            >
              Explore live map <ArrowRight className="inline" size={15} />
            </Link>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            <article className="availability-card availability-card-main">
              <p className="eyebrow">NETWORK AVAILABILITY</p>
              <p className="mt-5 text-5xl font-bold">{availability ?? "—"}</p>
              <p className="mt-2 text-sm text-slate-400">
                spaces currently available
              </p>
              <div className="mt-7 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-cyan-300"
                  style={{
                    width: occupancy === null ? "0%" : `${100 - occupancy}%`,
                  }}
                />
              </div>
            </article>
            <article className="availability-card">
              <p className="eyebrow">CURRENT OCCUPANCY</p>
              <p className="mt-5 text-5xl font-bold text-cyan-300">
                {occupancy === null ? "—" : `${occupancy}%`}
              </p>
              <p className="mt-2 text-sm text-slate-400">
                based on live slot signals
              </p>
              <span className="mt-7 inline-flex items-center gap-2 text-xs text-slate-300">
                <CircleDot size={14} className="text-cyan-300" /> Refreshes in
                real time
              </span>
            </article>
            <article className="availability-card">
              <p className="eyebrow">PARKING STATUS</p>
              <div className="mt-5 flex gap-2">
                <span className="status-key available" /> Available{" "}
                <span className="ml-3 status-key occupied" /> Occupied
              </div>
              <div className="mt-7">
                <MiniMap slots={slots.slice(0, 6)} />
              </div>
            </article>
          </div>
          {error && (
            <p className="mt-4 text-sm text-slate-500">
              Live availability will appear when the ParkNova service is
              connected.
            </p>
          )}
        </div>
      </section>
      <section id="platform" className="mx-auto max-w-7xl px-5 py-24 lg:px-8">
        <div className="max-w-2xl">
          <p className="section-kicker">A CALMER WAY TO ARRIVE</p>
          <h2 className="section-title">
            A parking journey designed around you.
          </h2>
        </div>
        <div className="workflow mt-14 grid gap-5 md:grid-cols-4">
          {steps.map(([number, title, description, Icon]) => (
            <article key={number} className="workflow-step">
              <span className="step-number">{number}</span>
              <div className="step-icon">
                <Icon size={21} />
              </div>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section id="intelligence" className="intelligence-section py-24">
        <div className="mx-auto grid max-w-7xl gap-14 px-5 lg:grid-cols-2 lg:px-8">
          <div>
            <p className="section-kicker">PREDICTIVE BY DESIGN</p>
            <h2 className="section-title">
              Intelligence that keeps cities in motion.
            </h2>
            <p className="mt-6 max-w-lg leading-7 text-slate-400">
              ParkNova turns historical and real-time parking signals into
              clear, actionable decisions for drivers and operators.
            </p>
            <div className="mt-9 space-y-4">
              {[
                [
                  "Forecast demand",
                  "Anticipate high-pressure windows before they begin.",
                ],
                [
                  "Optimize operations",
                  "Understand occupancy across every connected location.",
                ],
                [
                  "Protect the journey",
                  "Spot hardware and parking anomalies sooner.",
                ],
              ].map(([title, text]) => (
                <div key={title} className="insight-line">
                  <Sparkles size={17} />
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="forecast-panel">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow">OCCUPANCY OUTLOOK</p>
                <p className="mt-2 text-xl font-semibold">Demand signal</p>
              </div>
              <button
                type="button"
                onClick={() => setDemoMode((current) => !current)}
                className="forecast-mode"
              >
                {hasLiveForecast && !demoMode
                  ? "Live model"
                  : "Sample scenario"}
              </button>
            </div>
            <div className="mt-4 flex items-center justify-between text-xs">
              <span
                className={
                  hasLiveForecast && !demoMode
                    ? "text-emerald-300"
                    : "text-violet-200"
                }
              >
                {hasLiveForecast && !demoMode
                  ? "● Live prediction API"
                  : "✦ Interactive demo data"}
              </span>
              <span className="text-slate-500">Select a time bar</span>
            </div>
            <div className="chart-area mt-6">
              {chart.map((point, i) => (
                <button
                  type="button"
                  aria-label={`Show ${point.label}:00 forecast`}
                  onClick={() => setActiveForecast(i)}
                  key={`${point.label}-${i}`}
                  className={`chart-column ${activeForecast === i ? "is-active" : ""}`}
                >
                  <div
                    className="chart-bar"
                    style={{ height: `${Math.max(15, point.predicted)}%` }}
                  />
                  <span>{point.label}</span>
                </button>
              ))}
            </div>
            <p className="mt-4 text-center text-xs text-slate-400">
              <strong className="text-white">
                {selectedForecast?.predicted}%
              </strong>{" "}
              expected occupancy at {selectedForecast?.label}:00
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="stat-chip">
                <span>
                  {hasLiveForecast && !demoMode ? "Now" : "Scenario now"}
                </span>
                <strong>
                  {hasLiveForecast && !demoMode
                    ? forecast?.current_occupancy
                    : DEMO_FORECAST[0].predicted}
                  %
                </strong>
              </div>
              <div className="stat-chip">
                <span>Selected hour</span>
                <strong>{selectedForecast?.predicted ?? "—"}%</strong>
              </div>
            </div>
            {!hasLiveForecast && !demoMode && (
              <p className="mt-4 text-center text-xs text-slate-500">
                Using sample data until enough live history is available.
              </p>
            )}
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-24 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="section-kicker">ONE CONNECTED PLATFORM</p>
            <h2 className="section-title">
              Everything parking needs,
              <br />
              in one clear view.
            </h2>
          </div>
          <Cpu className="mb-2 text-cyan-300" size={34} />
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(([Icon, title, description]) => (
            <article key={title} className="feature-card">
              <span className="feature-icon">
                <Icon size={21} />
              </span>
              <h3>{title}</h3>
              <p>{description}</p>
              <ChevronRight className="mt-7 text-slate-600" size={18} />
            </article>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 pb-24 lg:px-8">
        <div className="cta-panel">
          <div>
            <p className="section-kicker">READY WHEN YOU ARE</p>
            <h2>
              Find your space.
              <br />
              <em>Own your arrival.</em>
            </h2>
            <p>
              Open ParkNova to reserve your next parking space with confidence.
            </p>
          </div>
          <Link to="/register" className="button-light">
            Find parking <ArrowRight size={18} />
          </Link>
        </div>
      </section>
      <footer className="border-t border-white/5 px-5 py-9 text-sm text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 sm:flex-row">
          <span className="brand-mark text-base">
            <span>
              <Gauge size={15} />
            </span>{" "}
            PARK<span>NOVA</span>
          </span>
          <span>© 2026 ParkNova. Intelligent urban mobility.</span>
        </div>
      </footer>
    </main>
  );
}
