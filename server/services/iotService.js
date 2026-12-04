import Anomaly from "../models/Anomaly.js";
import IoTDevice from "../models/IoTDevice.js";
import ParkingSlot from "../models/ParkingSlot.js";
import Reservation from "../models/Reservation.js";
import SensorReading from "../models/SensorReading.js";
import UnauthorizedAlert from "../models/UnauthorizedAlert.js";
import { detectAnomalies } from "./anomalyService.js";
import { createNotification } from "./notificationService.js";
import { isValidSlotId, normalizeSlotId } from "./slotService.js";

const STALE_DEVICE_MS = Number(process.env.IOT_STALE_MS || 90_000);
const MAX_VALID_DISTANCE_CM = 500;

function mapSlotAlias(slotId) {
  const clean = String(slotId || "").trim().toUpperCase();
  const slotMatch = /^SLOT_(\d{2})$/.exec(clean);
  if (slotMatch) {
    return `B-${slotMatch[1]}`;
  }
  return clean;
}

async function createAnomalyOnce(slotId, deviceId, anomalyType, severity, message) {
  const existing = await Anomaly.exists({
    slot_id: slotId,
    anomaly_type: anomalyType,
    resolved: false
  });
  if (existing) return null;

  return Anomaly.create({
    slot_id: slotId,
    deviceId,
    anomaly_type: anomalyType,
    severity,
    message
  });
}

export async function processSensorData(device, payload, io) {
  const rawSlotId = payload.slotId || payload.slot_id;
  const mappedSlotId = mapSlotAlias(rawSlotId);

  if (!isValidSlotId(mappedSlotId)) {
    return { statusCode: 400, error: "Valid slotId (e.g. B-01 or SLOT_01) is required" };
  }

  const slotId = normalizeSlotId(mappedSlotId);
  const slot = await ParkingSlot.findOne({ slot_id: slotId });
  if (!slot) {
    return { statusCode: 404, error: `Parking slot ${slotId} not found` };
  }

  const distance = Number(payload.distance);
  if (!Number.isFinite(distance) || distance < 0 || distance > MAX_VALID_DISTANCE_CM) {
    device.failureCount = (device.failureCount || 0) + 1;
    device.status = device.failureCount >= 3 ? "degraded" : device.status;
    await device.save();

    const anomaly = await createAnomalyOnce(
      slotId,
      device.deviceId,
      "invalid_reading",
      "medium",
      `Invalid ultrasonic distance reading: ${payload.distance}`
    );
    if (anomaly && io) io.emit("anomaly_detected", anomaly.toObject());

    return {
      statusCode: 400,
      error: `Distance must be between 0 and ${MAX_VALID_DISTANCE_CM} cm`
    };
  }

  const rawOccupancy = String(payload.occupancy || payload.status || "")
    .trim()
    .toUpperCase();
  const isOccupied = rawOccupancy === "OCCUPIED";
  const isFree = rawOccupancy === "FREE" || rawOccupancy === "AVAILABLE";

  if (!isOccupied && !isFree) {
    return {
      statusCode: 400,
      error: "occupancy must be OCCUPIED or FREE"
    };
  }

  const now = payload.timestamp ? new Date(payload.timestamp) : new Date();
  const readingTime = Number.isNaN(now.getTime()) ? new Date() : now;
  const readingStatus = isOccupied ? "occupied" : "free";

  const reading = await SensorReading.create({
    slot_id: slotId,
    distance,
    status: readingStatus,
    timestamp: readingTime
  });

  // Update device health & assigned slots
  const assignedSet = new Set(device.assignedSlots || []);
  assignedSet.add(slotId);
  device.assignedSlots = [...assignedSet];
  device.lastHeartbeat = new Date();
  device.lastSensorAt = new Date();
  device.status = "online";
  device.failureCount = 0;
  await device.save();

  const activeReservation = await Reservation.findOne({
    slot_id: slotId,
    status: "active",
    start_time: { $lte: new Date() },
    end_time: { $gt: new Date() }
  }).lean();

  let nextStatus = isOccupied
    ? "occupied"
    : activeReservation
      ? "reserved"
      : slot.isEV && slot.status === "ev_charging"
        ? "ev_charging"
        : "available";

  if (slot.status === "maintenance") {
    nextStatus = "maintenance";
  }

  slot.status = nextStatus;
  slot.current_status = nextStatus;
  slot.deviceId = device.deviceId;
  slot.last_updated = new Date();
  await slot.save();

  // Check unauthorized parking (ultrasonic detects presence without active reservation)
  let unauthorizedAlert = null;
  if (isOccupied && !activeReservation) {
    const existingAlert = await UnauthorizedAlert.findOne({
      slot_id: slotId,
      resolved: false
    }).lean();

    if (!existingAlert) {
      unauthorizedAlert = await UnauthorizedAlert.create({
        slot_id: slotId,
        deviceId: device.deviceId,
        detectedAt: new Date(),
        notes: "Ultrasonic sensor detected vehicle presence without an active reservation."
      });

      await createNotification(
        {
          targetRole: "admin",
          type: "unauthorized_parking",
          title: `Unauthorized parking on ${slotId}`,
          message: `Sensor on ${device.deviceId} detected an unreserved vehicle in slot ${slotId}.`,
          metadata: { slot_id: slotId, deviceId: device.deviceId, alertId: unauthorizedAlert._id }
        },
        io
      );

      if (io) {
        io.emit("unauthorized_parking_alert", unauthorizedAlert.toObject());
      }
    }
  }

  const anomaly = await detectAnomalies(slotId, readingStatus);
  const slotPayload = {
    ...slot.toObject(),
    anomaly: anomaly ? anomaly.toObject() : null
  };

  if (io) {
    io.emit("slot_status_changed", slotPayload);
    io.emit("sensor_reading", reading.toObject());
    io.emit("device_status_changed", {
      deviceId: device.deviceId,
      status: device.status,
      lastHeartbeat: device.lastHeartbeat
    });
    if (anomaly) io.emit("anomaly_detected", anomaly.toObject());
  }

  return {
    statusCode: 201,
    data: { reading, slot, anomaly, unauthorizedAlert }
  };
}

