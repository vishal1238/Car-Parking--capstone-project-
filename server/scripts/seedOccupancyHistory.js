import "dotenv/config";
import mongoose from "mongoose";
import ParkingOccupancyHistory from "../models/ParkingOccupancyHistory.js";

const FLOOR_CONFIG = {
  Basement: { base: 0.25, peak: 0.65, peakHour: 13 },
  Ground: { base: 0.20, peak: 0.58, peakHour: 11 },
  First: { base: 0.12, peak: 0.50, peakHour: 14 },
};

async function seed30Days() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/smartpark");
  const now = new Date();
  const ms15 = 15 * 60 * 1000;
  const endBucket = new Date(Math.floor(now.getTime() / ms15) * ms15);
  const startBucket = new Date(endBucket.getTime() - 30 * 24 * 60 * 60 * 1000);

  const ops = [];
  for (let t = startBucket.getTime(); t <= endBucket.getTime(); t += ms15) {
    const dt = new Date(t);
    const dow = dt.getDay();
    const hr = dt.getHours();
    const isWeekend = dow === 0 || dow === 6 ? 0.75 : 1.0;

    for (const [floor, cfg] of Object.entries(FLOOR_CONFIG)) {
      const curve = Math.exp(-Math.pow(hr - cfg.peakHour, 2) / 18);
      const rate = Math.min(0.97, Math.max(0.05, (cfg.base + cfg.peak * curve) * isWeekend));
      const occupiedSlots = Math.round(rate * 36);
      const unoccupiedSlots = 36 - occupiedSlots;
      const occupancyPercentage = Number(((occupiedSlots / 36) * 100).toFixed(2));

      ops.push({
        updateOne: {
          filter: { floor, dataSource: "simulated", timestamp: dt },
          update: {
            $setOnInsert: {
              timestamp: dt,
              floor,
              totalSlots: 36,
              operationalSlots: 36,
              occupiedSlots,
              unoccupiedSlots,
              availableBookableSlots: unoccupiedSlots,
              reservedSlots: 0,
              maintenanceSlots: 0,
              offlineSlots: 0,
              occupancyPercentage,
              dayOfWeek: dow,
              hourOfDay: hr,
              dataSource: "simulated",
            },
          },
          upsert: true,
        },
      });
    }
  }

  // Batch in chunks of 2000
  for (let i = 0; i < ops.length; i += 2000) {
    await ParkingOccupancyHistory.bulkWrite(ops.slice(i, i + 2000), { ordered: false });
  }
  console.log(`Seeded/verified ${ops.length} simulated 15-minute history records across 30 days.`);
  await mongoose.disconnect();
}

seed30Days().catch((err) => {
  console.error(err);
  process.exit(1);
});
