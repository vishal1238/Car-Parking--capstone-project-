import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import {
  createSupportTicket,
  getMySupportTickets,
  getSupportTicketById,
  replyToSupportTicket
} from "../controllers/supportController.js";

const router = Router();

router.use(authMiddleware);

router.post("/tickets", createSupportTicket);
router.get("/tickets/mine", getMySupportTickets);
router.get("/tickets/:id", getSupportTicketById);
router.post("/tickets/:id/reply", replyToSupportTicket);

export default router;
