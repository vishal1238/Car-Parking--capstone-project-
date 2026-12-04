import mongoose from "mongoose";

const anomalySchema = new mongoose.Schema(
  {
    slot_id: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true
    },
    deviceId: { type: String, uppercase: true, trim: true, default: null },
    anomaly_type: {
      type: String,
      enum: [
        "rapid_flapping",
        "frozen_state",
        "sensor_offline",
        "invalid_reading",
        "communication_failure"
      ],
      required: true
    },
    severity: { type: String, enum: ["low", "medium", "high"], required: true },
    message: { type: String, trim: true, default: "" },
    resolved: { type: Boolean, default: false, index: true },
    timestamp: { type: Date, default: Date.now, index: true }
  },
  { timestamps: true }
);

export default mongoose.model("Anomaly", anomalySchema);
