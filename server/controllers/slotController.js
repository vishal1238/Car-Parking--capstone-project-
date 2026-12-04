import ParkingArea from "../models/ParkingArea.js";
import ParkingSlot from "../models/ParkingSlot.js";
import {
  expireReservations,
  getActiveAreaNames,
  isValidSlotId,
  normalizeSlotId
} from "../services/slotService.js";
import { recommendSlots } from "../services/recommendationService.js";

function summarizeSlots(items) {
  const statusOf = (slot) => slot.status || slot.current_status;
  return {
    total: items.length,
    occupied: items.filter((slot) => statusOf(slot) === "occupied").length,
    available: items.filter((slot) => statusOf(slot) === "available").length,
    reserved: items.filter((slot) => statusOf(slot) === "reserved").length,
    ev_charging: items.filter((slot) => statusOf(slot) === "ev_charging").length,
    offline: items.filter((slot) => ["offline", "maintenance"].includes(statusOf(slot))).length
  };
}

export async function getParkingAreas(_req, res, next) {
  try {
    const areas = await ParkingArea.find().sort({ createdAt: 1 }).lean();
    return res.json(areas);
  } catch (error) {
    return next(error);
  }
}

export async function getSlots(req, res, next) {
  try {
    await expireReservations(req.app.get("io"));
    const filter = {};
    if (req.query.floor?.trim()) {
      filter.floor = req.query.floor.trim();
    }
    if (req.query.vehicleType && ["car", "motorcycle", "van"].includes(req.query.vehicleType)) {
      filter.vehicleType = req.query.vehicleType;
    }
    const slots = await ParkingSlot.find(filter).sort({ floor: 1, slotNumber: 1 }).lean();
    return res.json(slots);
  } catch (error) {
    return next(error);
  }
}

export async function getSlotsSummary(req, res, next) {
  try {
    await expireReservations(req.app.get("io"));
    const areaNames = await getActiveAreaNames();
    const slots = await ParkingSlot.find({ floor: { $in: areaNames } })
      .select("floor status current_status")
      .lean();

    const floorsSummary = Object.fromEntries(
      areaNames.map((floor) => [
        floor,
        summarizeSlots(slots.filter((slot) => slot.floor === floor))
      ])
    );

    return res.json({
      overall: summarizeSlots(slots),
      floors: floorsSummary
    });
  } catch (error) {
    return next(error);
  }
}

export async function getRecommendedSlot(req, res, next) {
  try {
    await expireReservations(req.app.get("io"));

    const floor = req.query.floor?.trim() || null;
    const vehicleType = ["car", "motorcycle", "van"].includes(req.query.vehicleType)
      ? req.query.vehicleType
      : "car";
    const needsEV = req.query.needsEV === "true";

    const startTime = req.query.start_time ? new Date(req.query.start_time) : new Date();
    const endTime = req.query.end_time
      ? new Date(req.query.end_time)
      : new Date(startTime.getTime() + 60 * 60_000);

    const alternatives = await recommendSlots({
      floor,
      vehicleType,
      needsEV,
      startTime,
      endTime,
      limit: 5
    });

    return res.json({
      recommendation: alternatives[0] || null,
      alternatives
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateSlotStatus(req, res, next) {
  try {
    const { slotId } = req.params;
    const { status } = req.body;
    const allowed = ["available", "occupied", "reserved", "ev_charging", "offline", "maintenance"];

    if (!isValidSlotId(slotId) || !allowed.includes(status)) {
      return res.status(400).json({ message: "Valid slot ID and status are required" });
    }

    const slot = await ParkingSlot.findOneAndUpdate(
      { slot_id: normalizeSlotId(slotId) },
      { $set: { status, current_status: status, last_updated: new Date() } },
      { new: true }
    ).lean();

    if (!slot) {
      return res.status(404).json({ message: "Parking slot not found" });
    }

    req.app.get("io").emit("slot_status_changed", slot);
    return res.json(slot);
  } catch (error) {
    return next(error);
  }
}
