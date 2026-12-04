import mongoose from "mongoose";

const parkingSlotSchema = new mongoose.Schema(
  {
    floor: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    slotNumber: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["available", "occupied", "reserved", "ev_charging", "offline", "maintenance"],
      default: "available",
      index: true
    },
    isEV: { type: Boolean, default: false },
    vehicleType: {
      type: String,
      enum: ["car", "motorcycle", "van", null],
      default: "car"
    },
    slot_id: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    location: { type: String, required: true },
    distance_from_entrance: { type: Number, required: true, min: 0 },
    current_status: {
      type: String,
      enum: ["available", "occupied", "reserved", "ev_charging", "offline", "maintenance"],
      default: "available"
    },
    deviceId: { type: String, trim: true, default: null, index: true },
    distanceThresholdCm: { type: Number, default: 25, min: 1 },
    last_updated: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

parkingSlotSchema.index({ floor: 1, slotNumber: 1 }, { unique: true });

export default mongoose.model("ParkingSlot", parkingSlotSchema);
