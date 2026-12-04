import mongoose from "mongoose";

const parkingOccupancyHistorySchema = new mongoose.Schema(
  {
    timestamp: { type: Date, required: true, index: true },
    floor: { type: String, required: true, enum: ["Basement", "Ground", "First"], index: true },
    totalSlots: { type: Number, required: true, min: 0 },
    operationalSlots: { type: Number, required: true, min: 0 },
    occupiedSlots: { type: Number, required: true, min: 0 },
    unoccupiedSlots: { type: Number, required: true, min: 0 },
    availableBookableSlots: { type: Number, required: true, min: 0 },
    reservedSlots: { type: Number, required: true, min: 0 },
    maintenanceSlots: { type: Number, required: true, min: 0 },
    offlineSlots: { type: Number, required: true, min: 0 },
    occupancyPercentage: { type: Number, required: true, min: 0, max: 100 },
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    hourOfDay: { type: Number, required: true, min: 0, max: 23 },
    dataSource: { type: String, required: true, enum: ["simulated", "real"], default: "simulated", index: true },
  },
  { collection: "parking_occupancy_history", timestamps: false }
);

parkingOccupancyHistorySchema.index({ floor: 1, dataSource: 1, timestamp: 1 }, { unique: true });

export default mongoose.model("ParkingOccupancyHistory", parkingOccupancyHistorySchema);
