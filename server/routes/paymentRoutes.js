import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import {
  createOrder,
  getPaymentConfig,
  verifyAndBook
} from "../controllers/paymentController.js";

const router = Router();

router.use(authMiddleware);

router.get("/config", getPaymentConfig);
router.post("/create-order", createOrder);
router.post("/verify-and-book", verifyAndBook);

export default router;
