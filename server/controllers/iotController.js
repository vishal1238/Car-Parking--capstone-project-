import crypto from "node:crypto";
import Anomaly from "../models/Anomaly.js";
import IoTDevice from "../models/IoTDevice.js";
import ParkingSlot from "../models/ParkingSlot.js";
import UnauthorizedAlert from "../models/UnauthorizedAlert.js";
import { hashDeviceKey } from "../middleware/deviceAuthMiddleware.js";
import { processSensorData, recordHeartbeat } from "../services/iotService.js";

export async function ingestSensorData(req, res, next) {
  try {
    const result = await processSensorData(req.device, req.body, req.app.get("io"));
    if (result.error) {
      return res.status(result.statusCode).json({ message: result.error });
    }
    return res.status(result.statusCode).json(result.data);
  } catch (error) {
    return next(error);
  }
}

export async function ingestHeartbeat(req, res, next) {
  try {
    const device = await recordHeartbeat(req.device, req.body, req.app.get("io"));
    return res.json({
      status: "ok",
      deviceId: device.deviceId,
      lastHeartbeat: device.lastHeartbeat
    });
  } catch (error) {
    return next(error);
  }
}

export async function getDeviceStatus(_req, res, next) {
  try {
    const devices = await IoTDevice.find().sort({ deviceId: 1 }).lean();
    return res.json(devices);
  } catch (error) {
    return next(error);
  }
}

export async function getIoTSlotStatus(_req, res, next) {
  try {
    const slots = await ParkingSlot.find({
      $or: [{ deviceId: { $ne: null } }, { status: "offline" }]
    })
      .sort({ slot_id: 1 })
      .lean();
    return res.json(slots);
  } catch (error) {
    return next(error);
  }
}

export async function registerDevice(req, res, next) {
  try {
    const { deviceId, name, floor, assignedSlots = [] } = req.body;
    if (!deviceId?.trim()) {
      return res.status(400).json({ message: "deviceId is required" });
    }

    const cleanId = deviceId.trim().toUpperCase();
    const rawKey = crypto.randomBytes(24).toString("hex");
    const apiKeyHash = hashDeviceKey(rawKey);

    const device = await IoTDevice.findOneAndUpdate(
      { deviceId: cleanId },
      {
        $set: {
          name: name?.trim() || cleanId,
          floor: floor || "Basement",
          assignedSlots,
          apiKeyHash
        }
      },
      { upsert: true, new: true }
    );

    return res.status(201).json({
      device,
      apiKey: rawKey
    });
  } catch (error) {
    return next(error);
  }
}

export async function getUnauthorizedAlerts(_req, res, next) {
  try {
    const alerts = await UnauthorizedAlert.find()
      .sort({ resolved: 1, detectedAt: -1 })
      .limit(50)
      .lean();
    return res.json(alerts);
  } catch (error) {
    return next(error);
  }
}

export async function resolveUnauthorizedAlert(req, res, next) {
  try {
    const alert = await UnauthorizedAlert.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          resolved: true,
          resolvedBy: req.user._id,
          resolvedAt: new Date(),
          notes: req.body?.notes?.trim() || "Resolved by operator"
        }
      },
      { new: true }
    ).lean();

    if (!alert) {
      return res.status(404).json({ message: "Alert not found" });
    }

    return res.json(alert);
  } catch (error) {
    return next(error);
  }
}

export async function resolveAnomaly(req, res, next) {
  try {
    const anomaly = await Anomaly.findByIdAndUpdate(
      req.params.id,
      { $set: { resolved: true } },
      { new: true }
    ).lean();

    if (!anomaly) {
      return res.status(404).json({ message: "Anomaly not found" });
    }

    return res.json(anomaly);
  } catch (error) {
    return next(error);
  }
}
