import mongoose from "mongoose";

const iotDeviceSchema = new mongoose.Schema(
  {
    deviceId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    name: { type: String, trim: true, default: "ESP32 Parking Controller" },
    floor: {
      type: String,
      trim: true,
      default: "Basement"
    },
    assignedSlots: { type: [String], default: [] },
    apiKeyHash: { type: String, select: false, default: null },
    status: {
      type: String,
      enum: ["online", "offline", "degraded"],
      default: "online",
      index: true
    },
    lastHeartbeat: { type: Date, default: Date.now },
    lastSensorAt: { type: Date, default: null },
    firmwareVersion: { type: String, default: "1.0.0" },
    rssi: { type: Number, default: null },
    failureCount: { type: Number, default: 0 }
  },
  { timestamps: true }
);

export default mongoose.model("IoTDevice", iotDeviceSchema);
