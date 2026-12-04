import mongoose from "mongoose";

const peakWindowSchema = new mongoose.Schema(
  {
    startHour: { type: Number, min: 0, max: 23, required: true },
    endHour: { type: Number, min: 1, max: 24, required: true }
  },
  { _id: false }
);

const pricingConfigSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: "default" },
    currency: { type: String, default: "INR" },
    baseRatePerHour: { type: Number, default: 40, min: 1 },
    vehicleMultipliers: {
      car: { type: Number, default: 1, min: 0.1 },
      motorcycle: { type: Number, default: 0.6, min: 0.1 },
      van: { type: Number, default: 1.5, min: 0.1 }
    },
    peakHours: {
      type: [peakWindowSchema],
      default: [
        { startHour: 9, endHour: 11 },
        { startHour: 17, endHour: 20 }
      ]
    },
    peakMultiplier: { type: Number, default: 1.35, min: 1 },
    weekendMultiplier: { type: Number, default: 1.2, min: 1 },
    evFlatFee: { type: Number, default: 50, min: 0 },
    gracePeriodMinutes: { type: Number, default: 15, min: 1 },
    unpaidExpiryMinutes: { type: Number, default: 10, min: 1 },
    freeCancellationMinutesBeforeStart: { type: Number, default: 30, min: 0 }
  },
  { timestamps: true }
);

export default mongoose.model("PricingConfig", pricingConfigSchema);
