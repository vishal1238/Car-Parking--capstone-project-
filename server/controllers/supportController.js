import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import SupportTicket from "../models/SupportTicket.js";
import { createNotification } from "../services/notificationService.js";

export async function createSupportTicket(req, res, next) {
  try {
    const { subject, message } = req.body;
    if (!subject?.trim() || !message?.trim()) {
      return res.status(400).json({ message: "Subject and message are required" });
    }

    const ticket = await SupportTicket.create({
      user_id: req.user._id,
      userName: req.user.name,
      userEmail: req.user.email,
      subject: subject.trim().slice(0, 160),
      status: "open",
      messages: [
        {
          senderRole: "user",
          senderName: req.user.name,
          body: message.trim().slice(0, 2000)
        }
      ],
      lastMessageAt: new Date()
    });

    const io = req.app.get("io");
    await createNotification(
      {
        targetRole: "admin",
        type: "support_query",
        title: `New support query: ${ticket.subject}`,
        message: `${req.user.name} (${req.user.email}) submitted a support query.`,
        metadata: { ticketId: ticket._id }
      },
      io
    );
    if (io) io.emit("support_ticket_created", ticket.toObject());

    return res.status(201).json(ticket);
  } catch (error) {
    return next(error);
  }
}

export async function getMySupportTickets(req, res, next) {
  try {
    const tickets = await SupportTicket.find({ user_id: req.user._id })
      .sort({ lastMessageAt: -1 })
      .lean();
    return res.json(tickets);
  } catch (error) {
    return next(error);
  }
}

export async function getSupportTicketById(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid ticket ID" });
    }

    const query =
      req.user.role === "admin"
        ? { _id: req.params.id }
        : { _id: req.params.id, user_id: req.user._id };

    const ticket = await SupportTicket.findOne(query).lean();
    if (!ticket) {
      return res.status(404).json({ message: "Support query not found" });
    }
    return res.json(ticket);
  } catch (error) {
    return next(error);
  }
}

export async function replyToSupportTicket(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid ticket ID" });
    }

    const { message } = req.body;
    if (!message?.trim()) {
      return res.status(400).json({ message: "Reply message is required" });
    }

    const isAdmin = req.user.role === "admin";
    const filter = isAdmin
      ? { _id: req.params.id }
      : { _id: req.params.id, user_id: req.user._id };

    const ticket = await SupportTicket.findOne(filter);
    if (!ticket) {
      return res.status(404).json({ message: "Support query not found" });
    }

    ticket.messages.push({
      senderRole: isAdmin ? "admin" : "user",
      senderName: req.user.name,
      body: message.trim().slice(0, 2000),
      createdAt: new Date()
    });
    ticket.lastMessageAt = new Date();
    if (isAdmin && ticket.status === "open") {
      ticket.status = "in_progress";
    }
    await ticket.save();

    const io = req.app.get("io");
    if (isAdmin) {
      await createNotification(
        {
          userId: ticket.user_id,
          targetRole: "user",
          type: "support_reply",
          title: `Support reply: ${ticket.subject}`,
          message: `An administrator replied to your query "${ticket.subject}".`,
          metadata: { ticketId: ticket._id }
        },
        io
      );
      await AuditLog.create({
        actorId: req.user._id,
        actorEmail: req.user.email,
        action: "REPLY_SUPPORT_TICKET",
        targetType: "SupportTicket",
        targetId: String(ticket._id),
        details: { subject: ticket.subject },
        ip: req.ip || ""
      });
    } else {
      await createNotification(
        {
          targetRole: "admin",
          type: "support_query",
          title: `User reply: ${ticket.subject}`,
          message: `${req.user.name} replied on "${ticket.subject}".`,
          metadata: { ticketId: ticket._id }
        },
        io
      );
    }

    if (io) io.emit("support_ticket_updated", ticket.toObject());
    return res.json(ticket);
  } catch (error) {
    return next(error);
  }
}

export async function adminListSupportTickets(req, res, next) {
  try {
    const filter = {};
    if (
      req.query.status &&
      ["open", "in_progress", "resolved"].includes(req.query.status)
    ) {
      filter.status = req.query.status;
    }

    if (req.query.q?.trim()) {
      const regex = new RegExp(req.query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { subject: regex },
        { userName: regex },
        { userEmail: regex }
      ];
    }

    const tickets = await SupportTicket.find(filter)
      .sort({ lastMessageAt: -1 })
      .limit(100)
      .lean();
    return res.json(tickets);
  } catch (error) {
    return next(error);
  }
}

export async function adminUpdateSupportStatus(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid ticket ID" });
    }

    const { status } = req.body;
    if (!["open", "in_progress", "resolved"].includes(status)) {
      return res.status(400).json({ message: "Invalid support status" });
    }

    const ticket = await SupportTicket.findByIdAndUpdate(
      req.params.id,
      { $set: { status } },
      { new: true }
    ).lean();

    if (!ticket) {
      return res.status(404).json({ message: "Support query not found" });
    }

    await AuditLog.create({
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: "UPDATE_SUPPORT_STATUS",
      targetType: "SupportTicket",
      targetId: String(ticket._id),
      details: { status },
      ip: req.ip || ""
    });

    const io = req.app.get("io");
    if (io) io.emit("support_ticket_updated", ticket);

    return res.json(ticket);
  } catch (error) {
    return next(error);
  }
}
