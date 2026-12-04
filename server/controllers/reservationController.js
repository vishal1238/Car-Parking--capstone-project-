import mongoose from "mongoose";
import ParkingSlot from "../models/ParkingSlot.js";
import Reservation from "../models/Reservation.js";
import { FLOORS } from "../config/constants.js";
import { calculatePrice, getPricingConfig } from "../services/pricingService.js";
import { createNotification } from "../services/notificationService.js";
import {
  expireReservations,
  generateBookingCode,
  getActiveAreaNames,
  hasOverlappingReservation,
  isValidSlotId,
  normalizeSlotId
} from "../services/slotService.js";

function parseTimeWindow({ start_time, end_time, duration_minutes }) {
  const now = new Date();
  const start = start_time ? new Date(start_time) : now;
  if (Number.isNaN(start.getTime())) {
    return { error: "Invalid start time" };
  }

  let end;
  if (end_time) {
    end = new Date(end_time);
    if (Number.isNaN(end.getTime())) {
      return { error: "Invalid end time" };
    }
  } else {
    const duration = Number(duration_minutes);
    if (!Number.isInteger(duration) || duration < 15 || duration > 24 * 60) {
      return { error: "Duration must be between 15 and 1440 minutes" };
    }
    end = new Date(start.getTime() + duration * 60_000);
  }

  const diffMinutes = Math.round((end.getTime() - start.getTime()) / 60_000);
  if (diffMinutes < 15 || diffMinutes > 24 * 60) {
    return { error: "Booking duration must be between 15 minutes and 24 hours" };
  }

  if (start.getTime() < now.getTime() - 5 * 60_000) {
    return { error: "Start time cannot be in the past" };
  }

  return { start, end };
}

export async function getAvailabilityForWindow(req, res, next) {
  try {
    await expireReservations(req.app.get("io"));

    const parsed = parseTimeWindow({
      start_time: req.query.start_time,
      end_time: req.query.end_time,
      duration_minutes: req.query.duration_minutes || 60
    });
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    const { start, end } = parsed;
    const activeAreas = await getActiveAreaNames();
    const filter = { floor: { $in: activeAreas } };
    if (req.query.floor?.trim()) {
      filter.floor = req.query.floor.trim();
    }

    const [slots, overlapping, config] = await Promise.all([
      ParkingSlot.find(filter).sort({ floor: 1, slotNumber: 1 }).lean(),
      Reservation.find({
        status: "active",
        start_time: { $lt: end },
        end_time: { $gt: start }
      })
        .select("slot_id")
        .lean(),
      getPricingConfig()
    ]);

    const busyIds = new Set(overlapping.map((r) => r.slot_id));
    const isImmediate = start.getTime() <= Date.now() + 5 * 60_000;
    const vehicleType = ["car", "motorcycle", "van"].includes(req.query.vehicleType)
      ? req.query.vehicleType
      : "car";
    const needsEV = req.query.needsEV === "true";

    const quote = calculatePrice({
      startTime: start,
      endTime: end,
      vehicleType,
      needsEV,
      config
    });

    const enriched = slots.map((slot) => {
      const currentStatus = slot.status || slot.current_status;
      const blockedByHardware = ["offline", "maintenance"].includes(currentStatus);
      const blockedNow =
        isImmediate &&
        (currentStatus === "occupied" ||
          currentStatus === "reserved" ||
          (currentStatus === "ev_charging" && !needsEV));
      const availableForWindow =
        !blockedByHardware && !blockedNow && !busyIds.has(slot.slot_id);

      return { ...slot, availableForWindow };
    });

    return res.json({ start_time: start, end_time: end, quote, slots: enriched });
  } catch (error) {
    return next(error);
  }
}

export async function getPriceQuote(req, res, next) {
  try {
    const parsed = parseTimeWindow(req.body);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }
    const vehicleType = ["car", "motorcycle", "van"].includes(req.body.vehicleType)
      ? req.body.vehicleType
      : "car";
    const needsEV = Boolean(req.body.needsEV);
    const config = await getPricingConfig();

    const quote = calculatePrice({
      startTime: parsed.start,
      endTime: parsed.end,
      vehicleType,
      needsEV,
      config
    });

    return res.json(quote);
  } catch (error) {
    return next(error);
  }
}

