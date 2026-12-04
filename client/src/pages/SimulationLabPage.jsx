import { ArrowLeft, Play, RotateCcw, Sliders } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../api";

const SCENARIOS = [
  { label: "Empty Parking", Basement: 0, Ground: 0, First: 0 },
  { label: "Low Demand", Basement: 8, Ground: 6, First: 2 },
  { label: "Moderate Demand", Basement: 20, Ground: 16, First: 10 },
  { label: "Peak Hours", Basement: 33, Ground: 30, First: 24 },
  { label: "Parking Full", Basement: 36, Ground: 36, First: 36 },
  { label: "Reset Sample Data", Basement: 28, Ground: 18, First: 6 },
];

function slotBadge(status) {
  if (status === "available") return "bg-emerald-500/20 border-emerald-500/50 text-emerald-300";
  if (status === "occupied") return "bg-rose-500/20 border-rose-500/50 text-rose-300";
  if (status === "reserved") return "bg-amber-500/20 border-amber-500/50 text-amber-300";
  if (status === "ev_charging") return "bg-sky-500/20 border-sky-500/50 text-sky-300";
  return "bg-slate-800 border-slate-700 text-slate-400";
}

export default function SimulationLabPage() {
  const [counts, setCounts] = useState({ Basement: 28, Ground: 18, First: 6 });
  const [useSimTime, setUseSimTime] = useState(false);
  const [simDate, setSimDate] = useState("2026-12-04");
  const [simTime, setSimTime] = useState("11:00");
  const [slots, setSlots] = useState([]);
  const [selectedFloor, setSelectedFloor] = useState("Basement");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadState = useCallback(async () => {
    try {
      const data = await request("/ml/simulation/state");
      setSlots(data.slots || []);
      if (data.byFloor) {
        setCounts({
          Basement: data.byFloor.Basement?.occupiedSlots ?? 0,
          Ground: data.byFloor.Ground?.occupiedSlots ?? 0,
          First: data.byFloor.First?.occupiedSlots ?? 0,
        });
      }
      if (data.simulatedTimestamp) {
        setUseSimTime(true);
        setSimDate(data.simulatedTimestamp.slice(0, 10));
        setSimTime(data.simulatedTimestamp.slice(11, 16));
      }
    } catch (e) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const applySimulation = async (overrideCounts = null) => {
    setSaving(true);
    setErr("");
    setMsg("");
    const target = overrideCounts || counts;
    const simulatedTimestamp = useSimTime ? `${simDate}T${simTime}:00+05:30` : null;
    try {
      await request("/ml/simulation/apply", {
        method: "POST",
        body: JSON.stringify({ ...target, simulatedTimestamp }),
      });
      setMsg("Simulation applied to MongoDB sample records.");
      await loadState();
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleSlot = async (slotId) => {
    setErr("");
    try {
      await request(`/ml/simulation/toggle/${encodeURIComponent(slotId)}`, { method: "POST" });
      await loadState();
    } catch (e) {
      setErr(e.message);
    }
  };

  const floorSlots = slots.filter((s) => s.floor === selectedFloor);

  return (
    <main className="min-h-screen bg-[#07111f] px-5 py-7 text-slate-100 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link to="/analytics" className="mb-2 inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:text-cyan-200">
              <ArrowLeft size={14} /> Back to AI Predictions &amp; Heatmap
            </Link>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold text-white">Parking Simulation Lab</h1>
              <span className="rounded-full border border-cyan-500/40 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300">
                DEMO MODE
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Admin-only software simulation for capstone demonstration. Active reservations, offline, and maintenance slots are protected.
            </p>
          </div>
        </header>

        {msg && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{msg}</div>}
        {err && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{err}</div>}

        <section className="card p-6 space-y-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Sliders size={18} className="text-cyan-400" /> Floor Occupancy Controls
          </h2>

          <div className="grid gap-4 md:grid-cols-3">
            {["Basement", "Ground", "First"].map((f) => (
              <div key={f} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex justify-between text-sm font-medium">
                  <span>{f === "Ground" ? "Ground Floor" : f === "First" ? "First Floor" : f}</span>
                  <span className="text-cyan-400">{counts[f]} / 36</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={36}
                  value={counts[f]}
                  onChange={(e) => setCounts((c) => ({ ...c, [f]: Number(e.target.value) }))}
                  className="mt-3 w-full accent-cyan-400"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={useSimTime} onChange={(e) => setUseSimTime(e.target.checked)} className="accent-cyan-400" />
              <span>Use Simulated Date &amp; Time</span>
            </label>
            {useSimTime && (
              <>
                <input type="date" value={simDate} onChange={(e) => setSimDate(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" />
                <input type="time" value={simTime} onChange={(e) => setSimTime(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" />
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {SCENARIOS.map((sc) => (
              <button
                key={sc.label}
                onClick={() => {
                  const next = { Basement: sc.Basement, Ground: sc.Ground, First: sc.First };
                  setCounts(next);
                  applySimulation(next);
                }}
                disabled={saving}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400"
              >
                {sc.label === "Reset Sample Data" && <RotateCcw size={12} className="mr-1 inline" />}
                {sc.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => applySimulation()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
          >
            <Play size={15} /> {saving ? "Applying..." : "Apply Simulation"}
          </button>
        </section>

        <section className="card p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-white">Individual Slot Toggle ({selectedFloor})</h2>
            <div className="flex gap-2">
              {["Basement", "Ground", "First"].map((f) => (
                <button
                  key={f}
                  onClick={() => setSelectedFloor(f)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${selectedFloor === f ? "bg-cyan-400 text-slate-950" : "bg-slate-900 text-slate-300"}`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-9 md:grid-cols-12">
            {floorSlots.map((s) => (
              <button
                key={s.slot_id}
                onClick={() => toggleSlot(s.slot_id)}
                title={`${s.slot_id} (${s.status}) — Click to toggle`}
                className={`rounded-lg border p-2 text-center text-xs font-semibold ${slotBadge(s.status)}`}
              >
                {s.slotNumber}
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
