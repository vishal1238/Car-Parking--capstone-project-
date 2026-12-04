import { FLOORS } from "../config/constants.js";
import ParkingOccupancyHistory from "../models/ParkingOccupancyHistory.js";

function buildMatchFilter(query) {
  const match = {};
  if (query.floor && FLOORS.includes(query.floor)) match.floor = query.floor;
  if (query.dataSource && ["simulated", "real"].includes(query.dataSource)) {
    match.dataSource = query.dataSource;
  }
  if (query.startDate || query.endDate) {
    match.timestamp = {};
    if (query.startDate) match.timestamp.$gte = new Date(`${query.startDate}T00:00:00.000Z`);
    if (query.endDate) match.timestamp.$lte = new Date(`${query.endDate}T23:59:59.999Z`);
  }
  return match;
}

export async function getHistorySummary(req, res, next) {
  try {
    const match = buildMatchFilter(req.query);

    const [overall, byFloor, byHour, daily, weekly, monthly] = await Promise.all([
      ParkingOccupancyHistory.aggregate([
        { $match: match },
        { $group: { _id: null, totalRecords: { $sum: 1 }, avgOccupancy: { $avg: "$occupancyPercentage" } } },
      ]),
      ParkingOccupancyHistory.aggregate([
        { $match: match },
        { $group: { _id: "$floor", avgOccupancy: { $avg: "$occupancyPercentage" }, records: { $sum: 1 } } },
        { $sort: { avgOccupancy: -1 } },
      ]),
      ParkingOccupancyHistory.aggregate([
        { $match: match },
        { $group: { _id: "$hourOfDay", avgOccupancy: { $avg: "$occupancyPercentage" } } },
        { $sort: { avgOccupancy: -1 } },
      ]),
      ParkingOccupancyHistory.aggregate([
        { $match: match },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$timestamp" } },
            avgOccupancy: { $avg: "$occupancyPercentage" },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      ParkingOccupancyHistory.aggregate([
        { $match: match },
        { $group: { _id: "$dayOfWeek", avgOccupancy: { $avg: "$occupancyPercentage" } } },
        { $sort: { _id: 1 } },
      ]),
      ParkingOccupancyHistory.aggregate([
        { $match: match },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$timestamp" } },
            avgOccupancy: { $avg: "$occupancyPercentage" },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const totalRecords = overall[0]?.totalRecords || 0;
    const avgOccupancy = overall[0]?.avgOccupancy ? Number(overall[0].avgOccupancy.toFixed(2)) : 0;
    const busiestFloor = byFloor[0] ? { floor: byFloor[0]._id, avgOccupancy: Number(byFloor[0].avgOccupancy.toFixed(2)) } : null;
    const busiestHour = byHour[0] ? { hour: byHour[0]._id, avgOccupancy: Number(byHour[0].avgOccupancy.toFixed(2)) } : null;
    const leastBusyHour = byHour.length
      ? { hour: byHour[byHour.length - 1]._id, avgOccupancy: Number(byHour[byHour.length - 1].avgOccupancy.toFixed(2)) }
      : null;

    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    return res.json({
      totalRecords,
      avgOccupancy,
      busiestFloor,
      busiestHour,
      leastBusyHour,
      floorComparison: byFloor.map((f) => ({ floor: f._id, avgOccupancy: Number(f.avgOccupancy.toFixed(2)), records: f.records })),
      dailyTrends: daily.map((d) => ({ date: d._id, avgOccupancy: Number(d.avgOccupancy.toFixed(2)) })),
      weeklyTrends: weekly.map((w) => ({ day: dayNames[w._id], dayOfWeek: w._id, avgOccupancy: Number(w.avgOccupancy.toFixed(2)) })),
      monthlyTrends: monthly.map((m) => ({ month: m._id, avgOccupancy: Number(m.avgOccupancy.toFixed(2)) })),
    });
  } catch (error) {
    return next(error);
  }
}

export async function getHistoryRecords(req, res, next) {
  try {
    const match = buildMatchFilter(req.query);
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
    const records = await ParkingOccupancyHistory.find(match).sort({ timestamp: -1 }).limit(limit).lean();
    return res.json({ count: records.length, records });
  } catch (error) {
    return next(error);
  }
}

export async function exportHistoryCsv(req, res, next) {
  try {
    const match = buildMatchFilter(req.query);
    const records = await ParkingOccupancyHistory.find(match).sort({ timestamp: -1 }).limit(5000).lean();
    const header = "timestamp,floor,totalSlots,operationalSlots,occupiedSlots,unoccupiedSlots,availableBookableSlots,reservedSlots,maintenanceSlots,offlineSlots,occupancyPercentage,dataSource\n";
    const rows = records
      .map((r) =>
        [
          r.timestamp.toISOString(),
          r.floor,
          r.totalSlots,
          r.operationalSlots,
          r.occupiedSlots,
          r.unoccupiedSlots,
          r.availableBookableSlots,
          r.reservedSlots,
          r.maintenanceSlots,
          r.offlineSlots,
          r.occupancyPercentage,
          r.dataSource,
        ].join(",")
      )
      .join("\n");
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="parknova_occupancy_history.csv"');
    return res.send(header + rows);
  } catch (error) {
    return next(error);
  }
}
