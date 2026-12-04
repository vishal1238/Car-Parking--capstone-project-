import mongoose from "mongoose";

const sensorReadingSchema = new mongoose.Schema(
  {
    slot_id: { type: String, required: true, uppercase: true, trim: true, index: true },
    distance: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["occupied", "free"], required: true },
    timestamp: { type: Date, default: Date.now, index: true }
  },
  { timestamps: true }
);

export default mongoose.model("SensorReading", sensorReadingSchema);
