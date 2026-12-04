import { FLOORS } from "../config/constants.js";
import ParkingOccupancyHistory from "../models/ParkingOccupancyHistory.js";
import ParkingSlot from "../models/ParkingSlot.js";

let schedulerTimer = null;

export function bucketTo15Min(date = new Date()) {
  const ms = 15 * 60 * 1000;
  return new Date(Math.floor(date.getTime() / ms) * ms);
}

export async function recordCurrentOccupancySnapshot(dataSource = "simulated") {
  const bucket = bucketTo15Min(new Date());
  const dayOfWeek = bucket.getDay();
  const hourOfDay = bucket.getHours();
  const allSlots = await ParkingSlot.find({}).lean();

  const ops = FLOORS.map((floor) => {
    const fSlots = allSlots.filter((s) => s.floor === floor);
    const totalSlots = fSlots.length;
    const offlineSlots = fSlots.filter((s) => s.status === "offline").length;
    const maintenanceSlots = fSlots.filter((s) => s.status === "maintenance").length;
    const reservedSlots = fSlots.filter((s) => s.status === "reserved").length;
    const occupiedSlots = fSlots.filter((s) => ["occupied", "ev_charging"].includes(s.status)).length;
    const availableBookableSlots = fSlots.filter((s) => s.status === "available").length;
    const operationalSlots = totalSlots - offlineSlots - maintenanceSlots;
    const unoccupiedSlots = Math.max(0, operationalSlots - occupiedSlots);
    const occupancyPercentage =
      operationalSlots > 0 ? Number(((occupiedSlots / operationalSlots) * 100).toFixed(2)) : 0;

    return {
      updateOne: {
        filter: { floor, dataSource, timestamp: bucket },
        update: {
          $setOnInsert: {
            timestamp: bucket,
            floor,
            totalSlots,
            operationalSlots,
            occupiedSlots,
            unoccupiedSlots,
            availableBookableSlots,
            reservedSlots,
            maintenanceSlots,
            offlineSlots,
            occupancyPercentage,
            dayOfWeek,
            hourOfDay,
            dataSource,
          },
        },
        upsert: true,
      },
    };
  });

  if (ops.length > 0) {
    await ParkingOccupancyHistory.bulkWrite(ops, { ordered: false });
  }
}

export function startOccupancyHistoryScheduler() {
  if (schedulerTimer) return;
  const runSafe = async () => {
    try {
      await recordCurrentOccupancySnapshot("simulated");
    } catch (err) {
      console.error("[OccupancyHistoryScheduler] Error:", err.message);
    }
  };
  runSafe();
  schedulerTimer = setInterval(runSafe, 15 * 60 * 1000);
}
