import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { createFeedback, getMyFeedback } from "../controllers/feedbackController.js";

const router = Router();

router.use(authMiddleware);

router.post("/", createFeedback);
router.get("/mine", getMyFeedback);

export default router;
