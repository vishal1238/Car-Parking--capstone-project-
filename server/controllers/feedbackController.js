import mongoose from "mongoose";
import Feedback from "../models/Feedback.js";
import Reservation from "../models/Reservation.js";

export async function createFeedback(req, res, next) {
  try {
    const rating = Number(req.body.rating);
    const comment = typeof req.body.comment === "string" ? req.body.comment.trim() : "";
    const reservationId = req.body.reservation_id || null;

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: "Rating must be an integer between 1 and 5" });
    }

    let slotId = "";
    let validReservationId = null;

    if (reservationId) {
      if (!mongoose.isValidObjectId(reservationId)) {
        return res.status(400).json({ message: "Invalid reservation ID" });
      }
      const reservation = await Reservation.findOne({
        _id: reservationId,
        user_id: req.user._id
      }).lean();

      if (!reservation) {
        return res.status(404).json({ message: "Reservation not found for this account" });
      }

      const duplicate = await Feedback.exists({
        user_id: req.user._id,
        reservation_id: reservation._id
      });
      if (duplicate) {
        return res.status(409).json({
          message: "You have already submitted feedback for this booking"
        });
      }

      validReservationId = reservation._id;
      slotId = reservation.slot_id;
    }

    const feedback = await Feedback.create({
      user_id: req.user._id,
      userName: req.user.name,
      reservation_id: validReservationId,
      slot_id: slotId,
      rating,
      comment: comment.slice(0, 1000)
    });

    return res.status(201).json(feedback);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "You have already submitted feedback for this booking"
      });
    }
    return next(error);
  }
}

export async function getMyFeedback(req, res, next) {
  try {
    const items = await Feedback.find({ user_id: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    return res.json(items);
  } catch (error) {
    return next(error);
  }
}

export async function adminListFeedback(req, res, next) {
  try {
    const filter = {};
    if (req.query.rating) {
      const r = Number(req.query.rating);
      if (Number.isInteger(r) && r >= 1 && r <= 5) {
        filter.rating = r;
      }
    }
    if (req.query.q?.trim()) {
      const regex = new RegExp(req.query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ userName: regex }, { comment: regex }, { slot_id: regex }];
    }

    const [items, allRatings] = await Promise.all([
      Feedback.find(filter)
        .populate("reservation_id", "bookingCode slot_id start_time end_time")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Feedback.find().select("rating").lean()
    ]);

    const totalCount = allRatings.length;
    const avgRating = totalCount
      ? Math.round(
          (allRatings.reduce((sum, f) => sum + f.rating, 0) / totalCount) * 100
        ) / 100
      : 0;

    const distribution = [5, 4, 3, 2, 1].map((star) => ({
      star,
      count: allRatings.filter((f) => f.rating === star).length
    }));

    return res.json({
      averageRating: avgRating,
      totalCount,
      distribution,
      items
    });
  } catch (error) {
    return next(error);
  }
}
