import "dotenv/config";
import http from "node:http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import mongoose from "mongoose";
import { Server } from "socket.io";
import adminRoutes from "./routes/adminRoutes.js";
import apiRoutes from "./routes/api.js";
import authRoutes from "./routes/authRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import feedbackRoutes from "./routes/feedbackRoutes.js";
import iotRoutes from "./routes/iotRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import { startOccupancyHistoryScheduler } from "./services/occupancyHistoryService.js";
import supportRoutes from "./routes/supportRoutes.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { createRateLimiter } from "./middleware/rateLimit.js";
import { checkStaleDevicesAndSensors } from "./services/iotService.js";
import {
  seedAdminUser,
  seedSlots,
  startReservationScheduler
} from "./services/slotService.js";

const clientOrigin = process.env.CLIENT_URL || "http://localhost:5173";
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: clientOrigin }
});

app.set("io", io);
app.use(helmet());
app.use(cors({ origin: clientOrigin }));
app.use(express.json({ limit: "20kb" }));
app.use(morgan("tiny"));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "smartpark-api" });
});

const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });
const chatLimiter = createRateLimiter({ windowMs: 60_000, max: 40 });
const iotLimiter = createRateLimiter({ windowMs: 60_000, max: 300 });

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/iot", iotLimiter, iotRoutes);
app.use("/api/chat", chatLimiter, chatRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", apiRoutes);
app.use(errorHandler);

io.on("connection", (socket) => {
  socket.emit("connection_ack", { connected_at: new Date().toISOString() });
});

let schedulerTimer = null;
let iotHealthTimer = null;

async function start() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET must be configured");
  }

  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/smartpark");
  await seedAdminUser();
  await seedSlots();
  schedulerTimer = startReservationScheduler(io);
  startOccupancyHistoryScheduler();
  iotHealthTimer = setInterval(() => {
    checkStaleDevicesAndSensors(io).catch((err) => {
      console.error("IoT health check error:", err);
    });
  }, 30_000);
  iotHealthTimer.unref();

  const port = Number(process.env.PORT || 5000);
  server.listen(port, () => {
    console.log(`SmartPark API listening on http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error("Startup failed:", error);
  process.exit(1);
});

process.on("SIGTERM", async () => {
  if (schedulerTimer) clearInterval(schedulerTimer);
  if (iotHealthTimer) clearInterval(iotHealthTimer);
  await mongoose.disconnect();
  server.close(() => process.exit(0));
});
