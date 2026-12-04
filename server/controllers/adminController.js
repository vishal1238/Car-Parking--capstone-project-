import Anomaly from "../models/Anomaly.js";
import AuditLog from "../models/AuditLog.js";
import Feedback from "../models/Feedback.js";
import IoTDevice from "../models/IoTDevice.js";
import ParkingArea from "../models/ParkingArea.js";
import ParkingSlot from "../models/ParkingSlot.js";
import PricingConfig from "../models/PricingConfig.js";
import Reservation from "../models/Reservation.js";
import SupportTicket from "../models/SupportTicket.js";
import UnauthorizedAlert from "../models/UnauthorizedAlert.js";
import User from "../models/User.js";
import { FLOORS } from "../config/constants.js";
import { generateDemandHeatmap, generateOccupancyForecast } from "../services/mlService.js";
import { getPricingConfig } from "../services/pricingService.js";
import {
  getActiveAreaNames,
  isValidSlotId,
  normalizeSlotId
} from "../services/slotService.js";

async function writeAudit(req, action, targetType, targetId = "", details = {}) {
  await AuditLog.create({
    actorId: req.user._id,
    actorEmail: req.user.email,
    action,
    targetType,
    targetId,
    details,
    ip: req.ip || ""
  });
}

function buildDateRange(dateStr) {
  const base = dateStr ? new Date(dateStr) : new Date();
  if (Number.isNaN(base.getTime())) return null;
  const start = new Date(base);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

export async function getAdminOverview(req, res, next) {
  try {
    const { floor, date, vehicleType } = req.query;

    const activeAreas = await getActiveAreaNames();
    const slotFilter = { floor: { $in: activeAreas } };
    if (floor && activeAreas.includes(floor)) slotFilter.floor = floor;
    if (vehicleType && ["car", "motorcycle", "van"].includes(vehicleType)) {
      slotFilter.vehicleType = vehicleType;
    }

    const range = buildDateRange(date) || buildDateRange();
    const resFilter = {
      createdAt: { $gte: range.start, $lt: range.end }
    };
    if (floor && activeAreas.includes(floor)) resFilter.floor = floor;
    if (vehicleType && ["car", "motorcycle", "van"].includes(vehicleType)) {
      resFilter.vehicleType = vehicleType;
    }

    const [
      slots,
      todayReservations,
      devices,
      unresolvedAlerts,
      unresolvedAnomalies,
      forecast,
      heatmapData,
      totalUsers,
      totalReservations,
      totalQueries,
      pendingQueries,
      resolvedQueries,
      allFeedback
    ] = await Promise.all([
      ParkingSlot.find(slotFilter).lean(),
      Reservation.find(resFilter).sort({ createdAt: -1 }).lean(),
      IoTDevice.find().sort({ deviceId: 1 }).lean(),
      UnauthorizedAlert.find({ resolved: false }).sort({ detectedAt: -1 }).lean(),
      Anomaly.find({ resolved: false }).sort({ timestamp: -1 }).lean(),
      generateOccupancyForecast(floor && FLOORS.includes(floor) ? floor : null),
      generateDemandHeatmap(),
      User.countDocuments(),
      Reservation.countDocuments(),
      SupportTicket.countDocuments(),
      SupportTicket.countDocuments({ status: { $in: ["open", "in_progress"] } }),
      SupportTicket.countDocuments({ status: "resolved" }),
      Feedback.find().select("rating").lean()
    ]);

    const averageRating = allFeedback.length
      ? Math.round(
          (allFeedback.reduce((sum, f) => sum + f.rating, 0) / allFeedback.length) *
            100
        ) / 100
      : 0;

    const statusOf = (s) => s.status || s.current_status;
    const total = slots.length;
    const available = slots.filter((s) => statusOf(s) === "available").length;
    const occupied = slots.filter((s) => statusOf(s) === "occupied").length;
    const reserved = slots.filter((s) => statusOf(s) === "reserved").length;
    const evCharging = slots.filter((s) => statusOf(s) === "ev_charging").length;
    const offline = slots.filter((s) =>
      ["offline", "maintenance"].includes(statusOf(s))
    ).length;

    const todayRevenue = todayReservations
      .filter((r) => r.paymentStatus === "paid")
      .reduce((sum, r) => sum + (r.pricing?.totalAmount || 0), 0);

    return res.json({
      platform: {
        totalUsers,
        totalReservations,
        totalQueries,
        pendingQueries,
        resolvedQueries,
        averageRating,
        feedbackCount: allFeedback.length
      },
      slots: {
        total,
        available,
        occupied,
        reserved,
        evCharging,
        offline,
        occupancyPct: total ? Math.round((occupied / total) * 100) : 0
      },
      today: {
        reservationsCount: todayReservations.length,
        revenue: todayRevenue,
        reservations: todayReservations.slice(0, 30)
      },
      hardware: {
        devices,
        onlineDevices: devices.filter((d) => d.status === "online").length,
        offlineDevices: devices.filter((d) => d.status === "offline").length,
        unresolvedAnomalies
      },
      unauthorizedAlerts: unresolvedAlerts,
      peakHours: heatmapData.peakHours || [],
      forecast
    });
  } catch (error) {
    return next(error);
  }
}

export async function updatePricingConfig(req, res, next) {
  try {
    const allowedFields = [
      "currency",
      "baseRatePerHour",
      "vehicleMultipliers",
      "peakHours",
      "peakMultiplier",
      "weekendMultiplier",
      "evFlatFee",
      "gracePeriodMinutes",
      "unpaidExpiryMinutes",
      "freeCancellationMinutesBeforeStart"
    ];

    const updates = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    const config = await PricingConfig.findOneAndUpdate(
      { key: "default" },
      { $set: updates },
      { upsert: true, new: true, runValidators: true }
    ).lean();

    await writeAudit(req, "UPDATE_PRICING_CONFIG", "PricingConfig", "default", updates);
    return res.json(config);
  } catch (error) {
    return next(error);
  }
}

export async function adminUpdateSlotStatus(req, res, next) {
  try {
    const { slotId } = req.params;
    const { status } = req.body;
    const allowed = ["available", "occupied", "reserved", "ev_charging", "offline", "maintenance"];

    if (!isValidSlotId(slotId) || !allowed.includes(status)) {
      return res.status(400).json({ message: "Valid slotId and status are required" });
    }

    const cleanId = normalizeSlotId(slotId);
    const slot = await ParkingSlot.findOneAndUpdate(
      { slot_id: cleanId },
      { $set: { status, current_status: status, last_updated: new Date() } },
      { new: true }
    ).lean();

    if (!slot) {
      return res.status(404).json({ message: "Slot not found" });
    }

    await writeAudit(req, "UPDATE_SLOT_STATUS", "ParkingSlot", cleanId, { status });
    req.app.get("io").emit("slot_status_changed", slot);
    return res.json(slot);
  } catch (error) {
    return next(error);
  }
}

export async function exportReservationsCsv(req, res, next) {
  try {
    const { floor, date, vehicleType } = req.query;
    const filter = {};
    if (floor && FLOORS.includes(floor)) filter.floor = floor;
    if (vehicleType && ["car", "motorcycle", "van"].includes(vehicleType)) {
      filter.vehicleType = vehicleType;
    }
    if (date) {
      const range = buildDateRange(date);
      if (range) filter.createdAt = { $gte: range.start, $lt: range.end };
    }

    const reservations = await Reservation.find(filter)
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    const headers = [
      "BookingCode",
      "Slot",
      "Floor",
      "UserName",
      "VehicleNumber",
      "VehicleType",
      "StartTime",
      "EndTime",
      "Status",
      "PaymentStatus",
      "TotalAmount",
      "Currency"
    ];

    const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = reservations.map((r) =>
      [
        r.bookingCode,
        r.slot_id,
        r.floor || "",
        r.user_name,
        r.vehicle_number,
        r.vehicleType || "car",
        new Date(r.start_time).toISOString(),
        new Date(r.end_time).toISOString(),
        r.status,
        r.paymentStatus,
        r.pricing?.totalAmount ?? 0,
        r.pricing?.currency ?? "INR"
      ]
        .map(escapeCsv)
        .join(",")
    );

    const csv = [headers.join(","), ...rows].join("\n");
    await writeAudit(req, "EXPORT_RESERVATIONS_CSV", "Report", "reservations", {
      count: reservations.length
    });

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="smartpark-report.csv"');
    return res.send(csv);
  } catch (error) {
    return next(error);
  }
}

export async function getAuditLogs(_req, res, next) {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(50).lean();
    return res.json(logs);
  } catch (error) {
    return next(error);
  }
}

