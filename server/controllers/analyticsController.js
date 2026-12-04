import Anomaly from "../models/Anomaly.js";
import ParkingSlot from "../models/ParkingSlot.js";
import Reservation from "../models/Reservation.js";
import { FLOORS } from "../config/constants.js";
import {
  getFastApiHeatmap,
  getFastApiModelInfo,
  getFastApiPeakHours,
  getFastApiPredictedWeekHeatmap,
  predictFutureWithFastApi,
  predictWithFastApi,
} from "../services/fastApiMlClient.js";
import {
  applyFloorSimulation,
  buildSimulatedFloorHeatmap,
  getSimulatedTimestamp,
  setSimulatedTimestamp,
  toggleSingleSlot,
} from "../services/simulationService.js";
import { expireReservations } from "../services/slotService.js";

function getKolkataIsoTimestamp() {
  const sim = getSimulatedTimestamp();
  if (sim) return sim;
  const now = new Date();
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}:${map.second}+05:30`;
}

function summarizeSlots(slots) {
  const totalSlots = slots.length;
  const offlineSlots = slots.filter((s) => s.status === "offline").length;
  const maintenanceSlots = slots.filter((s) => s.status === "maintenance").length;
  const reservedSlots = slots.filter((s) => s.status === "reserved").length;
  const occupiedSlots = slots.filter((s) => ["occupied", "ev_charging"].includes(s.status)).length;
  const availableSlots = slots.filter((s) => s.status === "available").length;
  const operationalSlots = totalSlots - offlineSlots - maintenanceSlots;
  return {
    totalSlots,
    operationalSlots,
    occupiedSlots,
    physicallyUnoccupiedSlots: operationalSlots - occupiedSlots,
    currentlyBookableSlots: availableSlots,
    reservedSlots,
    offlineSlots,
    maintenanceSlots,
  };
}

export async function getOccupancyPrediction(req, res, next) {
  try {
    await expireReservations(req.app.get("io"));
    const floor =
      req.query.floor && FLOORS.includes(req.query.floor) ? req.query.floor : null;

    const allSlots = await ParkingSlot.find({}).sort({ floor: 1, slotNumber: 1 }).lean();
    const targetSlots = floor ? allSlots.filter((s) => s.floor === floor) : allSlots;
    const liveStatus = summarizeSlots(targetSlots);

    const floorStats = FLOORS.map((f) => {
      const fSlots = allSlots.filter((s) => s.floor === f);
      const stats = summarizeSlots(fSlots);
      const bestSlot = fSlots
        .filter((s) => s.status === "available")
        .sort((a, b) => (a.distance_from_entrance ?? 999) - (b.distance_from_entrance ?? 999))[0];
      return {
        floor: f,
        ...stats,
        occupancyPct: stats.operationalSlots > 0 ? Number(((stats.occupiedSlots / stats.operationalSlots) * 100).toFixed(1)) : 0,
        bestAvailableSlot: bestSlot ? { slot_id: bestSlot.slot_id, distance_from_entrance: bestSlot.distance_from_entrance, isEV: bestSlot.isEV } : null,
      };
    });

    if (liveStatus.operationalSlots <= 0) {
      return res.status(503).json({
        message: "No operational parking slots available for prediction.",
        liveStatus,
        floorStats,
      });
    }

    const timestamp = getKolkataIsoTimestamp();
    const isSimulatedTime = Boolean(getSimulatedTimestamp());

    try {
      const [prediction, peakHours, modelInfo] = await Promise.all([
        predictWithFastApi({
          total_slots: liveStatus.operationalSlots,
          occupied_slots: liveStatus.occupiedSlots,
          timestamp,
        }),
        getFastApiPeakHours().catch(() => null),
        getFastApiModelInfo().catch(() => null),
      ]);

      return res.json({
        floor: floor || "All Floors",
        timestamp,
        isSimulatedTime,
        demoMode: true,
        liveStatus,
        floorStats,
        prediction,
        peakHours,
        modelInfo,
        serviceStatus: "connected",
      });
    } catch (mlErr) {
      return res.status(503).json({
        message: `ML prediction service unavailable: ${mlErr.message}`,
        serviceStatus: "unavailable",
        liveStatus,
        floorStats,
      });
    }
  } catch (error) {
    return next(error);
  }
}

export async function getDemandHeatmap(req, res, next) {
  try {
    await expireReservations(req.app.get("io"));
    try {
      const data = await getFastApiHeatmap();
      return res.json(data);
    } catch (mlErr) {
      return res.status(503).json({
        message: `ML heatmap service unavailable: ${mlErr.message}`,
      });
    }
  } catch (error) {
    return next(error);
  }
}

export async function getPredictedWeekHeatmap(req, res, next) {
  try {
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const floor = req.query.floor && FLOORS.includes(req.query.floor) ? req.query.floor : null;
    const totalSlots = floor ? 36 : 108;
    const data = await getFastApiPredictedWeekHeatmap({ arrival_date: date, total_slots: totalSlots });
    return res.json(data);
  } catch (mlErr) {
    return res.status(503).json({ message: `ML predicted heatmap unavailable: ${mlErr.message}` });
  }
}

export async function getSimulatedFloorHeatmap(req, res, next) {
  try {
    const floor =
      req.query.floor && FLOORS.includes(req.query.floor) ? req.query.floor : null;
    return res.json(buildSimulatedFloorHeatmap(floor));
  } catch (error) {
    return next(error);
  }
}

export async function getSimulationState(_req, res, next) {
  try {
    const allSlots = await ParkingSlot.find({}).sort({ floor: 1, slotNumber: 1 }).lean();
    const byFloor = {};
    for (const f of FLOORS) {
      const fSlots = allSlots.filter((s) => s.floor === f);
      byFloor[f] = summarizeSlots(fSlots);
    }
    return res.json({
      demoMode: true,
      simulatedTimestamp: getSimulatedTimestamp(),
      byFloor,
      slots: allSlots,
    });
  } catch (error) {
    return next(error);
  }
}

export async function applySimulation(req, res, next) {
  try {
    const { Basement, Ground, First, simulatedTimestamp } = req.body || {};
    if (simulatedTimestamp !== undefined) {
      setSimulatedTimestamp(simulatedTimestamp);
    }
    const updated = await applyFloorSimulation(
      { Basement, Ground, First },
      req.app.get("io")
    );
    return res.json({ ok: true, updated, simulatedTimestamp: getSimulatedTimestamp() });
  } catch (error) {
    return next(error);
  }
}

export async function toggleSimulationSlot(req, res, next) {
  try {
    const { slotId } = req.params;
    const slot = await toggleSingleSlot(slotId, req.app.get("io"));
    return res.json({ ok: true, slot });
  } catch (error) {
    return next(error);
  }
}

export async function predictFutureAvailability(req, res, next) {
  try {
    const { arrivalTimestamp, departureTimestamp, floor, vehicleType, isEV } = req.body || {};
    if (!arrivalTimestamp || !departureTimestamp) {
      return res.status(400).json({ message: "arrivalTimestamp and departureTimestamp are required." });
    }
    const arr = new Date(arrivalTimestamp);
    const dep = new Date(departureTimestamp);
    if (Number.isNaN(arr.getTime()) || Number.isNaN(dep.getTime()) || dep <= arr) {
      return res.status(400).json({ message: "Invalid arrival or departure date/time." });
    }

    const selectedFloor = floor && FLOORS.includes(floor) ? floor : null;
    const slotFilter = selectedFloor ? { floor: selectedFloor } : {};
    const allSlots = await ParkingSlot.find(slotFilter).sort({ floor: 1, slotNumber: 1 }).lean();
    const operationalSlots = allSlots.filter((s) => !["offline", "maintenance"].includes(s.status));

    const overlapping = await Reservation.find({
      status: { $in: ["active", "confirmed", "pending"] },
      startTime: { $lt: dep },
      endTime: { $gt: arr },
    }).select("slotId").lean();
    const reservedSet = new Set(overlapping.map((r) => String(r.slotId)));

    const eligibleSlots = operationalSlots.filter((s) => {
      if (reservedSet.has(String(s._id)) || reservedSet.has(s.slot_id)) return false;
      if (vehicleType && s.vehicleType && s.vehicleType !== vehicleType) return false;
      if (isEV && !s.isEV) return false;
      return true;
    });

    const floorBreakdown = FLOORS.map((f) => {
      const fEligible = eligibleSlots.filter((s) => s.floor === f);
      return { floor: f, reservableCount: fEligible.length };
    });
    const recommendedFloor = [...floorBreakdown].sort((a, b) => b.reservableCount - a.reservableCount)[0]?.floor || null;

    try {
      const mlForecast = await predictFutureWithFastApi({
        total_slots: operationalSlots.length || 1,
        arrival_timestamp: arrivalTimestamp,
        departure_timestamp: departureTimestamp,
        floor: selectedFloor,
      });

      return res.json({
        floor: selectedFloor || "All Floors",
        arrivalTimestamp,
        departureTimestamp,
        totalCapacity: operationalSlots.length,
        mlForecast,
        reservationEligibility: {
          reservableSlotsCount: eligibleSlots.length,
          overlappingReservationsCount: reservedSet.size,
          recommendedFloor,
          suitableSlots: eligibleSlots.slice(0, 12).map((s) => ({
            slot_id: s.slot_id,
            floor: s.floor,
            slotNumber: s.slotNumber,
            isEV: s.isEV,
            vehicleType: s.vehicleType,
            distance_from_entrance: s.distance_from_entrance,
          })),
        },
      });
    } catch (mlErr) {
      return res.status(503).json({
        message: `ML future prediction service unavailable: ${mlErr.message}`,
      });
    }
  } catch (error) {
    return next(error);
  }
}

export async function getAnomalies(_req, res, next) {
  try {
    const anomalies = await Anomaly.find({ resolved: false })
      .sort({ timestamp: -1 })
      .limit(30)
      .lean();
    return res.json(anomalies);
  } catch (error) {
    return next(error);
  }
}
