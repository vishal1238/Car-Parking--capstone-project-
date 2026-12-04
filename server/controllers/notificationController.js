import Notification from "../models/Notification.js";

export async function getNotifications(req, res, next) {
  try {
    const filter =
      req.user.role === "admin"
        ? { $or: [{ user_id: req.user._id }, { targetRole: "admin" }] }
        : { user_id: req.user._id, targetRole: "user" };

    const notifications = await Notification.find(filter)
      .sort({ createdAt: -1 })
      .limit(40)
      .lean();

    return res.json(notifications);
  } catch (error) {
    return next(error);
  }
}

export async function markNotificationRead(req, res, next) {
  try {
    const filter =
      req.user.role === "admin"
        ? {
            _id: req.params.id,
            $or: [{ user_id: req.user._id }, { targetRole: "admin" }]
          }
        : { _id: req.params.id, user_id: req.user._id };

    const updated = await Notification.findOneAndUpdate(
      filter,
      { $set: { read: true } },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ message: "Notification not found" });
    }
    return res.json(updated);
  } catch (error) {
    return next(error);
  }
}

export async function markAllNotificationsRead(req, res, next) {
  try {
    const filter =
      req.user.role === "admin"
        ? {
            read: false,
            $or: [{ user_id: req.user._id }, { targetRole: "admin" }]
          }
        : { read: false, user_id: req.user._id };

    await Notification.updateMany(filter, { $set: { read: true } });
    return res.json({ status: "ok" });
  } catch (error) {
    return next(error);
  }
}
