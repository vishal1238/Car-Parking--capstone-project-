import mongoose from "mongoose";

const feedbackSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    userName: { type: String, required: true, trim: true },
    reservation_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reservation",
      default: null
    },
    slot_id: { type: String, uppercase: true, trim: true, default: "" },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1000, default: "" }
  },
  { timestamps: true }
);

feedbackSchema.index(
  { user_id: 1, reservation_id: 1 },
  {
    unique: true,
    partialFilterExpression: { reservation_id: { $type: "objectId" } }
  }
);

export default mongoose.model("Feedback", feedbackSchema);
