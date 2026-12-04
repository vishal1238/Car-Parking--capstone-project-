import { Router } from "express";
import { authMiddleware, requireRole } from "../middleware/authMiddleware.js";
import { deviceAuthMiddleware } from "../middleware/deviceAuthMiddleware.js";
import {
  getDeviceStatus,
  getIoTSlotStatus,
  getUnauthorizedAlerts,
  ingestHeartbeat,
  ingestSensorData,
  registerDevice,
  resolveAnomaly,
  resolveUnauthorizedAlert
} from "../controllers/iotController.js";

const router = Router();

// Hardware device endpoints
router.post("/sensor-data", deviceAuthMiddleware, ingestSensorData);
router.post("/device-heartbeat", deviceAuthMiddleware, ingestHeartbeat);

// Admin monitoring & management endpoints
router.get("/device-status", authMiddleware, requireRole("admin"), getDeviceStatus);
router.get("/slot-status", authMiddleware, requireRole("admin"), getIoTSlotStatus);
router.post("/devices/register", authMiddleware, requireRole("admin"), registerDevice);
router.get("/alerts/unauthorized", authMiddleware, requireRole("admin"), getUnauthorizedAlerts);
router.patch(
  "/alerts/unauthorized/:id/resolve",
  authMiddleware,
  requireRole("admin"),
  resolveUnauthorizedAlert
);
router.patch("/anomalies/:id/resolve", authMiddleware, requireRole("admin"), resolveAnomaly);

export default router;
