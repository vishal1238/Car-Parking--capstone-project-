import mongoose from "mongoose";

const supportMessageSchema = new mongoose.Schema(
  {
    senderRole: { type: String, enum: ["user", "admin"], required: true },
    senderName: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const supportTicketSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    userName: { type: String, required: true, trim: true },
    userEmail: { type: String, required: true, trim: true, lowercase: true },
    subject: { type: String, required: true, trim: true, maxlength: 160 },
    status: {
      type: String,
      enum: ["open", "in_progress", "resolved"],
      default: "open",
      index: true
    },
    messages: { type: [supportMessageSchema], default: [] },
    lastMessageAt: { type: Date, default: Date.now, index: true }
  },
  { timestamps: true }
);

export default mongoose.model("SupportTicket", supportTicketSchema);