export async function getAdminPricingConfig(_req, res, next) {
  try {
    return res.json(await getPricingConfig());
  } catch (error) {
    return next(error);
  }
}

export async function createParkingArea(req, res, next) {
  try {
    const { name, label, prefix, description = "", initialSlots = 0 } = req.body;
    if (!name?.trim() || !label?.trim() || !prefix?.trim()) {
      return res.status(400).json({ message: "Area name, label, and prefix are required" });
    }

    const cleanName = name.trim();
    const cleanPrefix = prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
    if (!cleanPrefix) {
      return res.status(400).json({ message: "Prefix must contain letters or numbers" });
    }

    if (await ParkingArea.exists({ name: cleanName })) {
      return res.status(409).json({ message: "Parking area already exists" });
    }

    const area = await ParkingArea.create({
      name: cleanName,
      label: label.trim(),
      prefix: cleanPrefix,
      description: description.trim()
    });

    const count = Math.min(60, Math.max(0, Number(initialSlots) || 0));
    if (count > 0) {
      const slots = Array.from({ length: count }, (_, idx) => {
        const number = String(idx + 1).padStart(2, "0");
        return {
          floor: area.name,
          slotNumber: number,
          slot_id: `${cleanPrefix}-${number}`,
          status: "available",
          current_status: "available",
          isEV: false,
          vehicleType: "car",
          distance_from_entrance: (idx + 1) * 4,
          location: `${area.label} - Bay ${number}`
        };
      });
      await ParkingSlot.insertMany(slots);
    }

    await writeAudit(req, "CREATE_PARKING_AREA", "ParkingArea", area.name, {
      prefix: cleanPrefix,
      initialSlots: count
    });
    req.app.get("io").emit("parking_areas_changed", area);

    return res.status(201).json(area);
  } catch (error) {
    return next(error);
  }
}