export async function getActiveReservations(req, res, next) {
  try {
    await expireReservations(req.app.get("io"));
    const reservations = await Reservation.find({
      status: "active",
      end_time: { $gt: new Date() }
    })
      .select("slot_id start_time end_time status")
      .sort({ start_time: 1 })
      .lean();
    return res.json(reservations);
  } catch (error) {
    return next(error);
  }
}

export async function getReservationHistory(req, res, next) {
  try {
    await expireReservations(req.app.get("io"));

    const filter = { user_id: req.user._id };

    const now = new Date();
    if (req.query.filter === "upcoming") {
      filter.status = "active";
      filter.start_time = { $gt: now };
    } else if (req.query.filter === "active") {
      filter.status = "active";
      filter.start_time = { $lte: now };
      filter.end_time = { $gt: now };
    } else if (["completed", "cancelled", "no_show"].includes(req.query.filter)) {
      filter.status = req.query.filter;
    }

    const reservations = await Reservation.find(filter)
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return res.json(reservations);
  } catch (error) {
    return next(error);
  }
}

export async function createReservation(req, res, next) {
  try {
    const io = req.app.get("io");
    await expireReservations(io);

    const {
      slot_id,
      user_name,
      vehicle_number,
      vehicle_type = "car",
      needs_ev = false,
      payment_status = "paid",
      start_time,
      end_time,
      duration_minutes
    } = req.body;

    if (!isValidSlotId(slot_id) || !user_name?.trim() || !vehicle_number?.trim()) {
      return res.status(400).json({
        message: "Valid slot, user name, and vehicle number are required"
      });
    }

    const parsed = parseTimeWindow({ start_time, end_time, duration_minutes });
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    const { start, end } = parsed;
    const id = normalizeSlotId(slot_id);
    const slot = await ParkingSlot.findOne({ slot_id: id });
    if (!slot) {
      return res.status(404).json({ message: "Parking slot not found" });
    }

    if (["offline", "maintenance"].includes(slot.status)) {
      return res.status(409).json({ message: `Slot ${id} is currently ${slot.status}` });
    }

    const isImmediate = start.getTime() <= Date.now() + 5 * 60_000;
    const needsEV = Boolean(needs_ev);

    if (isImmediate) {
      const allowedImmediateStatuses = needsEV
        ? ["available", "ev_charging"]
        : ["available"];
      if (!allowedImmediateStatuses.includes(slot.status)) {
        return res.status(409).json({ message: "Slot is not available right now" });
      }
    }

    if (await hasOverlappingReservation(id, start, end)) {
      return res.status(409).json({
        message: "Slot is already reserved for the selected time window"
      });
    }

    if (isImmediate) {
      const updatedSlot = await ParkingSlot.findOneAndUpdate(
        {
          slot_id: id,
          status: { $in: needsEV ? ["available", "ev_charging"] : ["available"] }
        },
        { $set: { status: "reserved", current_status: "reserved", last_updated: new Date() } },
        { new: true }
      );
      if (!updatedSlot) {
        return res.status(409).json({ message: "Slot is no longer available" });
      }
      io.emit("slot_status_changed", updatedSlot.toObject());
    }

    const vehicleType = ["car", "motorcycle", "van"].includes(vehicle_type)
      ? vehicle_type
      : "car";
    const config = await getPricingConfig();
    const pricing = calculatePrice({
      startTime: start,
      endTime: end,
      vehicleType,
      needsEV,
      config
    });

    const reservation = await Reservation.create({
      bookingCode: generateBookingCode(),
      user_id: req.user._id,
      slot_id: id,
      floor: slot.floor,
      user_name: user_name.trim(),
      vehicle_number: vehicle_number.trim().toUpperCase(),
      vehicleType,
      needsEV,
      start_time: start,
      end_time: end,
      paymentStatus: payment_status === "pending" ? "pending" : "paid",
      pricing
    });

    await createNotification(
      {
        userId: req.user._id,
        type: "booking_confirmed",
        title: "Reservation confirmed",
        message: `Booking ${reservation.bookingCode} confirmed for slot ${id} (${slot.floor}). Total: ${pricing.currency} ${pricing.totalAmount}.`,
        metadata: { reservationId: reservation._id, bookingCode: reservation.bookingCode, slot_id: id }
      },
      io
    );

    io.emit("reservation_created", reservation.toObject());
    return res.status(201).json(reservation);
  } catch (error) {
    return next(error);
  }
}

