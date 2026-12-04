import ParkingSlot from "../models/ParkingSlot.js";
import Reservation from "../models/Reservation.js";
import { getActiveAreaNames } from "./slotService.js";

export async function recommendSlots({
  floor = null,
  vehicleType = "car",
  needsEV = false,
  startTime = new Date(),
  endTime = new Date(Date.now() + 60 * 60_000),
  limit = 5
} = {}) {
  const start = new Date(startTime);
  const end = new Date(endTime);

  const overlapping = await Reservation.find({
    status: "active",
    start_time: { $lt: end },
    end_time: { $gt: start }
  })
    .select("slot_id")
    .lean();

  const busySlotIds = new Set(overlapping.map((r) => r.slot_id));

  const areaNames = await getActiveAreaNames();
  const query = {
    floor: { $in: areaNames },
    status: { $nin: ["offline", "maintenance"] }
  };

  if (needsEV) {
    query.isEV = true;
  }

  const candidates = await ParkingSlot.find(query).lean();
  const isImmediate = start.getTime() <= Date.now() + 5 * 60_000;

  const scored = candidates
    .filter((slot) => {
      if (busySlotIds.has(slot.slot_id)) return false;
      const currentStatus = slot.status || slot.current_status;
      if (isImmediate && currentStatus === "occupied") return false;
      if (isImmediate && currentStatus === "reserved") return false;
      if (isImmediate && currentStatus === "ev_charging" && !needsEV) return false;
      return true;
    })
    .map((slot) => {
      let score = 100 - slot.distance_from_entrance * 0.8;
      const reasons = [];

      if (slot.distance_from_entrance <= 12) {
        reasons.push(`Close to entrance (${slot.distance_from_entrance}m)`);
      } else {
        reasons.push(`${slot.distance_from_entrance}m from entrance`);
      }

      if (floor && slot.floor === floor) {
        score += 18;
        reasons.push(`Matches preferred ${floor} floor`);
      }

      if (needsEV && slot.isEV) {
        score += 25;
        reasons.push("Equipped with EV charging");
      } else if (!needsEV && slot.isEV) {
        score -= 10;
      }

      if (slot.vehicleType === vehicleType) {
        score += 10;
        reasons.push(`Sized for ${vehicleType}`);
      }

      reasons.push("Available for selected time window");

      return {
        ...slot,
        score: Math.round(score * 10) / 10,
        reasons
      };
    })
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit);
}
