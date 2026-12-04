import SensorReading from "../models/SensorReading.js";
import Anomaly from "../models/Anomaly.js";

const WINDOW_MS = 10_000;

async function createAnomalyIfNew(slotId, anomalyType, severity) {
  const existing = await Anomaly.exists({
    slot_id: slotId,
    anomaly_type: anomalyType,
    resolved: false
  });
  if (existing) return null;

  return Anomaly.create({
    slot_id: slotId,
    anomaly_type: anomalyType,
    severity
  });
}

export async function detectAnomalies(slotId, status, now = new Date()) {
  const recent = await SensorReading.find({
    slot_id: slotId,
    timestamp: { $gte: new Date(now.getTime() - WINDOW_MS) }
  })
    .sort({ timestamp: -1 })
    .limit(6)
    .lean();

  const transitions = recent.reduce((count, reading, index) => {
    return index > 0 && reading.status !== recent[index - 1].status ? count + 1 : count;
  }, 0);

  if (transitions >= 3) {
    return createAnomalyIfNew(slotId, "rapid_flapping", "high");
  }

  if (recent.length >= 5 && recent.every((reading) => reading.status === status)) {
    return createAnomalyIfNew(slotId, "frozen_state", "low");
  }

  return null;
}