export async function modifyReservation(req, res, next) {
  try {
    const io = req.app.get("io");
    await expireReservations(io);

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid reservation ID" });
    }

    const reservation = await Reservation.findOne({
      _id: req.params.id,
      user_id: req.user._id,
      status: "active"
    });

    if (!reservation) {
      return res.status(404).json({ message: "Active reservation not found" });
    }

    const { start_time, end_time, vehicle_number } = req.body;
    const parsed = parseTimeWindow({
      start_time: start_time || reservation.start_time,
      end_time: end_time || reservation.end_time
    });
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    if (
      await hasOverlappingReservation(
        reservation.slot_id,
        parsed.start,
        parsed.end,
        reservation._id
      )
    ) {
      return res.status(409).json({
        message: "Slot is already reserved during the requested new time window"
      });
    }

    const config = await getPricingConfig();
    const pricing = calculatePrice({
      startTime: parsed.start,
      endTime: parsed.end,
      vehicleType: reservation.vehicleType,
      needsEV: reservation.needsEV,
      config
    });

    reservation.start_time = parsed.start;
    reservation.end_time = parsed.end;
    if (vehicle_number?.trim()) {
      reservation.vehicle_number = vehicle_number.trim().toUpperCase();
    }
    reservation.pricing = pricing;
    await reservation.save();

    await createNotification(
      {
        userId: req.user._id,
        type: "booking_modified",
        title: "Reservation updated",
        message: `Booking ${reservation.bookingCode} for slot ${reservation.slot_id} was updated. New total: ${pricing.currency} ${pricing.totalAmount}.`,
        metadata: { reservationId: reservation._id, slot_id: reservation.slot_id }
      },
      io
    );

    io.emit("reservation_updated", reservation.toObject());
    return res.json(reservation);
  } catch (error) {
    return next(error);
  }
}

export async function cancelReservation(req, res, next) {
  try {
    const io = req.app.get("io");
    await expireReservations(io);

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid reservation ID" });
    }

    const reservation = await Reservation.findOne({
      _id: req.params.id,
      status: "active",
      user_id: req.user._id
    });

    if (!reservation) {
      return res.status(404).json({ message: "Active reservation not found" });
    }

    const config = await getPricingConfig();
    const minutesUntilStart =
      (new Date(reservation.start_time).getTime() - Date.now()) / 60_000;
    const eligibleForRefund =
      reservation.paymentStatus === "paid" &&
      minutesUntilStart >= (config.freeCancellationMinutesBeforeStart || 30);

    reservation.status = "cancelled";
    reservation.cancelledAt = new Date();
    reservation.cancellationReason =
      req.body?.reason?.trim() || "Cancelled by user";
    if (eligibleForRefund) {
      reservation.paymentStatus = "refunded";
    }
    await reservation.save();

    const slot = await ParkingSlot.findOneAndUpdate(
      { slot_id: reservation.slot_id, status: "reserved" },
      {
        $set: {
          status: "available",
          current_status: "available",
          last_updated: new Date()
        }
      },
      { new: true }
    );

    if (slot) {
      io.emit("slot_status_changed", slot.toObject());
    }

    await createNotification(
      {
        userId: req.user._id,
        type: "booking_cancelled",
        title: "Reservation cancelled",
        message: `Booking ${reservation.bookingCode} for slot ${reservation.slot_id} was cancelled.${eligibleForRefund ? " A full refund has been marked." : ""}`,
        metadata: { reservationId: reservation._id, slot_id: reservation.slot_id }
      },
      io
    );

    io.emit("reservation_cancelled", reservation.toObject());
    return res.json(reservation);
  } catch (error) {
    return next(error);
  }
}
