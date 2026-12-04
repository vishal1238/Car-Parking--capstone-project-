import crypto from "node:crypto";
import ParkingArea from "../models/ParkingArea.js";
import ParkingSlot from "../models/ParkingSlot.js";
import Reservation from "../models/Reservation.js";
import User from "../models/User.js";
import { FLOOR_CONFIG, SLOT_ID_PATTERN, SLOTS_PER_FLOOR } from "../config/constants.js";
import { getPricingConfig } from "./pricingService.js";
import { createNotification } from "./notificationService.js";

export function isValidSlotId(value) {
  return typeof value === "string" && SLOT_ID_PATTERN.test(value.trim());
}

export function normalizeSlotId(value) {
  return value.trim().toUpperCase();
}

export function generateBookingCode() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randomPart = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `SP-${datePart}-${randomPart}`;
}

export async function seedAdminUser() {
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@smartpark.com").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "Admin@123456";
  const adminName = process.env.ADMIN_NAME || "SmartPark Admin";

  const existing = await User.findOne({ email: adminEmail }).select("+password");
  if (!existing) {
    await User.create({
      name: adminName,
      email: adminEmail,
      password: adminPassword,
      role: "admin"
    });
    console.log(`Seeded fixed admin account: ${adminEmail}`);
    return;
  }

  let changed = false;
  if (existing.role !== "admin") {
    existing.role = "admin";
    changed = true;
  }
  if (process.env.ADMIN_PASSWORD && !(await existing.comparePassword(adminPassword))) {
    existing.password = adminPassword;
    changed = true;
  }
  if (changed) {
    await existing.save();
    console.log(`Updated fixed admin account: ${adminEmail}`);
  }
}

export async function getActiveAreaNames() {
  const areas = await ParkingArea.find().sort({ createdAt: 1 }).select("name").lean();
  return areas.length ? areas.map((a) => a.name) : FLOOR_CONFIG.map((f) => f.name);
}

export async function seedSlots() {
  const areaCount = await ParkingArea.countDocuments();
  if (areaCount === 0) {
    await ParkingArea.insertMany(
      FLOOR_CONFIG.map(({ name, prefix, label }) => ({
        name,
        label,
        prefix,
        description: `${label} parking zone`
      }))
    );
  }

  const slotCount = await ParkingSlot.countDocuments();
  if (slotCount > 0) return;

  const slots = FLOOR_CONFIG.flatMap(({ name, prefix, label }) =>
    Array.from({ length: SLOTS_PER_FLOOR }, (_, index) => {
      const number = String(index + 1).padStart(2, "0");
      const isEV = index % 9 === 0;
      const initialStatus = isEV ? "ev_charging" : "available";
      const vehicleType = index % 12 === 0 ? "van" : index % 5 === 0 ? "motorcycle" : "car";

      return {
        floor: name,
        slotNumber: number,
        slot_id: `${prefix}-${number}`,
        status: initialStatus,
        current_status: initialStatus,
        isEV,
        vehicleType,
        distance_from_entrance: ((index % 9) + 1) * 4,
        location: `${label} - ${index < 18 ? "East" : "West"} Wing`
      };
    })
  );

  await ParkingSlot.insertMany(slots);
}

async function releaseReservedSlot(slotId, now, io) {
  const slot = await ParkingSlot.findOneAndUpdate(
    { slot_id: slotId, status: "reserved" },
    { $set: { status: "available", current_status: "available", last_updated: now } },
    { new: true }
  ).lean();

  if (slot && io) {
    io.emit("slot_status_changed", slot);
  }
}

