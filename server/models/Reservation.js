import mongoose from "mongoose";

const priceBreakdownItemSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    amount: { type: Number, required: true }
  },
  { _id: false }
);

const pricingSnapshotSchema = new mongoose.Schema(
  {
    currency: { type: String, default: "INR" },
    baseRatePerHour: { type: Number, required: true },
    durationHours: { type: Number, required: true },
    vehicleMultiplier: { type: Number, required: true },
    peakMultiplier: { type: Number, required: true },
    weekendMultiplier: { type: Number, required: true },
    evFee: { type: Number, default: 0 },
    totalAmount: { type: Number, required: true },
    breakdown: { type: [priceBreakdownItemSchema], default: [] }
  },
  { _id: false }
);

const reservationSchema = new mongoose.Schema(
  {
    bookingCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    slot_id: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true
    },
    floor: { type: String, trim: true },
    user_name: { type: String, required: true, trim: true, maxlength: 100 },
    vehicle_number: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 30
    },
    vehicleType: {
      type: String,
      enum: ["car", "motorcycle", "van"],
      default: "car"
    },
    needsEV: { type: Boolean, default: false },
    start_time: { type: Date, required: true },
    end_time: { type: Date, required: true },
    status: {
      type: String,
      enum: ["active", "completed", "cancelled", "no_show"],
      default: "active",
      index: true
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "refunded"],
      default: "paid"
    },
    payment: {
      provider: { type: String, enum: ["razorpay", "manual"], default: "manual" },
      orderId: { type: String, default: "" },
      paymentId: { type: String, default: "" },
      paidAt: { type: Date, default: null }
    },
    pricing: { type: pricingSnapshotSchema, default: null },
    reminderSent: { type: Boolean, default: false },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, trim: true, default: "" }
  },
  { timestamps: true }
);

reservationSchema.index({ slot_id: 1, status: 1, start_time: 1, end_time: 1 });

export default mongoose.model("Reservation", reservationSchema);
