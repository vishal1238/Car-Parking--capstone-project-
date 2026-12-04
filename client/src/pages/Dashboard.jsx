import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { io } from "socket.io-client";
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CarFront,
  CheckCircle2,
  Clock3,
  Gauge,
  Layers3,
  LifeBuoy,
  MapPin,
  Search,
  Shield,
  Sparkles,
  Wifi,
  WifiOff,
  XCircle
} from "lucide-react";
import { API, request } from "../api";
import { useAuth } from "../auth/AuthContext";
import MetricCard from "../components/MetricCard";
import Modal from "../components/Modal";
import NotificationBell from "../components/NotificationBell";
import ReservationRow from "../components/ReservationRow";
import {
  FLOORS,
  STATUS_LABELS,
  STATUS_STYLES,
  VEHICLE_TYPES
} from "../constants/parking";

function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toSafeIsoString(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [slots, setSlots] = useState([]);
  const [summary, setSummary] = useState(null);
  const [reservations, setReservations] = useState([]);
  const [history, setHistory] = useState([]);
  const [myFeedback, setMyFeedback] = useState([]);
  const [historyFilter, setHistoryFilter] = useState("all");
  const [anomalies, setAnomalies] = useState([]);
  const [forecast, setForecast] = useState(null);
  const [recommendation, setRecommendation] = useState(null);
  const [connected, setConnected] = useState(false);
  const [selected, setSelected] = useState(null);
  const [areas, setAreas] = useState(FLOORS);
  const [activeFloor, setActiveFloor] = useState("Basement");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [cancelling, setCancelling] = useState("");
  const [socketInstance, setSocketInstance] = useState(null);

  const [windowFilter, setWindowFilter] = useState(() => {
    const start = new Date();
    const end = new Date(start.getTime() + 60 * 60_000);
    return {
      enabled: false,
      start_time: toLocalInputValue(start),
      end_time: toLocalInputValue(end),
      vehicleType: "car",
      needsEV: false
    };
  });

  const toastTimerRef = useRef(null);
  const refreshTimerRef = useRef(null);

  const notify = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 3500);
  }, []);

  const load = useCallback(async () => {
    setError("");
    const recParams = new URLSearchParams({
      floor: activeFloor,
      vehicleType: windowFilter.vehicleType,
      needsEV: String(windowFilter.needsEV)
    });

    const windowStartIso = toSafeIsoString(windowFilter.start_time);
    const windowEndIso = toSafeIsoString(windowFilter.end_time);
    const validWindow = windowFilter.enabled && Boolean(windowStartIso && windowEndIso);

    if (validWindow) {
      recParams.set("start_time", windowStartIso);
      recParams.set("end_time", windowEndIso);
    }

    const historyQuery =
      historyFilter === "all" ? "" : `?filter=${encodeURIComponent(historyFilter)}`;

    const slotsPromise = validWindow
      ? request(`/reservations/availability?${recParams.toString()}`).then((d) => d.slots)
      : request("/slots");

    const [
      areasData,
      slotsData,
      summaryData,
      activeReservations,
      historyData,
      feedbackData,
      anomaliesData,
      forecastData,
      recommendationData
    ] = await Promise.all([
      request("/slots/areas"),
      slotsPromise,
      request("/slots/summary"),
      request("/reservations/active"),
      request(`/reservations/history${historyQuery}`),
      request("/feedback/mine"),
      request("/anomalies"),
      request("/ml/occupancy-prediction"),
      request(`/slots/recommended?${recParams.toString()}`)
    ]);

    if (areasData?.length) {
      setAreas(areasData.map((a) => ({ id: a.name, label: a.label, prefix: a.prefix })));
      if (!areasData.some((a) => a.name === activeFloor)) {
        setActiveFloor(areasData[0].name);
      }
    }
    setSlots(slotsData);
    setSummary(summaryData);
    setReservations(activeReservations);
    setHistory(historyData);
    setMyFeedback(feedbackData);
    setAnomalies(anomaliesData);
    setForecast(forecastData);
    setRecommendation(recommendationData.recommendation);
  }, [activeFloor, historyFilter, windowFilter]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      load().catch((err) => setError(err.message));
    }, 150);
  }, [load]);

  useEffect(() => {
    load()
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    const reserveSlotId = searchParams.get("reserve");
    if (!reserveSlotId || !slots.length) return;
    const match = slots.find(
      (s) => s.slot_id === reserveSlotId.trim().toUpperCase()
    );
    if (match) {
      setActiveFloor(match.floor);
      setSelected(match);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, slots]);

  useEffect(() => {
    const socket = io(API.replace(/\/api$/, ""));
    setSocketInstance(socket);
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));

    socket.on("slot_status_changed", (slot) => {
      setSlots((current) =>
        current.map((item) => (item.slot_id === slot.slot_id ? { ...item, ...slot } : item))
      );
      scheduleRefresh();
    });

    socket.on("sensor_reading", (reading) => {
      setLogs((current) =>
        [{ ...reading, id: crypto.randomUUID() }, ...current].slice(0, 8)
      );
    });

    socket.on("anomaly_detected", (anomaly) => {
      setAnomalies((current) => [anomaly, ...current].slice(0, 8));
    });

    socket.on("reservation_created", scheduleRefresh);
    socket.on("reservation_updated", scheduleRefresh);
    socket.on("reservation_cancelled", scheduleRefresh);
    socket.on("parking_areas_changed", scheduleRefresh);

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      socket.close();
    };
  }, [scheduleRefresh]);

  const visibleSlots = useMemo(() => {
    const query = search.toLowerCase().trim();
    return slots.filter((slot) => {
      const status = slot.status || slot.current_status;
      const matchesFloor = slot.floor === activeFloor;
      const matchesStatus = statusFilter === "all" || status === statusFilter;
      const matchesSearch = slot.slot_id.toLowerCase().includes(query);
      const matchesVehicle =
        !windowFilter.enabled || slot.vehicleType === windowFilter.vehicleType;
      const matchesEV = !windowFilter.needsEV || slot.isEV;
      return (
        matchesFloor &&
        matchesStatus &&
        matchesSearch &&
        matchesVehicle &&
        matchesEV
      );
    });
  }, [slots, activeFloor, statusFilter, search, windowFilter]);

  const overall = summary?.overall || {
    total: slots.length,
    occupied: 0,
    available: 0,
    offline: 0
  };

  const floorSummary = summary?.floors?.[activeFloor] || {
    total: visibleSlots.length,
    occupied: 0,
    available: 0,
    offline: 0
  };

  const reserve = async (body) => {
    if (body?._verifiedReservation) {
      await load();
      notify(`Payment & Reservation ${body._verifiedReservation.bookingCode || ""} confirmed.`);
      return body._verifiedReservation;
    }

    const result = await request("/reservations/create", {
      method: "POST",
      body: JSON.stringify(body)
    });
    await load();
    notify(`Reservation ${result.bookingCode || ""} confirmed.`);
    return result;
  };

  const modify = async (id, body) => {
    await request(`/reservations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body)
    });
    await load();
    notify("Reservation updated.");
  };

  const cancel = async (id) => {
    setCancelling(id);
    try {
      await request(`/reservations/cancel/${id}`, { method: "POST" });
      await load();
      notify("Reservation cancelled.");
    } catch (err) {
      setError(err.message);
    } finally {
      setCancelling("");
    }
  };

  const submitFeedback = async (payload) => {
    await request("/feedback", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    await load();
    notify("Thank you for your feedback!");
  };

  const activeFloorLabel =
    areas.find((floor) => floor.id === activeFloor)?.label || activeFloor;

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_right,#12344a,transparent_35%),#07111f]">
      <div className="mx-auto max-w-7xl px-5 py-7 lg:px-8">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="eyebrow text-cyan-300">
              Three-floor operations control center
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">
              PARK<span className="text-cyan-300">NOVA</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link
              to="/analytics"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400"
            >
              <BarChart3 size={14} /> AI &amp; Heatmap
            </Link>
            <Link
              to="/support"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400"
            >
              <LifeBuoy size={14} /> Support
            </Link>
            {user?.role === "admin" && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:border-amber-400"
              >
                <Shield size={14} /> Admin
              </Link>
            )}
            <NotificationBell socket={socketInstance} />
            <span className="hidden text-slate-400 sm:inline">
              Hi, {user?.name}
            </span>
            <button onClick={logout} className="text-slate-400 hover:text-white">
              Sign out
            </button>
            <div
              className={`flex items-center gap-2 rounded-full border px-3 py-2 ${
                connected
                  ? "border-emerald-500/30 text-emerald-300"
                  : "border-rose-500/30 text-rose-300"
              }`}
            >
              {connected ? <Wifi size={15} /> : <WifiOff size={15} />}
              {connected ? "Live connection" : "Disconnected"}
            </div>
          </div>
        </header>

        {error && (
          <div className="mb-5 flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss error">
              <XCircle size={17} />
            </button>
          </div>
        )}

        {toast && (
          <div className="fixed right-5 top-5 z-30 rounded-xl border border-emerald-500/30 bg-slate-900 px-4 py-3 text-sm font-semibold text-emerald-300 shadow-xl">
            {toast}
          </div>
        )}

        <section className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Total slots · all floors"
            value={overall.total}
            icon={MapPin}
          />
          <MetricCard
            label="Occupied · all floors"
            value={overall.occupied}
            icon={CarFront}
            accent="text-rose-300"
          />
          <MetricCard
            label="Available · all floors"
            value={overall.available}
            icon={CheckCircle2}
            accent="text-emerald-300"
          />
          <MetricCard
            label="Offline / Maintenance"
            value={overall.offline || 0}
            icon={AlertTriangle}
            accent="text-slate-400"
          />
        </section>

        <section className="mb-7 grid gap-3 md:grid-cols-3">
          {areas.map((floor) => {
            const count = summary?.floors?.[floor.id] || {
              total: 0,
              occupied: 0,
              available: 0
            };

            return (
              <button
                key={floor.id}
                onClick={() => setActiveFloor(floor.id)}
                className={`card p-4 text-left transition ${
                  activeFloor === floor.id
                    ? "border-cyan-400/70 ring-1 ring-cyan-400/40"
                    : "hover:border-slate-600"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">
                    {floor.label}{" "}
                    <span className="text-cyan-300">({floor.prefix})</span>
                  </span>
                  <Layers3 size={18} className="text-cyan-300" />
                </div>

                <div className="mt-3 flex justify-between text-sm">
                  <span className="muted">{count.total} total</span>
                  <span className="text-rose-300">{count.occupied} occupied</span>
                  <span className="text-emerald-300">
                    {count.available} available
                  </span>
                </div>
              </button>
            );
          })}
        </section>

        <section className="card mb-7 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarClock size={18} className="text-cyan-300" />
              <h2 className="text-sm font-semibold text-white">
                Advance Booking Window &amp; Smart Filter
              </h2>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={windowFilter.enabled}
                onChange={(e) =>
                  setWindowFilter({ ...windowFilter, enabled: e.target.checked })
                }
                className="accent-cyan-400"
              />
              Check availability for custom time window
            </label>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs text-slate-400">
              Entry date &amp; time
              <input
                type="datetime-local"
                value={windowFilter.start_time}
                onChange={(e) =>
                  setWindowFilter({ ...windowFilter, start_time: e.target.value })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              />
            </label>

            <label className="block text-xs text-slate-400">
              Exit date &amp; time
              <input
                type="datetime-local"
                value={windowFilter.end_time}
                onChange={(e) =>
                  setWindowFilter({ ...windowFilter, end_time: e.target.value })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              />
            </label>

            <label className="block text-xs text-slate-400">
              Vehicle category
              <select
                value={windowFilter.vehicleType}
                onChange={(e) =>
                  setWindowFilter({ ...windowFilter, vehicleType: e.target.value })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              >
                {VEHICLE_TYPES.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs text-sky-300">
                <input
                  type="checkbox"
                  checked={windowFilter.needsEV}
                  onChange={(e) =>
                    setWindowFilter({ ...windowFilter, needsEV: e.target.checked })
                  }
                  className="accent-cyan-400"
                />
                Require EV charging bay
              </label>
            </div>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
          <section className="card p-6">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Live parking grid</p>
                <h2 className="mt-1 text-xl font-semibold text-white">
                  {activeFloorLabel} · {floorSummary.total} slots
                </h2>
                <p className="muted mt-1 text-sm">
                  {floorSummary.occupied} occupied · {floorSummary.available}{" "}
                  available
                </p>
              </div>
              <span className="muted text-sm">
                Click any bay to book or inspect
              </span>
            </div>

            <div className="mb-5 flex flex-col gap-3 sm:flex-row">
              <label className="relative flex-1">
                <Search
                  className="absolute left-3 top-2.5 text-slate-500"
                  size={17}
                />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search slot, e.g. B-12"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>

              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
              >
                <option value="all">All statuses</option>
                {Object.entries(STATUS_LABELS).map(([status, label]) => (
                  <option key={status} value={status}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="mb-5 flex flex-wrap gap-2">
              {Object.entries(STATUS_LABELS).map(([status, label]) => (
                <span
                  key={status}
                  className={`rounded-full border px-3 py-1 text-xs ${STATUS_STYLES[status]}`}
                >
                  {label}
                </span>
              ))}
            </div>

            {loading ? (
              <p className="py-12 text-center text-slate-400">
                Loading live slots...
              </p>
            ) : visibleSlots.length ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
                {visibleSlots.map((slot) => {
                  const status = slot.status || slot.current_status;
                  const hasAnomaly = anomalies.some(
                    (item) => item.slot_id === slot.slot_id
                  );
                  const windowBlocked =
                    windowFilter.enabled && slot.availableForWindow === false;

                  return (
                    <button
                      aria-label={`View ${slot.slot_id} status`}
                      key={slot.slot_id}
                      onClick={() => setSelected(slot)}
                      className={`min-h-28 rounded-xl border p-3 text-left transition hover:-translate-y-1 ${
                        STATUS_STYLES[status]
                      } ${hasAnomaly ? "animate-pulse ring-2 ring-rose-400" : ""} ${
                        windowBlocked ? "opacity-45" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <span className="text-lg font-bold">{slot.slot_id}</span>
                        {hasAnomaly ? (
                          <AlertTriangle size={16} />
                        ) : (
                          <CarFront size={17} />
                        )}
                      </div>
                      <p className="mt-4 text-xs font-semibold">
                        {windowBlocked ? "Booked in window" : STATUS_LABELS[status]}
                      </p>
                      <p className="mt-1 text-[10px] opacity-70">
                        {slot.vehicleType || "car"}
                        {slot.isEV ? " · EV" : ""}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="py-12 text-center text-slate-400">
                No slots match these filters.
              </p>
            )}
          </section>

          <section className="space-y-6">
            <div className="card p-6">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-cyan-300" />
                <p className="eyebrow">Smart recommendation</p>
              </div>
              {recommendation ? (
                <>
                  <h2 className="mt-2 text-2xl font-bold text-white">
                    Slot {recommendation.slot_id}
                  </h2>
                  <p className="muted mt-1 text-sm">
                    {recommendation.location || recommendation.floor}
                  </p>
                  {recommendation.reasons?.length > 0 && (
                    <ul className="mt-3 space-y-1 text-xs text-cyan-200">
                      {recommendation.reasons.map((reason) => (
                        <li key={reason}>• {reason}</li>
                      ))}
                    </ul>
                  )}
                  <button
                    onClick={() => setSelected(recommendation)}
                    className="mt-5 w-full rounded-xl bg-cyan-400 px-4 py-3 font-bold text-slate-950 hover:bg-cyan-300"
                  >
                    Quick reserve
                  </button>
                </>
              ) : (
                <p className="mt-3 text-slate-400">
                  No matching slots available right now.
                </p>
              )}
            </div>

            <div className="card p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="eyebrow">AI demand forecast</p>
                  <h2 className="mt-1 text-xl font-semibold text-white">
                    Occupancy outlook
                  </h2>
                </div>
                <Gauge className="text-violet-300" />
              </div>

              {forecast && (
                <div className="mt-5 space-y-4">
                  {[
                    ["Now", forecast.current_occupancy],
                    ["30 min", forecast.predicted_30_min],
                    ["60 min", forecast.predicted_60_min]
                  ].map(([label, value]) => (
                    <div key={label}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="muted">{label}</span>
                        <span className="font-semibold text-white">
                          {value}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400"
                          style={{ width: `${value}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="card p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="eyebrow">My reservations</p>
                <h2 className="mt-1 text-xl font-semibold text-white">
                  Booking history
                </h2>
              </div>
              <Clock3 className="text-amber-300" />
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              {[
                ["all", "All"],
                ["upcoming", "Upcoming"],
                ["active", "Active"],
                ["completed", "Completed"],
                ["cancelled", "Cancelled"],
                ["no_show", "No-show"]
              ].map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setHistoryFilter(id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    historyFilter === id
                      ? "bg-cyan-400 text-slate-950"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {history.length ? (
              <div className="space-y-3">
                {history.map((reservation) => (
                  <ReservationRow
                    key={reservation._id}
                    reservation={reservation}
                    existingFeedback={myFeedback.find(
                      (f) => String(f.reservation_id) === String(reservation._id)
                    )}
                    onModify={modify}
                    onCancel={cancel}
                    onSubmitFeedback={submitFeedback}
                    cancelling={cancelling === reservation._id}
                  />
                ))}
              </div>
            ) : (
              <p className="muted py-5">No reservations in this category.</p>
            )}
          </section>

          <section className="card p-6">
            <div className="mb-4 flex justify-between">
              <div>
                <p className="eyebrow">Sensor stream</p>
                <h2 className="mt-1 text-xl font-semibold text-white">
                  Latest pings
                </h2>
              </div>
              <span className="text-xs text-emerald-300">● LIVE</span>
            </div>

            {logs.length ? (
              logs.map((log) => (
                <div
                  key={log.id}
                  className="flex justify-between border-b border-slate-800 py-3 text-sm"
                >
                  <span className="text-white">
                    {log.slot_id} ·{" "}
                    <span className="muted">{log.distance} cm</span>
                  </span>
                  <span
                    className={
                      log.status === "occupied"
                        ? "text-rose-300"
                        : "text-emerald-300"
                    }
                  >
                    {log.status}
                  </span>
                </div>
              ))
            ) : (
              <p className="muted py-5">
                Waiting for ESP32 sensor traffic...
              </p>
            )}
          </section>
        </div>
      </div>

      {selected && (
        <Modal
          key={selected.slot_id}
          slot={selected}
          reservation={reservations.find(
            (item) =>
              item.slot_id === selected.slot_id && item.status === "active"
          )}
          user={user}
          defaultWindow={windowFilter.enabled ? windowFilter : null}
          onClose={() => setSelected(null)}
          onCreated={reserve}
        />
      )}
    </main>
  );
}
