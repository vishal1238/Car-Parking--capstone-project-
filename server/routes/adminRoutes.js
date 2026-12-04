import { Router } from "express";
import { authMiddleware, requireRole } from "../middleware/authMiddleware.js";
import {
  adminUpdateSlotStatus,
  createParkingArea,
  createParkingSlot,
  deleteParkingArea,
  deleteParkingSlot,
  exportReservationsCsv,
  getAdminOverview,
  getAdminPricingConfig,
  getAuditLogs,
  updateParkingSlot,
  updatePricingConfig
} from "../controllers/adminController.js";
import {
  adminListSupportTickets,
  adminUpdateSupportStatus
} from "../controllers/supportController.js";
import { adminListFeedback } from "../controllers/feedbackController.js";

const router = Router();

router.use(authMiddleware, requireRole("admin"));

router.get("/overview", getAdminOverview);
router.get("/pricing", getAdminPricingConfig);
router.put("/pricing", updatePricingConfig);

router.post("/areas", createParkingArea);
router.delete("/areas/:id", deleteParkingArea);

router.post("/slots", createParkingSlot);
router.patch("/slots/:slotId", updateParkingSlot);
router.patch("/slots/:slotId/status", adminUpdateSlotStatus);
router.delete("/slots/:slotId", deleteParkingSlot);

router.get("/reports/export", exportReservationsCsv);
router.get("/audit-logs", getAuditLogs);

router.get("/support/tickets", adminListSupportTickets);
router.patch("/support/tickets/:id/status", adminUpdateSupportStatus);

router.get("/feedback", adminListFeedback);

export default router;
