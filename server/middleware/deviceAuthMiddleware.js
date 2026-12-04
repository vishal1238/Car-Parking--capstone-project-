import crypto from "node:crypto";
import IoTDevice from "../models/IoTDevice.js";

export function hashDeviceKey(key) {
  return crypto.createHash("sha256").update(key).digest("hex");
}

export async function deviceAuthMiddleware(req, res, next) {
  try {
    const rawKey =
      req.headers["x-device-key"] ||
      (req.headers.authorization?.startsWith("Device ")
        ? req.headers.authorization.slice(7)
        : "");

    if (!rawKey) {
      return res.status(401).json({ message: "Device API key required" });
    }

    const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "")
      .trim()
      .toUpperCase();

    if (!deviceId) {
      return res.status(400).json({ message: "deviceId is required" });
    }

    const keyHash = hashDeviceKey(rawKey);
    const device = await IoTDevice.findOne({ deviceId }).select("+apiKeyHash");

    if (device?.apiKeyHash) {
      if (device.apiKeyHash !== keyHash) {
        return res.status(401).json({ message: "Invalid device credentials" });
      }
      req.device = device;
      return next();
    }

    // Fallback to configured IOT_DEVICE_KEY environment variable for provisioned hardware
    const envKey = process.env.IOT_DEVICE_KEY;
    if (envKey && rawKey === envKey) {
      req.device =
        device ||
        (await IoTDevice.create({
          deviceId,
          apiKeyHash: keyHash,
          status: "online",
          lastHeartbeat: new Date()
        }));
      return next();
    }

    return res.status(401).json({ message: "Unauthorized hardware device" });
  } catch (error) {
    return next(error);
  }
}