export async function expireReservations(io) {
  const now = new Date();
  const config = await getPricingConfig();

  // 1. Complete reservations whose end_time has passed
  const ended = await Reservation.find({
    status: "active",
    end_time: { $lte: now }
  }).lean();

  if (ended.length) {
    await Reservation.updateMany(
      { _id: { $in: ended.map((r) => r._id) } },
      { $set: { status: "completed" } }
    );
    const uniqueSlotIds = [...new Set(ended.map((r) => r.slot_id))];
    for (const slotId of uniqueSlotIds) {
      await releaseReservedSlot(slotId, now, io);
    }
  }

  // 2. Auto-cancel unpaid reservations past unpaidExpiryMinutes
  const unpaidCutoff = new Date(
    now.getTime() - (config.unpaidExpiryMinutes || 10) * 60_000
  );
  const expiredUnpaid = await Reservation.find({
    status: "active",
    paymentStatus: "pending",
    createdAt: { $lte: unpaidCutoff }
  }).lean();

  for (const reservation of expiredUnpaid) {
    await Reservation.updateOne(
      { _id: reservation._id, status: "active" },
      {
        $set: {
          status: "cancelled",
          cancelledAt: now,
          cancellationReason: "Unpaid booking expired automatically"
        }
      }
    );
    await releaseReservedSlot(reservation.slot_id, now, io);
    await createNotification(
      {
        userId: reservation.user_id,
        type: "booking_cancelled",
        title: "Unpaid booking expired",
        message: `Reservation ${reservation.bookingCode} for slot ${reservation.slot_id} was cancelled because payment was not completed in time.`,
        metadata: { reservationId: reservation._id, slot_id: reservation.slot_id }
      },
      io
    );
    if (io) io.emit("reservation_cancelled", { ...reservation, status: "cancelled" });
  }

  // 3. Mark no-show reservations if grace period elapsed and slot is still not occupied
  const graceCutoff = new Date(
    now.getTime() - (config.gracePeriodMinutes || 15) * 60_000
  );
  const graceCandidates = await Reservation.find({
    status: "active",
    start_time: { $lte: graceCutoff },
    end_time: { $gt: now }
  }).lean();

  for (const reservation of graceCandidates) {
    const slot = await ParkingSlot.findOne({ slot_id: reservation.slot_id }).lean();
    if (!slot || slot.status === "occupied") continue;

    await Reservation.updateOne(
      { _id: reservation._id, status: "active" },
      {
        $set: {
          status: "no_show",
          cancelledAt: now,
          cancellationReason: "No-show after grace period"
        }
      }
    );
    await releaseReservedSlot(reservation.slot_id, now, io);
    await createNotification(
      {
        userId: reservation.user_id,
        type: "no_show",
        title: "Reservation marked as no-show",
        message: `Reservation ${reservation.bookingCode} for slot ${reservation.slot_id} expired after the ${config.gracePeriodMinutes}-minute grace period.`,
        metadata: { reservationId: reservation._id, slot_id: reservation.slot_id }
      },
      io
    );
    if (io) io.emit("reservation_cancelled", { ...reservation, status: "no_show" });
  }

  // 4. Send expiry reminder 15 minutes before end_time
  const reminderWindow = new Date(now.getTime() + 15 * 60_000);
  const endingSoon = await Reservation.find({
    status: "active",
    reminderSent: { $ne: true },
    end_time: { $gt: now, $lte: reminderWindow }
  }).lean();

  for (const reservation of endingSoon) {
    await Reservation.updateOne(
      { _id: reservation._id },
      { $set: { reminderSent: true } }
    );
    await createNotification(
      {
        userId: reservation.user_id,
        type: "expiry_reminder",
        title: "Parking session ending soon",
        message: `Your reservation ${reservation.bookingCode} for slot ${reservation.slot_id} ends within 15 minutes.`,
        metadata: { reservationId: reservation._id, slot_id: reservation.slot_id }
      },
      io
    );
  }
}

export async function hasOverlappingReservation(
  slotId,
  startTime,
  endTime,
  excludeReservationId = null
) {
  const query = {
    slot_id: slotId,
    status: "active",
    start_time: { $lt: endTime },
    end_time: { $gt: startTime }
  };
  if (excludeReservationId) {
    query._id = { $ne: excludeReservationId };
  }
  return Boolean(await Reservation.exists(query));
}

export function startReservationScheduler(io) {
  const timer = setInterval(() => {
    expireReservations(io).catch((error) => {
      console.error("Reservation scheduler error:", error);
    });
  }, 30_000);
  timer.unref();
  return timer;
}