export async function deleteParkingArea(req, res, next) {
  try {
    const area = await ParkingArea.findById(req.params.id);
    if (!area) {
      return res.status(404).json({ message: "Parking area not found" });
    }

    const activeBooking = await Reservation.exists({
      floor: area.name,
      status: "active",
      end_time: { $gt: new Date() }
    });
    if (activeBooking) {
      return res.status(409).json({
        message: "Cannot delete parking area while active reservations exist"
      });
    }

    await ParkingSlot.deleteMany({ floor: area.name });
    await ParkingArea.deleteOne({ _id: area._id });

    await writeAudit(req, "DELETE_PARKING_AREA", "ParkingArea", area.name, {});
    req.app.get("io").emit("parking_areas_changed", { deleted: area.name });

    return res.json({ status: "deleted", name: area.name });
  } catch (error) {
    return next(error);
  }
}

export async function createParkingSlot(req, res, next) {
  try {
    const {
      floor,
      slotNumber,
      slot_id,
      location,
      distance_from_entrance = 10,
      vehicleType = "car",
      isEV = false
    } = req.body;

    if (!floor?.trim() || !slotNumber?.trim() || !isValidSlotId(slot_id)) {
      return res.status(400).json({
        message: "Valid floor, slotNumber, and slot_id (e.g. B-37) are required"
      });
    }

    const cleanId = normalizeSlotId(slot_id);
    if (await ParkingSlot.exists({ slot_id: cleanId })) {
      return res.status(409).json({ message: `Slot ${cleanId} already exists` });
    }

    const area = await ParkingArea.findOne({ name: floor.trim() }).lean();
    if (!area) {
      return res.status(404).json({ message: `Parking area "${floor}" not found` });
    }

    const slot = await ParkingSlot.create({
      floor: area.name,
      slotNumber: slotNumber.trim(),
      slot_id: cleanId,
      location: location?.trim() || `${area.label} - Bay ${slotNumber.trim()}`,
      distance_from_entrance: Math.max(0, Number(distance_from_entrance) || 0),
      vehicleType: ["car", "motorcycle", "van"].includes(vehicleType) ? vehicleType : "car",
      isEV: Boolean(isEV),
      status: Boolean(isEV) ? "ev_charging" : "available",
      current_status: Boolean(isEV) ? "ev_charging" : "available"
    });

    await writeAudit(req, "CREATE_PARKING_SLOT", "ParkingSlot", cleanId, { floor: area.name });
    req.app.get("io").emit("slot_status_changed", slot.toObject());
    req.app.get("io").emit("parking_areas_changed", { floor: area.name });

    return res.status(201).json(slot);
  } catch (error) {
    return next(error);
  }
}

