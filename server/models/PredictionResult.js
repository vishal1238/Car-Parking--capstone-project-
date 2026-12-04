import mongoose from "mongoose";

const predictionResultSchema = new mongoose.Schema(
  {
    floor: { type: String, default: "All" },
    modelUsed: { type: String, required: true },
    sampleCount: { type: Number, required: true },
    metrics: {
      baselineMae: { type: Number, required: true },
      baselineRmse: { type: Number, required: true },
      modelMae: { type: Number, required: true },
      modelRmse: { type: Number, required: true }
    },
    currentOccupancy: { type: Number, required: true },
    forecast1h: { type: Number, required: true },
    forecast3h: { type: Number, required: true },
    forecast6h: { type: Number, required: true },
    generatedAt: { type: Date, default: Date.now, index: true }
  },
  { timestamps: true }
);

export default mongoose.model("PredictionResult", predictionResultSchema);
