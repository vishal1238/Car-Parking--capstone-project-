import { answerUserQuestion } from "../services/ragService.js";

export async function askChatbot(req, res, next) {
  try {
    const { message, history } = req.body;
    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ message: "Message is required" });
    }

    const result = await answerUserQuestion(
      message.trim().slice(0, 1000),
      Array.isArray(history) ? history : []
    );

    return res.json(result);
  } catch (error) {
    return next(error);
  }
}
