import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true
    },
    targetRole: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
      index: true
    },
    type: {
      type: String,
      enum: [
        "booking_confirmed",
        "booking_modified",
        "booking_cancelled",
        "no_show",
        "expiry_reminder",
        "unauthorized_parking",
        "hardware_failure",
        "support_query",
        "support_reply"
      ],
      required: true
    },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    read: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

export default mongoose.model("Notification", notificationSchema);
