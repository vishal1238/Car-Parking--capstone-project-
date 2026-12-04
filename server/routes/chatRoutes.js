import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { askChatbot } from "../controllers/chatController.js";

const router = Router();

router.post("/ask", authMiddleware, askChatbot);

export default router;
