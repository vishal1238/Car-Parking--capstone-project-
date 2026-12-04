import Notification from "../models/Notification.js";

export async function createNotification(
  { userId = null, targetRole = "user", type, title, message, metadata = {} },
  io = null
) {
  const notification = await Notification.create({
    user_id: userId,
    targetRole,
    type,
    title,
    message,
    metadata
  });

  if (io) {
    io.emit("notification", notification.toObject());
  }

  return notification;
}
