import ParkingSlot from "../models/ParkingSlot.js";

let simulatedTimestamp = null;

export function getSimulatedTimestamp() {
  return simulatedTimestamp;
}

export function setSimulatedTimestamp(ts) {
  simulatedTimestamp = ts || null;
}

export async function applyFloorSimulation({ Basement, Ground, First }, io = null) {
  const targets = { Basement, Ground, First };
  const results = {};

  for (const [floor, desiredOccupied] of Object.entries(targets)) {
    if (typeof desiredOccupied !== "number" || desiredOccupied < 0) continue;
    const slots = await ParkingSlot.find({ floor }).sort({ slotNumber: 1 });

    // Protect reserved, offline, and maintenance slots
    const mutable = slots.filter(
      (s) => !["reserved", "offline", "maintenance"].includes(s.status)
    );
    const alreadyFixedOccupied = slots.filter((s) => s.status === "ev_charging").length;
    const targetMutableOccupied = Math.max(0, Math.min(mutable.length, desiredOccupied - alreadyFixedOccupied));

    for (let i = 0; i < mutable.length; i++) {
      const nextStatus = i < targetMutableOccupied ? "occupied" : "available";
      if (mutable[i].status !== nextStatus) {
        mutable[i].status = nextStatus;
        mutable[i].current_status = nextStatus;
        mutable[i].last_updated = new Date();
        await mutable[i].save();
      }
    }
    results[floor] = { desiredOccupied, updated: mutable.length };
  }

  if (io) {
    io.emit("parking:update", { source: "simulation", timestamp: new Date().toISOString() });
  }
  return results;
}

export async function toggleSingleSlot(slotId, io = null) {
  const slot = await ParkingSlot.findOne({ slot_id: slotId });
  if (!slot) {
    const err = new Error("Slot not found");
    err.status = 404;
    throw err;
  }
  if (["reserved", "offline", "maintenance"].includes(slot.status)) {
    const err = new Error(`Cannot toggle slot in '${slot.status}' state.`);
    err.status = 400;
    throw err;
  }
  const next = slot.status === "occupied" ? "available" : "occupied";
  slot.status = next;
  slot.current_status = next;
  slot.last_updated = new Date();
  await slot.save();
  if (io) {
    io.emit("parking:update", { source: "simulation", slotId, status: next });
  }
  return slot;
}

export function buildSimulatedFloorHeatmap(floor) {
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const hours = Array.from({ length: 24 }, (_, i) => i);

  const floorProfiles = {
    Basement: (d, h) => {
      const wk = d === 0 || d === 6 ? 0.72 : 1.0;
      const peak = Math.exp(-Math.pow(h - 13, 2) / 18);
      return Math.min(98, Math.max(10, Math.round((22 + 68 * peak) * wk)));
    },
    Ground: (d, h) => {
      const wk = d === 0 || d === 6 ? 0.85 : 1.0;
      const peak = Math.exp(-Math.pow(h - 11, 2) / 22);
      return Math.min(95, Math.max(8, Math.round((18 + 60 * peak) * wk)));
    },
    First: (d, h) => {
      const wk = d === 0 || d === 6 ? 0.65 : 1.0;
      const peak = Math.exp(-Math.pow(h - 14, 2) / 16);
      return Math.min(88, Math.max(5, Math.round((10 + 52 * peak) * wk)));
    },
  };

  const matrix = {};
  for (let dIdx = 0; dIdx < days.length; dIdx++) {
    const day = days[dIdx];
    matrix[day] = hours.map((h) => {
      if (floor && floorProfiles[floor]) {
        return floorProfiles[floor](dIdx, h);
      }
      // Capacity-weighted aggregation (36 each -> equal weights)
      const b = floorProfiles.Basement(dIdx, h);
      const g = floorProfiles.Ground(dIdx, h);
      const f = floorProfiles.First(dIdx, h);
      return Math.round((b + g + f) / 3);
    });
  }

  return {
    metadata: {
      dataset_source: "PARKNOVA Simulated Floor Demand (Synthetic Illustrative Data)",
      floor: floor || "All Floors (Capacity-Weighted)",
      demonstration_status: "Simulated Historical Demand — not used for ML model training",
    },
    days,
    hours,
    occupancy_pct_matrix: matrix,
  };
}
