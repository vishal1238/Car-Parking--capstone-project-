import { Router } from "express";
import { authMiddleware, requireRole } from "../middleware/authMiddleware.js";
import {
  exportHistoryCsv,
  getHistoryRecords,
  getHistorySummary
} from "../controllers/historyController.js";
import {
  getParkingAreas,
  getRecommendedSlot,
  getSlots,
  getSlotsSummary,
  updateSlotStatus
} from "../controllers/slotController.js";
import { updateSensorReading } from "../controllers/sensorController.js";
import {
  cancelReservation,
  createReservation,
  getActiveReservations,
  getAvailabilityForWindow,
  getPriceQuote,
  getReservationHistory,
  modifyReservation
} from "../controllers/reservationController.js";
import {
  getAnomalies,
  applySimulation,
  getDemandHeatmap,
  getOccupancyPrediction,
  getPredictedWeekHeatmap,
  getSimulatedFloorHeatmap,
  getSimulationState,
  predictFutureAvailability,
  toggleSimulationSlot
} from "../controllers/analyticsController.js";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from "../controllers/notificationController.js";
import { getPricingConfig } from "../services/pricingService.js";

const router = Router();

router.get("/slots/areas", getParkingAreas);
router.get("/slots", getSlots);
router.get("/slots/summary", getSlotsSummary);
router.get("/slots/recommended", getRecommendedSlot);
router.patch("/slots/:slotId/status", authMiddleware, requireRole("admin"), updateSlotStatus);

router.post("/sensors/update", updateSensorReading);

router.get("/pricing/config", async (_req, res, next) => {
  try {
    return res.json(await getPricingConfig());
  } catch (error) {
    return next(error);
  }
});

router.get("/reservations/availability", getAvailabilityForWindow);
router.post("/reservations/quote", authMiddleware, getPriceQuote);
router.get("/reservations/active", getActiveReservations);
router.get("/reservations/history", authMiddleware, getReservationHistory);
router.post("/reservations/create", authMiddleware, createReservation);
router.patch("/reservations/:id", authMiddleware, modifyReservation);
router.post("/reservations/cancel/:id", authMiddleware, cancelReservation);

router.get("/history/summary", getHistorySummary);
router.get("/history/records", getHistoryRecords);
router.get("/history/export", exportHistoryCsv);

router.get("/ml/occupancy-prediction", getOccupancyPrediction);
router.post("/ml/predict-future", authMiddleware, predictFutureAvailability);
router.get("/ml/heatmap", getDemandHeatmap);
router.get("/ml/predicted-heatmap", getPredictedWeekHeatmap);
router.get("/ml/simulated-heatmap", getSimulatedFloorHeatmap);
router.get("/ml/simulation/state", getSimulationState);
router.post("/ml/simulation/apply", authMiddleware, requireRole("admin"), applySimulation);
router.post("/ml/simulation/toggle/:slotId", authMiddleware, requireRole("admin"), toggleSimulationSlot);
router.get("/anomalies", getAnomalies);

router.get("/notifications", authMiddleware, getNotifications);
router.patch("/notifications/:id/read", authMiddleware, markNotificationRead);
router.post("/notifications/read-all", authMiddleware, markAllNotificationsRead);

export default router;
