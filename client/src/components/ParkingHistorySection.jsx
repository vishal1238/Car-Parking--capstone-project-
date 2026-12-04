import { BarChart3, Download, FileText, History } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { request } from "../api";
import { FLOORS } from "../constants/parking";
import { downloadCsv, generateAnalyticsPdf } from "../utils/reportGenerator";

function DailyTrendSvg({ daily }) {
  if (!daily?.length) return <p className="py-6 text-center text-xs text-slate-500">No daily trend data.</p>;
  const w = 900;
  const h = 190;
  const padL = 40;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const pts = daily.map((d, i) => ({
    ...d,
    x: padL + (i * innerW) / Math.max(1, daily.length - 1),
    y: padT + innerH - (Math.min(100, Math.max(0, d.avgOccupancy)) / 100) * innerH,
  }));
  const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[190px] w-full rounded-xl border border-slate-800 bg-slate-950/70">
      {[0, 50, 100].map((t) => {
        const y = padT + innerH - (t / 100) * innerH;
        return (
          <g key={t}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#1e293b" strokeDasharray="4 4" />
            <text x={padL - 6} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="10">{t}%</text>
          </g>
        );
      })}
      <path d={pathD} fill="none" stroke="#22d3ee" strokeWidth="2.5" />
      {pts.map((p) => (
        <circle key={p.date} cx={p.x} cy={p.y} r="3.5" fill="#22d3ee">
          <title>{`${p.date}: ${p.avgOccupancy}%`}</title>
        </circle>
      ))}
      {pts.filter((_, idx) => idx === 0 || idx === pts.length - 1 || idx % 7 === 0).map((p) => (
        <text key={p.date} x={p.x} y={h - 8} textAnchor="middle" fill="#64748b" fontSize="9">{p.date.slice(5)}</text>
      ))}
    </svg>
  );
}

export default function ParkingHistorySection() {
  const [floor, setFloor] = useState("");
  const [dataSource, setDataSource] = useState("simulated");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (floor) params.set("floor", floor);
    if (dataSource) params.set("dataSource", dataSource);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    try {
      const res = await request(`/history/summary?${params.toString()}`);
      setSummary(res);
    } catch {
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [floor, dataSource, startDate, endDate]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const exportUrl = `/api/history/export?${new URLSearchParams({
    ...(floor ? { floor } : {}),
    ...(dataSource ? { dataSource } : {}),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
  }).toString()}`;

  return (
    <section className="card p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <History size={18} className="text-cyan-400" /> Parking History &amp; Analytics
          </h2>
          <p className="text-xs text-slate-400">
            15-minute occupancy snapshots stored in MongoDB (`parking_occupancy_history`)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select value={floor} onChange={(e) => setFloor(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white">
            <option value="">All floors</option>
            {FLOORS.map((f) => (<option key={f.id} value={f.id}>{f.label}</option>))}
          </select>
          <select value={dataSource} onChange={(e) => setDataSource(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white">
            <option value="simulated">Simulated Data</option>
            <option value="real">Real Sensor Data</option>
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white" />
          <a href={exportUrl} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300">
            <Download size={13} /> History CSV
          </a>
          {summary && (
            <>
              <button
                onClick={() => generateAnalyticsPdf({ summary, floor, dataSource, startDate, endDate })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
              >
                <FileText size={13} /> Analytics PDF
              </button>
              <button
                onClick={() =>
                  downloadCsv(
                    "parknova_floor_analytics.csv",
                    ["Floor", "AvgOccupancyPct", "Records"],
                    (summary.floorComparison || []).map((f) => [f.floor, f.avgOccupancy, f.records])
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400"
              >
                <Download size={13} /> Floor CSV
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-slate-900/60" />
      ) : summary ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-[11px] text-slate-400">Total Records</p>
              <p className="mt-1 text-xl font-bold text-white">{summary.totalRecords}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-[11px] text-slate-400">Average Occupancy</p>
              <p className="mt-1 text-xl font-bold text-cyan-300">{summary.avgOccupancy}%</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-[11px] text-slate-400">Busiest Floor</p>
              <p className="mt-1 text-xl font-bold text-amber-300">{summary.busiestFloor?.floor || "—"}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-[11px] text-slate-400">Busiest Hour</p>
              <p className="mt-1 text-xl font-bold text-rose-400">
                {summary.busiestHour ? `${String(summary.busiestHour.hour).padStart(2, "0")}:00` : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <p className="text-[11px] text-slate-400">Least Busy Hour</p>
              <p className="mt-1 text-xl font-bold text-emerald-400">
                {summary.leastBusyHour ? `${String(summary.leastBusyHour.hour).padStart(2, "0")}:00` : "—"}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-slate-300">Daily Occupancy Trend</p>
            <DailyTrendSvg daily={summary.dailyTrends} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <BarChart3 size={14} className="text-cyan-400" /> Floor-Wise Occupancy Comparison
              </p>
              {summary.floorComparison?.map((f) => (
                <div key={f.floor} className="text-xs">
                  <div className="flex justify-between text-slate-300">
                    <span>{f.floor}</span>
                    <span>{f.avgOccupancy}%</span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-cyan-400" style={{ width: `${f.avgOccupancy}%` }} />
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
              <p className="text-xs font-semibold text-white">Weekly Parking Demand</p>
              {summary.weeklyTrends?.map((w) => (
                <div key={w.dayOfWeek} className="text-xs">
                  <div className="flex justify-between text-slate-300">
                    <span>{w.day}</span>
                    <span>{w.avgOccupancy}%</span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-amber-400" style={{ width: `${w.avgOccupancy}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <p className="text-xs text-slate-400">No historical records found for the selected filters.</p>
      )}
    </section>
  );
}
