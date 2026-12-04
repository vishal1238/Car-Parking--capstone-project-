import { Router } from "express";
import { login, me, register } from "../controllers/authController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { verifyTurnstileToken } from "../middleware/turnstileMiddleware.js";

const router = Router();
router.post("/register", verifyTurnstileToken, register);
router.post("/login", verifyTurnstileToken, login);
router.get("/me", authMiddleware, me);
export default router;
