import ParkingSlot from "../models/ParkingSlot.js";
import Reservation from "../models/Reservation.js";
import { createNotification } from "../services/notificationService.js";
import { calculatePrice, getPricingConfig } from "../services/pricingService.js";
import {
  createRazorpayOrder,
  getRazorpayCredentials,
  isRazorpayConfigured,
  verifyRazorpaySignature
} from "../services/razorpayService.js";
import {
  expireReservations,
  generateBookingCode,
  hasOverlappingReservation,
  isValidSlotId,
  normalizeSlotId
} from "../services/slotService.js";

function validateWindow(start_time, end_time) {
  const now = new Date();
  const start = new Date(start_time);
  const end = new Date(end_time);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { error: "Valid start and end times are required" };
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

export function getPaymentConfig(_req, res) {
  const { keyId } = getRazorpayCredentials();
  return res.json({
    enabled: isRazorpayConfigured(),
    keyId: isRazorpayConfigured() ? keyId : null
  });
}

export async function createOrder(req, res, next) {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(503).json({
        message: "Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server/.env."
      });
    }

    const io = req.app.get("io");
    await expireReservations(io);

    const { slot_id, start_time, end_time, vehicle_type = "car", needs_ev = false } =
      req.body;

    if (!isValidSlotId(slot_id)) {
      return res.status(400).json({ message: "Valid slot_id is required" });
    }

    const parsed = validateWindow(start_time, end_time);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    const { start, end } = parsed;
    const id = normalizeSlotId(slot_id);
    const slot = await ParkingSlot.findOne({ slot_id: id }).lean();
    if (!slot) {
      return res.status(404).json({ message: "Parking slot not found" });
    }
    if (["offline", "maintenance"].includes(slot.status)) {
      return res.status(409).json({ message: `Slot ${id} is currently ${slot.status}` });
    }

    const isImmediate = start.getTime() <= Date.now() + 5 * 60_000;
    const needsEV = Boolean(needs_ev);
    if (isImmediate) {
      const allowed = needsEV ? ["available", "ev_charging"] : ["available"];
      if (!allowed.includes(slot.status)) {
        return res.status(409).json({ message: "Slot is not available right now" });
      }
    }

    if (await hasOverlappingReservation(id, start, end)) {
      return res.status(409).json({
        message: "Slot is already reserved for the selected time window"
      });
    }

    const vehicleType = ["car", "motorcycle", "van"].includes(vehicle_type)
      ? vehicle_type
      : "car";
    const config = await getPricingConfig();
    const quote = calculatePrice({
      startTime: start,
      endTime: end,
      vehicleType,
      needsEV,
      config
    });

    const receipt = `sp_${Date.now()}_${id}`;
    const { order, keyId } = await createRazorpayOrder({
      amountInSmallestUnit: quote.totalAmount * 100,
      currency: quote.currency || "INR",
      receipt,
      notes: { slot_id: id, userId: String(req.user._id) }
    });

    return res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId,
      quote
    });
  } catch (error) {
    return next(error);
  }
}

export async function verifyAndBook(req, res, next) {
  try {
    const io = req.app.get("io");
    await expireReservations(io);

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      slot_id,
      user_name,
      vehicle_number,
      vehicle_type = "car",
      needs_ev = false,
      start_time,
      end_time
    } = req.body;

    if (
      !verifyRazorpaySignature({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        signature: razorpay_signature
      })
    ) {
      return res.status(400).json({ message: "Invalid Razorpay payment signature" });
    }

    if (!isValidSlotId(slot_id) || !user_name?.trim() || !vehicle_number?.trim()) {
      return res.status(400).json({
        message: "Valid slot, user name, and vehicle number are required"
      });
    }

    const parsed = validateWindow(start_time, end_time);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    const { start, end } = parsed;
    const id = normalizeSlotId(slot_id);
    const slot = await ParkingSlot.findOne({ slot_id: id });
    if (!slot) {
      return res.status(404).json({ message: "Parking slot not found" });
    }

    if (await hasOverlappingReservation(id, start, end)) {
      return res.status(409).json({
        message: "Slot was booked by another user while payment was processing"
      });
    }

    const isImmediate = start.getTime() <= Date.now() + 5 * 60_000;
    const needsEV = Boolean(needs_ev);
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
      paymentStatus: "paid",
      payment: {
        provider: "razorpay",
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        paidAt: new Date()
      },
      pricing
    });

    await createNotification(
      {
        userId: req.user._id,
        type: "booking_confirmed",
        title: "Payment & Reservation Confirmed",
        message: `Paid ${pricing.currency} ${pricing.totalAmount} via Razorpay. Booking ${reservation.bookingCode} confirmed for slot ${id}.`,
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
