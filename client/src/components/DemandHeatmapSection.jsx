import { CalendarCheck, Flame, Gauge, Sparkles } from "lucide-react";
import { useState } from "react";

function heatColor(pct) {
  if (pct === null || pct === undefined) return "bg-slate-900/90 text-slate-600 border-slate-800/80";
  if (pct >= 80) return "bg-rose-500/70 text-white border-rose-400/40 hover:bg-rose-500/85";
  if (pct >= 55) return "bg-amber-500/60 text-slate-950 border-amber-400/40 hover:bg-amber-500/75";
  if (pct >= 30) return "bg-cyan-500/40 text-cyan-100 border-cyan-400/40 hover:bg-cyan-500/55";
  return "bg-emerald-500/30 text-emerald-200 border-emerald-400/40 hover:bg-emerald-500/45";
}

function demandLevel(pct) {
  if (pct >= 80) return { text: "Very High", cls: "text-rose-400" };
  if (pct >= 55) return { text: "High", cls: "text-amber-400" };
  if (pct >= 30) return { text: "Moderate", cls: "text-cyan-300" };
  return { text: "Low", cls: "text-emerald-400" };
}

function DailyDemandChart({ dayLabel, rowVals, capacity, selectedHour }) {
  const w = 900;
  const h = 210;
  const padL = 44;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  // Build segments breaking at null/missing hours
  const segments = [];
  let currentSeg = [];
  rowVals.forEach((val, hr) => {
    const x = padL + (hr * innerW) / 23;
    if (val === null || val === undefined) {
      if (currentSeg.length) {
        segments.push(currentSeg);
        currentSeg = [];
      }
    } else {
      const y = padT + innerH - (Math.min(100, Math.max(0, val)) / 100) * innerH;
      currentSeg.push({ hr, val, x, y });
    }
  });
  if (currentSeg.length) segments.push(currentSeg);

  return (
    <div className="mt-4 w-full min-w-0">
      <p className="mb-2 text-xs font-semibold text-slate-300">
        Hourly Demand Trend — <span className="text-cyan-300">{dayLabel}</span>
      </p>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[210px] w-full rounded-xl border border-slate-800 bg-slate-950/70">
        <defs>
          <linearGradient id="hmDailyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        {[0, 50, 100].map((tick) => {
          const y = padT + innerH - (tick / 100) * innerH;
          return (
            <g key={tick}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#1e293b" strokeDasharray="4 4" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="10">{tick}%</text>
            </g>
          );
        })}
        {segments.map((seg, idx) => {
          const d = seg.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
          const area = `${d} L ${seg[seg.length - 1].x} ${padT + innerH} L ${seg[0].x} ${padT + innerH} Z`;
          return (
            <g key={idx}>
              <path d={area} fill="url(#hmDailyGrad)" />
              <path d={d} fill="none" stroke="#22d3ee" strokeWidth="2.5" />
              {seg.map((p) => {
                const occ = Math.round((p.val / 100) * capacity);
                const unocc = capacity - occ;
                const isSel = p.hr === selectedHour;
                const fill = isSel ? "#22d3ee" : p.val >= 80 ? "#fb7185" : p.val < 30 ? "#34d399" : "#38bdf8";
                return (
                  <circle key={p.hr} cx={p.x} cy={p.y} r={isSel ? 6 : 4} fill={fill} stroke="#0b1220" strokeWidth="1.5">
                    <title>{`${dayLabel} ${String(p.hr).padStart(2, "0")}:00\nOccupancy: ${p.val}%\nEst. Unoccupied: ${unocc} / ${capacity}`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
        {[0, 4, 8, 12, 16, 20, 23].map((hr) => {
          const x = padL + (hr * innerW) / 23;
          return (
            <text key={hr} x={x} y={h - 10} textAnchor="middle" fill="#64748b" fontSize="10">
              {String(hr).padStart(2, "0")}:00
            </text>
          );
        })}
      </svg>
    </div>
  );
}

export default function DemandHeatmapSection({
  heatmapView,
  setHeatmapView,
  activeHeatmap,
  activeSummary,
  capacity,
  selectedArrDay,
  selectedArrHour,
  arrDate,
  onUseTimeForFuture,
}) {
  const [displayMode, setDisplayMode] = useState("pct"); // "pct" | "slots"
  const [selectedCell, setSelectedCell] = useState(null);

  const activeDayForChart = selectedCell?.day || selectedArrDay || "Thursday";
  const activeHourForChart = selectedCell?.hour ?? selectedArrHour;
  const dayRow = activeHeatmap?.occupancy_pct_matrix?.[activeDayForChart] || [];

  // Compute best & alternative supported hours for the active day
  const supportedHours = dayRow
    .map((val, hr) => ({ hr, val }))
    .filter((x) => x.val !== null && x.val !== undefined)
    .sort((a, b) => a.val - b.val);
  const bestAlt = supportedHours.slice(0, 3).map((x) => `${String(x.hr).padStart(2, "0")}:00 (${Math.round(x.val)}%)`);

  return (
    <section className="card p-6 transition-all">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Flame size={18} className="text-amber-400" /> Demand Heatmap
          </h2>
          <p className="text-xs text-slate-400">
            {heatmapView === "predicted"
              ? "Model-estimated weekly demand (Random Forest future model)"
              : "Historical average occupancy (UCI Parking Birmingham reference)"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
            <button
              onClick={() => setDisplayMode("pct")}
              className={`rounded-md px-2.5 py-1 font-medium transition ${displayMode === "pct" ? "bg-slate-800 text-cyan-300" : "text-slate-400 hover:text-slate-200"}`}
            >
              Occupancy %
            </button>
            <button
              onClick={() => setDisplayMode("slots")}
              className={`rounded-md px-2.5 py-1 font-medium transition ${displayMode === "slots" ? "bg-slate-800 text-cyan-300" : "text-slate-400 hover:text-slate-200"}`}
            >
              Est. Unoccupied
            </button>
          </div>

          <div className="flex gap-1.5">
            {[
              { id: "birmingham", label: "Historical Parking Demand" },
              { id: "predicted", label: "AI Predicted Parking Demand" },
            ].map((v) => (
              <button
                key={v.id}
                onClick={() => {
                  setHeatmapView(v.id);
                  setSelectedCell(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${heatmapView === v.id ? "bg-cyan-400 text-slate-950" : "bg-slate-900 text-slate-300 hover:bg-slate-800"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {activeHeatmap ? (
        <>
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[680px] space-y-1">
              <div className="grid grid-cols-[64px_repeat(24,minmax(0,1fr))] gap-1 text-center text-[10px] text-slate-400">
                <div className="text-left font-medium">Day</div>
                {activeHeatmap.hours?.map((h) => (
                  <div key={h} className={h === activeHourForChart ? "font-bold text-cyan-300" : ""}>
                    {h}
                  </div>
                ))}
              </div>

              {activeHeatmap.days?.map((day) => (
                <div key={day} className="grid grid-cols-[64px_repeat(24,minmax(0,1fr))] items-center gap-1">
                  <div className={`text-xs font-medium ${day === activeDayForChart ? "text-cyan-300" : "text-slate-300"}`}>
                    {day.slice(0, 3)}
                  </div>
                  {activeHeatmap.hours?.map((h) => {
                    const val = activeHeatmap.occupancy_pct_matrix?.[day]?.[h];
                    const isAvail = val !== null && val !== undefined;
                    const occ = isAvail ? Math.round((val / 100) * capacity) : null;
                    const unocc = isAvail ? capacity - occ : null;
                    const isSelected = selectedCell
                      ? selectedCell.day === day && selectedCell.hour === h
                      : day === selectedArrDay && h === selectedArrHour;
                    const dateStr = activeHeatmap.dates?.[day];
                    const tooltip = isAvail
                      ? `${day}${dateStr ? ` (${dateStr})` : ""} at ${String(h).padStart(2, "0")}:00\nOccupancy: ${val}% (${demandLevel(val).text})\nEst. Occupied: ${occ} | Est. Unoccupied: ${unocc}\nSource: ${heatmapView === "predicted" ? "Model-estimated demand" : "Historical average"}`
                      : "No parking demand data available for this time.";

                    return (
                      <button
                        key={h}
                        type="button"
                        disabled={!isAvail}
                        title={tooltip}
                        onClick={() => {
                          if (!isAvail) return;
                          setSelectedCell({
                            day,
                            date: dateStr || arrDate,
                            hour: h,
                            pct: val,
                            occ,
                            unocc,
                            demand: demandLevel(val),
                          });
                        }}
                        className={`h-7 rounded-md border text-[10px] font-semibold transition-transform duration-150 ${
                          isAvail ? "cursor-pointer hover:scale-105 focus:outline-none focus:ring-2 focus:ring-cyan-400" : "cursor-default"
                        } ${isSelected ? "border-2 border-cyan-300 ring-1 ring-cyan-300" : ""} ${heatColor(val)}`}
                      >
                        {!isAvail ? "—" : displayMode === "pct" ? Math.round(val) : unocc}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Colour Legend */}
          <div className="mt-3 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-300">
              <span title="Low Demand — Most parking slots are expected to be free." className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-sm border border-emerald-500/40 bg-emerald-500/30" />
                Low Demand (0%–&lt;30%)
              </span>
              <span title="Moderate Demand — Parking slots are generally available." className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-sm border border-cyan-500/50 bg-cyan-500/40" />
                Moderate Demand (30%–&lt;55%)
              </span>
              <span title="High Demand — Limited parking availability, advance booking recommended." className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-sm border border-amber-500/70 bg-amber-500/60" />
                High Demand (55%–&lt;80%)
              </span>
              <span title="Very High Demand — Parking may be nearly full." className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-sm border border-rose-500/80 bg-rose-500/70" />
                Very High Demand (80%–100%)
              </span>
              <span title="No Data Available for this hour." className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-sm border border-slate-700 bg-slate-900" />
                No Data Available (—)
              </span>
              <span title="Selected arrival day and time." className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-sm border-2 border-cyan-300 bg-slate-950" />
                Selected Day &amp; Time
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Percentages represent parking occupancy. Higher percentages indicate fewer unoccupied parking slots.
            </p>
          </div>

          {/* Selected Cell Details Panel */}
          {selectedCell && (
            <div className="mt-4 rounded-xl border border-cyan-500/30 bg-slate-900/70 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {selectedCell.day} {heatmapView === "predicted" ? `(${selectedCell.date})` : ""} at {String(selectedCell.hour).padStart(2, "0")}:00
                  </p>
                  <p className="mt-0.5 text-slate-300">
                    Occupancy: <strong>{selectedCell.pct}%</strong> · Est. Occupied: <strong>{selectedCell.occ}</strong> · Est. Unoccupied: <strong>{selectedCell.unocc}</strong> · Demand:{" "}
                    <strong className={selectedCell.demand.cls}>{selectedCell.demand.text}</strong>
                  </p>
                </div>
                {heatmapView === "predicted" && (
                  <button
                    onClick={() => onUseTimeForFuture(selectedCell.date, selectedCell.hour)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-2 font-semibold text-slate-950 hover:bg-cyan-300"
                  >
                    <CalendarCheck size={14} /> Check Availability for This Time
                  </button>
                )}
              </div>
              <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div className="bg-emerald-500" style={{ width: `${100 - selectedCell.pct}%` }} />
                <div className="bg-rose-500" style={{ width: `${selectedCell.pct}%` }} />
              </div>
            </div>
          )}

          {/* Dynamic Daily Demand Chart */}
          <DailyDemandChart
            dayLabel={activeDayForChart}
            rowVals={dayRow}
            capacity={capacity}
            selectedHour={activeHourForChart}
          />

          {/* Smart Parking Insights */}
          {activeSummary && (
            <div className="mt-4 grid gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-300 sm:grid-cols-2">
              <p>
                <Gauge size={13} className="mr-1 inline text-cyan-400" />
                Busiest Hour: <strong>{String(activeSummary.busiest_hour.hour).padStart(2, "0")}:00</strong> ({activeSummary.busiest_hour.avg_occupancy_pct}%) ·
                Least Busy: <strong>{String(activeSummary.least_busy_hour.hour).padStart(2, "0")}:00</strong> ({activeSummary.least_busy_hour.avg_occupancy_pct}%) ·
                Busiest Day: <strong>{activeSummary.busiest_day.day}</strong>
              </p>
              {bestAlt.length > 0 && (
                <p>
                  <Sparkles size={13} className="mr-1 inline text-amber-400" />
                  Best arrival times ({activeDayForChart.slice(0, 3)}): <strong>{bestAlt.join(", ")}</strong>
                </p>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="h-48 animate-pulse rounded-xl bg-slate-900/60" />
      )}
    </section>
  );
}
