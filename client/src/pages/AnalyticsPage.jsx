import { ArrowLeft, BrainCircuit, CalendarClock, ChevronDown, Clock, Compass, Download, FileText, RefreshCw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../api";
import DemandHeatmapSection from "../components/DemandHeatmapSection";
import ParkingHistorySection from "../components/ParkingHistorySection";
import { FLOORS } from "../constants/parking";
import { downloadCsv, generateModelPerformancePdf, generatePredictionPdf } from "../utils/reportGenerator";

function heatColor(pct) {
  if (pct === null || pct === undefined) return "bg-slate-900 text-slate-500";
  if (pct >= 80) return "bg-rose-500/70 text-white";
  if (pct >= 55) return "bg-amber-500/60 text-slate-950";
  if (pct >= 30) return "bg-cyan-500/40 text-cyan-100";
  return "bg-emerald-500/30 text-emerald-200";
}

function congestionLabel(pct) {
  if (pct >= 85) return { text: "Very High", cls: "text-rose-400" };
  if (pct >= 60) return { text: "High", cls: "text-amber-400" };
  if (pct >= 30) return { text: "Moderate", cls: "text-cyan-300" };
  return { text: "Low", cls: "text-emerald-400" };
}

function ForecastBarChart({ points, capacity, mode }) {
  const w = 900;
  const h = 270;
  const padL = 50;
  const padR = 40;
  const padT = 28;
  const padB = 46;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const maxVal = mode === "slots" ? Math.max(1, capacity) : 100;
  const barW = 90;

  return (
    <div className="mt-4 w-full min-w-0">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[280px] w-full rounded-xl border border-slate-800 bg-slate-950/70">
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const val = Math.round(maxVal * frac);
          const y = padT + innerH - frac * innerH;
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#1e293b" strokeDasharray="4 4" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="11">
                {mode === "slots" ? val : `${val}%`}
              </text>
            </g>
          );
        })}
        {points.map((p, i) => {
          const cx = padL + ((i + 0.5) * innerW) / points.length;
          const rawVal = mode === "slots" ? p.unocc : p.pct;
          const isAvail = p.supported && rawVal !== null && rawVal !== undefined;
          const barH = isAvail ? (Math.min(maxVal, Math.max(0, rawVal)) / maxVal) * innerH : 0;
          const y = padT + innerH - barH;
          return (
            <g key={p.label}>
              {isAvail ? (
                <rect x={cx - barW / 2} y={y} width={barW} height={barH} rx="6" fill={p.color} fillOpacity="0.85">
                  <title>{`${p.label} (${p.time})\nOccupied: ${p.occ} | Unoccupied: ${p.unocc}\nOccupancy: ${p.pct}% (${p.demand})`}</title>
                </rect>
              ) : (
                <text x={cx} y={padT + innerH - 12} textAnchor="middle" fill="#64748b" fontSize="12" fontWeight="600">N/A</text>
              )}
              {isAvail && (
                <text x={cx} y={y - 8} textAnchor="middle" fill="#f1f5f9" fontSize="12" fontWeight="700">
                  {mode === "slots" ? `${p.unocc} slots` : `${p.pct}%`}
                </text>
              )}
              <text x={cx} y={h - 20} textAnchor="middle" fill="#cbd5e1" fontSize="11" fontWeight="600">{p.label}</text>
              <text x={cx} y={h - 5} textAnchor="middle" fill="#64748b" fontSize="10">{p.time}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function AnalyticsPage() {
  const [floor, setFloor] = useState("");
  const [data, setData] = useState(null);
  const [heatmap, setHeatmap] = useState(null);
  const [predHeatmap, setPredHeatmap] = useState(null);
  const [heatmapView, setHeatmapView] = useState("birmingham");
  const [selectedCell, setSelectedCell] = useState(null);
  const [arrivalHorizon, setArrivalHorizon] = useState("now");
  const [arrDate, setArrDate] = useState("2026-12-06");
  const [arrTime, setArrTime] = useState("14:00");
  const [depDate, setDepDate] = useState("2026-12-06");
  const [depTime, setDepTime] = useState("16:00");
  const [vehicleType, setVehicleType] = useState("car");
  const [isEV, setIsEV] = useState(false);
  const [futureResult, setFutureResult] = useState(null);
  const [futureLoading, setFutureLoading] = useState(false);
  const [futureError, setFutureError] = useState("");
  const [chartMode, setChartMode] = useState("slots");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showModelPerf, setShowModelPerf] = useState(false);

  const loadData = useCallback(async (selectedFloor, isCancelled = () => false) => {
    setLoading(true);
    setError("");
    const query = selectedFloor ? `?floor=${encodeURIComponent(selectedFloor)}` : "";
    try {
      const [forecastData, heatmapData, predHmData] = await Promise.all([
        request(`/ml/occupancy-prediction${query}`),
        request("/ml/heatmap"),
        request(`/ml/predicted-heatmap?date=${encodeURIComponent(arrDate)}${selectedFloor ? `&floor=${encodeURIComponent(selectedFloor)}` : ""}`),
      ]);
      if (!isCancelled()) {
        setData(forecastData);
        setHeatmap(heatmapData);
        setPredHeatmap(predHmData);
      }
    } catch (err) {
      if (!isCancelled()) setError(err.message || "ML Service Offline");
    } finally {
      if (!isCancelled()) setLoading(false);
    }
  }, []);

  const checkFutureAvailability = async () => {
    setFutureLoading(true);
    setFutureError("");
    try {
      const res = await request("/ml/predict-future", {
        method: "POST",
        body: JSON.stringify({
          arrivalTimestamp: `${arrDate}T${arrTime}:00+05:30`,
          departureTimestamp: `${depDate}T${depTime}:00+05:30`,
          floor: floor || null,
          vehicleType,
          isEV,
        }),
      });
      setFutureResult(res);
    } catch (err) {
      setFutureError(err.message || "Failed to check future availability.");
    } finally {
      setFutureLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    loadData(floor, () => cancelled);
    const interval = setInterval(() => loadData(floor, () => cancelled), 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [floor, loadData]);

  const pred = data?.prediction;
  const f30 = pred?.forecasts?.["30min"];
  const f60 = pred?.forecasts?.["60min"];
  const live = data?.liveStatus;
  const floorStats = data?.floorStats || [];

  const recommendedFloor = [...floorStats]
    .filter((f) => f.currentlyBookableSlots > 0)
    .sort((a, b) => b.currentlyBookableSlots - a.currentlyBookableSlots)[0];

  const journeyInfo =
    arrivalHorizon === "now"
      ? { label: "Right now", time: data?.timestamp?.slice(11, 16), pct: pred?.current_occupancy_pct, unocc: pred?.current_unoccupied_slots }
      : arrivalHorizon === "30min"
      ? { label: "After 30 minutes", time: f30?.forecast_timestamp?.slice(11, 16), pct: f30?.predicted_occupancy_pct, unocc: f30?.estimated_unoccupied_slots }
      : { label: "After 60 minutes", time: f60?.forecast_timestamp?.slice(11, 16), pct: f60?.predicted_occupancy_pct, unocc: f60?.estimated_unoccupied_slots };

  const activeHeatmap = heatmapView === "predicted" ? predHeatmap : heatmap;
  const activeSummary = heatmapView === "predicted" ? predHeatmap?.summary : data?.peakHours;
  const selectedArrHour = Number(arrTime.split(":")[0]);
  const selectedArrDay = new Date(`${arrDate}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });
  const metrics = data?.modelInfo?.evaluation_metrics || [];
  const rf30 = metrics.find((m) => m.horizon === "30min" && m.split === "test" && m.model.includes("RandomForest"));
  const rf60 = metrics.find((m) => m.horizon === "60min" && m.split === "test" && m.model.includes("RandomForest"));
  const rfMeta30 = data?.modelInfo?.metadata?.models?.["30min"]?.rf_params;

  return (
    <main className="min-h-screen bg-[#07111f] px-5 py-7 text-slate-100 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link to="/dashboard" className="mb-2 inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:text-cyan-200">
              <ArrowLeft size={14} /> Back to live dashboard
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-bold text-white">AI Predictions &amp; Demand Heatmap</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-white outline-none focus:border-cyan-400"
            >
              <option value="">All floors</option>
              {FLOORS.map((f) => (<option key={f.id} value={f.id}>{f.label}</option>))}
            </select>
            <button
              onClick={() => loadData(floor)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-sm font-medium text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
          </div>
        </header>

        {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">{error}</div>}

        {loading && !data ? (
          <p className="py-12 text-center text-slate-400">Running ML evaluation and loading demand heatmap...</p>
        ) : (
          <>
            {pred && (() => {
              const isHourSupported = (iso) => {
                if (!iso) return false;
                const h = Number(iso.slice(11, 13));
                return h >= 7 && h <= 16;
              };
              const curSupported = isHourSupported(data.timestamp);
              const s30 = curSupported && isHourSupported(f30?.forecast_timestamp);
              const s60 = curSupported && isHourSupported(f60?.forecast_timestamp);
              const cap = live?.operationalSlots || 108;
              const unoccPct = Number((100 - pred.current_occupancy_pct).toFixed(1));

              const insights = [];
              if (pred.current_occupancy_pct < 30) insights.push("Parking demand is currently low.");
              else if (pred.current_occupancy_pct >= 80) insights.push("Parking is currently nearly full; advance reservation is recommended.");
              if (s30 && f30.estimated_unoccupied_slots > pred.current_unoccupied_slots) insights.push("More parking slots are expected to become free over the next 30 minutes.");
              if (s60 && f60.predicted_occupancy_pct > pred.current_occupancy_pct + 3) insights.push("Parking demand is expected to increase over the next 60 minutes.");
              if (!s30 || !s60) insights.push("One or more future horizons fall outside supported observation hours (07:00–16:59).");

              return (
                <section className="card p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
                        <BrainCircuit size={18} className="text-cyan-400" /> Parking Availability Forecast
                      </h2>
                      <p className="text-xs text-slate-400">
                        Check current and expected parking availability for the next 60 minutes. · {data.floor} ({cap} operational slots)
                      </p>
                    </div>
                    <span className="text-xs text-slate-400">
                      Updated {data.timestamp?.slice(0, 16).replace("T", " ")} IST
                    </span>
                  </div>

                  {/* 4 KPI Cards */}
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                      <p className="text-xs text-slate-400">Currently Unoccupied Slots</p>
                      <p className="mt-1 text-2xl font-bold text-emerald-400">{pred.current_unoccupied_slots} / {cap}</p>
                      <p className="mt-1 text-xs text-slate-400">{unoccPct}% free · Bookable: {live?.currentlyBookableSlots} · Reserved: {live?.reservedSlots}</p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                      <p className="text-xs text-slate-400">Currently Occupied Slots</p>
                      <p className="mt-1 text-2xl font-bold text-rose-400">{live?.occupiedSlots} / {cap}</p>
                      <p className="mt-1 text-xs text-slate-400">{pred.current_occupancy_pct}% occupied</p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                      <p className="text-xs text-slate-400">Expected Unoccupied (+30 min)</p>
                      {s30 ? (
                        <>
                          <p className="mt-1 text-2xl font-bold text-cyan-400">{f30?.estimated_unoccupied_slots} / {cap}</p>
                          <p className="mt-1 text-xs text-slate-400">{f30?.predicted_occupancy_pct}% occupied at {f30?.forecast_timestamp?.slice(11, 16)}</p>
                        </>
                      ) : (
                        <>
                          <p className="mt-1 text-xl font-bold text-slate-500">Unavailable</p>
                          <p className="mt-1 text-[11px] text-amber-300">Outside 07:00–16:59</p>
                        </>
                      )}
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                      <p className="text-xs text-slate-400">Expected Unoccupied (+60 min)</p>
                      {s60 ? (
                        <>
                          <p className="mt-1 text-2xl font-bold text-amber-400">{f60?.estimated_unoccupied_slots} / {cap}</p>
                          <p className="mt-1 text-xs text-slate-400">{f60?.predicted_occupancy_pct}% occupied at {f60?.forecast_timestamp?.slice(11, 16)}</p>
                        </>
                      ) : (
                        <>
                          <p className="mt-1 text-xl font-bold text-slate-500">Unavailable</p>
                          <p className="mt-1 text-[11px] text-amber-300">Outside 07:00–16:59</p>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Horizontal Segmented Progress Bar */}
                  <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
                      <div className="bg-emerald-500" style={{ width: `${unoccPct}%` }} title={`Unoccupied: ${pred.current_unoccupied_slots} (${unoccPct}%)`} />
                      <div className="bg-rose-500" style={{ width: `${pred.current_occupancy_pct}%` }} title={`Occupied: ${live?.occupiedSlots} (${pred.current_occupancy_pct}%)`} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-300">
                      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Unoccupied: {pred.current_unoccupied_slots} ({unoccPct}%)</span>
                      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Occupied: {live?.occupiedSlots} ({pred.current_occupancy_pct}%)</span>
                    </div>
                  </div>

                  {/* Chart Mode Toggle */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300">
                      {chartMode === "slots" ? "Estimated Unoccupied Slots" : "Predicted Occupancy Percentage"}
                    </span>
                    <div className="flex gap-1.5">
                      <button onClick={() => setChartMode("slots")} className={`rounded-lg px-3 py-1 text-xs font-medium ${chartMode === "slots" ? "bg-cyan-400 text-slate-950" : "bg-slate-900 text-slate-300"}`}>
                        Available Slots Forecast
                      </button>
                      <button onClick={() => setChartMode("pct")} className={`rounded-lg px-3 py-1 text-xs font-medium ${chartMode === "pct" ? "bg-cyan-400 text-slate-950" : "bg-slate-900 text-slate-300"}`}>
                        Occupancy Percentage Forecast
                      </button>
                    </div>
                  </div>

                  <ForecastBarChart
                    capacity={cap}
                    mode={chartMode}
                    points={[
                      { label: "Right Now", time: data.timestamp?.slice(11, 16) || "", unocc: pred.current_unoccupied_slots, occ: live?.occupiedSlots, pct: pred.current_occupancy_pct, demand: congestionLabel(pred.current_occupancy_pct).text, supported: true, color: "#34d399" },
                      { label: "After 30 Minutes", time: f30?.forecast_timestamp?.slice(11, 16) || "", unocc: f30?.estimated_unoccupied_slots, occ: f30?.estimated_occupied_slots, pct: f30?.predicted_occupancy_pct, demand: congestionLabel(f30?.predicted_occupancy_pct || 0).text, supported: s30, color: "#22d3ee" },
                      { label: "After 60 Minutes", time: f60?.forecast_timestamp?.slice(11, 16) || "", unocc: f60?.estimated_unoccupied_slots, occ: f60?.estimated_occupied_slots, pct: f60?.predicted_occupancy_pct, demand: congestionLabel(f60?.predicted_occupancy_pct || 0).text, supported: s60, color: "#fbbf24" },
                    ]}
                  />

                  {/* Dynamic Parking Insights */}
                  {insights.length > 0 && (
                    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-300">
                      <strong className="text-cyan-300">Parking Insights:</strong> {insights.join(" ")}
                    </div>
                  )}
                </section>
              );
            })()}

            {/* AI Future Parking Availability (Driver-Facing) */}
            <section className="card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
                  <CalendarClock size={18} className="text-cyan-400" /> AI Future Parking Availability
                </h2>
                <span className="text-xs text-slate-400">Plan ahead &amp; check advance booking eligibility</span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Arrival Date</label>
                  <input type="date" value={arrDate} onChange={(e) => setArrDate(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Arrival Time</label>
                  <input type="time" value={arrTime} onChange={(e) => setArrTime(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Departure Date</label>
                  <input type="date" value={depDate} onChange={(e) => setDepDate(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Departure Time</label>
                  <input type="time" value={depTime} onChange={(e) => setDepTime(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Vehicle</label>
                  <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
                    <option value="car">Car</option>
                    <option value="motorcycle">Motorcycle</option>
                    <option value="van">Van</option>
                  </select>
                </div>
                <div className="flex flex-col justify-end gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input type="checkbox" checked={isEV} onChange={(e) => setIsEV(e.target.checked)} className="accent-cyan-400" />
                    EV Charging
                  </label>
                  <button
                    onClick={checkFutureAvailability}
                    disabled={futureLoading}
                    className="rounded-lg bg-cyan-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
                  >
                    {futureLoading ? "Checking..." : "Check Future Availability"}
                  </button>
                </div>
              </div>

              {futureError && <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{futureError}</div>}

              {futureResult && (
                <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                  {!futureResult.mlForecast.forecast_supported ? (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                      {futureResult.mlForecast.limitations}
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                        <p className="text-xs text-slate-400">Expected Occupancy</p>
                        <p className="text-xl font-bold text-cyan-300">{futureResult.mlForecast.predicted_occupancy_pct}%</p>
                        <p className="text-[11px] text-slate-400">Demand: {futureResult.mlForecast.expected_demand_level}</p>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                        <p className="text-xs text-slate-400">Est. Unoccupied (ML)</p>
                        <p className="text-xl font-bold text-amber-300">{futureResult.mlForecast.estimated_unoccupied_slots} / {futureResult.totalCapacity}</p>
                        <p className="text-[11px] text-slate-400">Est. occupied: {futureResult.mlForecast.estimated_occupied_slots}</p>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                        <p className="text-xs text-slate-400">Currently Reservable</p>
                        <p className="text-xl font-bold text-emerald-400">{futureResult.reservationEligibility.reservableSlotsCount}</p>
                        <p className="text-[11px] text-slate-400">Recommended: {futureResult.reservationEligibility.recommendedFloor || "N/A"}</p>
                      </div>
                      <div className="flex flex-col justify-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                        <Link to="/dashboard" className="w-full rounded-lg bg-emerald-500 py-2 text-center text-xs font-bold text-slate-950 hover:bg-emerald-400">
                          Reserve Parking
                        </Link>
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => generatePredictionPdf({ futureResult, vehicleType, isEV })}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/10 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                          >
                            <FileText size={12} /> PDF
                          </button>
                          <button
                            onClick={() =>
                              downloadCsv(
                                "parknova_future_prediction.csv",
                                ["Arrival", "Departure", "Floor", "PredictedOccupancyPct", "EstUnoccupied", "ReservableSlots"],
                                [[
                                  futureResult.arrivalTimestamp,
                                  futureResult.departureTimestamp,
                                  futureResult.floor,
                                  futureResult.mlForecast.predicted_occupancy_pct,
                                  futureResult.mlForecast.estimated_unoccupied_slots,
                                  futureResult.reservationEligibility.reservableSlotsCount,
                                ]]
                              )
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 py-1.5 text-[11px] font-medium text-slate-200 hover:border-cyan-400"
                          >
                            <Download size={12} /> CSV
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Smart Parking Finder + AI Recommendation + Journey Planner */}
            <div className="grid gap-6 lg:grid-cols-3">
              <section className="card p-5 lg:col-span-2">
                <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white">
                  <Compass size={17} className="text-cyan-400" /> Smart Parking Finder
                </h2>
                <div className="grid gap-3 sm:grid-cols-3">
                  {floorStats.map((fs) => (
                    <button
                      key={fs.floor}
                      onClick={() => setFloor(fs.floor)}
                      className={`rounded-xl border p-3.5 text-left transition ${floor === fs.floor ? "border-cyan-400 bg-cyan-500/10" : "border-slate-800 bg-slate-900/60 hover:border-slate-700"}`}
                    >
                      <div className="flex items-center justify-between text-sm font-semibold text-white">
                        <span>{fs.floor}</span>
                        <span className="text-cyan-300">{fs.occupancyPct}%</span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full bg-cyan-400" style={{ width: `${fs.occupancyPct}%` }} />
                      </div>
                      <p className="mt-2 text-xs text-slate-400">
                        Bookable: <strong className="text-emerald-400">{fs.currentlyBookableSlots}</strong> / {fs.totalSlots}
                      </p>
                      <p className="text-[11px] text-slate-500">Occupied: {fs.occupiedSlots} · Reserved: {fs.reservedSlots}</p>
                    </button>
                  ))}
                </div>
                <div className="mt-3 text-right">
                  <Link to="/dashboard" className="text-xs font-medium text-cyan-300 hover:underline">
                    Open interactive slot grid &amp; reserve →
                  </Link>
                </div>
              </section>

              <section className="card p-5 space-y-4">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                    <Sparkles size={17} className="text-amber-400" /> AI Parking Recommendation
                  </h2>
                  {recommendedFloor ? (
                    <div className="mt-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                      <p className="font-semibold text-emerald-300">
                        Recommended: {recommendedFloor.floor} ({recommendedFloor.bestAvailableSlot?.slot_id || "Available"})
                      </p>
                      <p className="mt-1 text-slate-300">
                        Highest bookable availability ({recommendedFloor.currentlyBookableSlots} slots)
                        {recommendedFloor.bestAvailableSlot?.distance_from_entrance !== undefined &&
                          ` · ${recommendedFloor.bestAvailableSlot.distance_from_entrance}m from entrance`}.
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-rose-300">No bookable slots currently available.</p>
                  )}
                </div>

                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Clock size={15} className="text-cyan-400" /> AI Journey Planner
                  </h3>
                  <div className="mt-2 flex gap-1.5">
                    {[
                      { id: "now", label: "Right now" },
                      { id: "30min", label: "+30 min" },
                      { id: "60min", label: "+60 min" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => setArrivalHorizon(opt.id)}
                        className={`flex-1 rounded-lg py-1.5 text-xs font-medium ${arrivalHorizon === opt.id ? "bg-cyan-400 text-slate-950" : "bg-slate-900 text-slate-300"}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {journeyInfo && (
                    <p className="mt-2 text-xs text-slate-300">
                      Arrival ~<strong>{journeyInfo.time}</strong>: <strong>{journeyInfo.unocc}</strong> est. unoccupied ({journeyInfo.pct}% occupancy,{" "}
                      <span className={congestionLabel(journeyInfo.pct).cls}>{congestionLabel(journeyInfo.pct).text}</span>).
                    </p>
                  )}
                </div>
              </section>
            </div>

            {/* Interactive Demand Heatmap */}
            <DemandHeatmapSection
              heatmapView={heatmapView}
              setHeatmapView={setHeatmapView}
              activeHeatmap={activeHeatmap}
              activeSummary={activeSummary}
              capacity={live?.operationalSlots || (floor ? 36 : 108)}
              selectedArrDay={selectedArrDay}
              selectedArrHour={selectedArrHour}
              arrDate={arrDate}
              onUseTimeForFuture={(dateStr, hr) => {
                setArrDate(dateStr);
                setDepDate(dateStr);
                setArrTime(`${String(hr).padStart(2, "0")}:00`);
                setDepTime(`${String(Math.min(23, hr + 2)).padStart(2, "0")}:00`);
              }}
            />

            {/* Parking History & Analytics */}
            <ParkingHistorySection />

            {data?.modelInfo && (
              <section className="card p-5">
                <button
                  onClick={() => setShowModelPerf((v) => !v)}
                  className="flex w-full items-center justify-between text-left text-sm font-semibold text-white"
                >
                  <span>AI Model Performance (Random Forest Regressor)</span>
                  <ChevronDown size={16} className={`transition-transform ${showModelPerf ? "rotate-180" : ""}`} />
                </button>
                {showModelPerf && (
                  <div className="mt-4 grid gap-4 text-xs text-slate-300 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                      <p className="font-semibold text-cyan-300">30-Minute Model (Test Set)</p>
                      <p className="mt-1">R² (Regression): <strong>{rf30?.r2}</strong> · MAE: <strong>{rf30?.mae}</strong> · RMSE: <strong>{rf30?.rmse}</strong></p>
                      <p className="mt-1 text-slate-400">Trees: {rfMeta30?.n_estimators} · Max Depth: {rfMeta30?.max_depth}</p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                      <p className="font-semibold text-amber-300">60-Minute Model (Test Set)</p>
                      <p className="mt-1">R² (Regression): <strong>{rf60?.r2}</strong> · MAE: <strong>{rf60?.mae}</strong> · RMSE: <strong>{rf60?.rmse}</strong></p>
                      <p className="mt-1 text-slate-400">Dataset: {data.modelInfo.metadata?.training_date_range}</p>
                    </div>
                    <div className="sm:col-span-2 flex flex-wrap gap-2">
                      <button
                        onClick={() => generateModelPerformancePdf({ modelInfo: data.modelInfo })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
                      >
                        <FileText size={13} /> Download Model Performance Report (PDF)
                      </button>
                      <button
                        onClick={() =>
                          downloadCsv(
                            "parknova_model_metrics.csv",
                            ["Horizon", "Model", "Split", "MAE", "RMSE", "R2"],
                            (data.modelInfo.evaluation_metrics || []).map((m) => [m.horizon, m.model, m.split, m.mae, m.rmse, m.r2])
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400"
                      >
                        <Download size={13} /> Export Metrics (CSV)
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs text-slate-400">
              <strong>Data Source &amp; Limitations:</strong> Predictions are based on the UCI Parking Birmingham dataset (Oct–Dec 2016, 07:00–16:59) and are capacity-adjusted demonstration estimates. Actual PARKNOVA historical data has not yet been used for training, floor-specific patterns have not been learned, and estimated unoccupied slots are not guaranteed bookable slots.
            </div>
          </>
        )}
      </div>
    </main>
  );
}
