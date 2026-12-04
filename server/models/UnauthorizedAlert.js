import mongoose from "mongoose";

const unauthorizedAlertSchema = new mongoose.Schema(
  {
    slot_id: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true
    },
    deviceId: { type: String, uppercase: true, trim: true, default: null },
    detectedAt: { type: Date, default: Date.now, index: true },
    resolved: { type: Boolean, default: false, index: true },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    resolvedAt: { type: Date, default: null },
    notes: { type: String, trim: true, default: "" }
  },
  { timestamps: true }
);

export default mongoose.model("UnauthorizedAlert", unauthorizedAlertSchema);
