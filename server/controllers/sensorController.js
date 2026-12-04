import ParkingSlot from "../models/ParkingSlot.js";
import SensorReading from "../models/SensorReading.js";
import { detectAnomalies } from "../services/anomalyService.js";
import { isValidSlotId, normalizeSlotId } from "../services/slotService.js";

export async function updateSensorReading(req, res, next) {
  try {
    const { slot_id, distance, status } = req.body;
    const normalizedStatus = typeof status === "string" ? status.trim().toLowerCase() : "";
    const numericDistance = Number(distance);

    if (
      !isValidSlotId(slot_id) ||
      !Number.isFinite(numericDistance) ||
      numericDistance < 0 ||
      !["occupied", "free"].includes(normalizedStatus)
    ) {
      return res.status(400).json({
        message: "slot_id, non-negative distance, and a valid status are required"
      });
    }

    const id = normalizeSlotId(slot_id);
    const slot = await ParkingSlot.findOne({ slot_id: id });
    if (!slot) {
      return res.status(404).json({ message: "Parking slot not found" });
    }

    const reading = await SensorReading.create({
      slot_id: id,
      distance: numericDistance,
      status: normalizedStatus
    });

    const nextStatus =
      normalizedStatus === "occupied"
        ? "occupied"
        : slot.status === "reserved"
          ? "reserved"
          : "available";

    slot.status = nextStatus;
    slot.current_status = nextStatus;
    slot.last_updated = new Date();
    await slot.save();

    const anomaly = await detectAnomalies(id, normalizedStatus);
    const io = req.app.get("io");
    const payload = { ...slot.toObject(), anomaly: anomaly ? anomaly.toObject() : null };

    io.emit("slot_status_changed", payload);
    io.emit("sensor_reading", reading.toObject());
    if (anomaly) {
      io.emit("anomaly_detected", anomaly.toObject());
    }

    return res.status(201).json({ reading, slot, anomaly });
  } catch (error) {
    return next(error);
  }
}