export async function updateParkingSlot(req, res, next) {
  try {
    const { slotId } = req.params;
    if (!isValidSlotId(slotId)) {
      return res.status(400).json({ message: "Valid slotId is required" });
    }
    const cleanId = normalizeSlotId(slotId);
    const updates = { last_updated: new Date() };

    if (req.body.location !== undefined) updates.location = String(req.body.location).trim();
    if (req.body.distance_from_entrance !== undefined) {
      updates.distance_from_entrance = Math.max(0, Number(req.body.distance_from_entrance) || 0);
    }
    if (["car", "motorcycle", "van"].includes(req.body.vehicleType)) {
      updates.vehicleType = req.body.vehicleType;
    }
    if (req.body.isEV !== undefined) {
      updates.isEV = Boolean(req.body.isEV);
    }
    if (
      ["available", "occupied", "reserved", "ev_charging", "offline", "maintenance"].includes(
        req.body.status
      )
    ) {
      updates.status = req.body.status;
      updates.current_status = req.body.status;
    }

    const slot = await ParkingSlot.findOneAndUpdate(
      { slot_id: cleanId },
      { $set: updates },
      { new: true }
    ).lean();

    if (!slot) {
      return res.status(404).json({ message: "Parking slot not found" });
    }

    await writeAudit(req, "UPDATE_PARKING_SLOT", "ParkingSlot", cleanId, updates);
    req.app.get("io").emit("slot_status_changed", slot);

    return res.json(slot);
  } catch (error) {
    return next(error);
  }
}

export async function deleteParkingSlot(req, res, next) {
  try {
    const { slotId } = req.params;
    if (!isValidSlotId(slotId)) {
      return res.status(400).json({ message: "Valid slotId is required" });
    }
    const cleanId = normalizeSlotId(slotId);

    const activeRes = await Reservation.exists({
      slot_id: cleanId,
      status: "active",
      end_time: { $gt: new Date() }
    });
    if (activeRes) {
      return res.status(409).json({
        message: "Cannot delete a slot with an active reservation"
      });
    }

    const deleted = await ParkingSlot.findOneAndDelete({ slot_id: cleanId }).lean();
    if (!deleted) {
      return res.status(404).json({ message: "Parking slot not found" });
    }

    await writeAudit(req, "DELETE_PARKING_SLOT", "ParkingSlot", cleanId, {});
    req.app.get("io").emit("parking_areas_changed", { deletedSlot: cleanId });

    return res.json({ status: "deleted", slot_id: cleanId });
  } catch (error) {
    return next(error);
  }
}