export async function recordHeartbeat(device, payload, io) {
  const wasOffline = device.status === "offline";
  device.lastHeartbeat = new Date();
  device.status = "online";
  if (typeof payload.rssi === "number") device.rssi = payload.rssi;
  if (payload.firmwareVersion) device.firmwareVersion = String(payload.firmwareVersion);

  if (Array.isArray(payload.slots) && payload.slots.length) {
    const normalized = payload.slots
      .map((s) => mapSlotAlias(s))
      .filter((s) => isValidSlotId(s));
    device.assignedSlots = [...new Set([...(device.assignedSlots || []), ...normalized])];
  }

  await device.save();

  // Recover offline slots assigned to this device if it came back online
  if (wasOffline && device.assignedSlots?.length) {
    const offlineSlots = await ParkingSlot.find({
      slot_id: { $in: device.assignedSlots },
      status: "offline"
    });

    for (const slot of offlineSlots) {
      const activeRes = await Reservation.exists({
        slot_id: slot.slot_id,
        status: "active",
        start_time: { $lte: new Date() },
        end_time: { $gt: new Date() }
      });
      const recovered = activeRes ? "reserved" : "available";
      slot.status = recovered;
      slot.current_status = recovered;
      slot.last_updated = new Date();
      await slot.save();
      if (io) io.emit("slot_status_changed", slot.toObject());
    }
  }

  if (io) {
    io.emit("device_status_changed", {
      deviceId: device.deviceId,
      status: device.status,
      lastHeartbeat: device.lastHeartbeat,
      rssi: device.rssi
    });
  }

  return device;
}

export async function checkStaleDevicesAndSensors(io) {
  const cutoff = new Date(Date.now() - STALE_DEVICE_MS);
  const staleDevices = await IoTDevice.find({
    status: { $ne: "offline" },
    lastHeartbeat: { $lt: cutoff }
  });

  for (const device of staleDevices) {
    device.status = "offline";
    await device.save();

    if (device.assignedSlots?.length) {
      const affectedSlots = await ParkingSlot.find({
        slot_id: { $in: device.assignedSlots },
        status: { $nin: ["offline", "maintenance"] }
      });

      for (const slot of affectedSlots) {
        slot.status = "offline";
        slot.current_status = "offline";
        slot.last_updated = new Date();
        await slot.save();

        const anomaly = await createAnomalyOnce(
          slot.slot_id,
          device.deviceId,
          "sensor_offline",
          "high",
          `Device ${device.deviceId} heartbeat timed out.`
        );

        if (io) {
          io.emit("slot_status_changed", slot.toObject());
          if (anomaly) io.emit("anomaly_detected", anomaly.toObject());
        }
      }
    }

    await createNotification(
      {
        targetRole: "admin",
        type: "hardware_failure",
        title: `Hardware offline: ${device.deviceId}`,
        message: `ESP32 controller ${device.deviceId} has not sent a heartbeat in over ${Math.round(STALE_DEVICE_MS / 1000)}s. Affected slots marked offline.`,
        metadata: { deviceId: device.deviceId, assignedSlots: device.assignedSlots }
      },
      io
    );

    if (io) {
      io.emit("device_status_changed", {
        deviceId: device.deviceId,
        status: "offline",
        lastHeartbeat: device.lastHeartbeat
      });
    }
  }
}
