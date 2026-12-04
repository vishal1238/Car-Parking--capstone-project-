import ParkingSlot from "../models/ParkingSlot.js";
import PredictionResult from "../models/PredictionResult.js";
import Reservation from "../models/Reservation.js";
import SensorReading from "../models/SensorReading.js";
import { FLOORS } from "../config/constants.js";

const MIN_TRAINING_BUCKETS = 12;

function clampPct(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function computeErrors(actuals, predictions) {
  if (!actuals.length) return { mae: 0, rmse: 0 };
  let absSum = 0;
  let sqSum = 0;
  for (let i = 0; i < actuals.length; i++) {
    const err = actuals[i] - predictions[i];
    absSum += Math.abs(err);
    sqSum += err * err;
  }
  const mae = Math.round((absSum / actuals.length) * 100) / 100;
  const rmse = Math.round(Math.sqrt(sqSum / actuals.length) * 100) / 100;
  return { mae, rmse };
}

function buildFeatureVector(hour, dayOfWeek, prevOcc, rollingOcc) {
  const angle = (2 * Math.PI * hour) / 24;
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6 ? 1 : 0;
  const isPeak = (hour >= 9 && hour < 11) || (hour >= 17 && hour < 20) ? 1 : 0;
  return [
    1,
    Math.sin(angle),
    Math.cos(angle),
    isWeekend,
    isPeak,
    prevOcc / 100,
    rollingOcc / 100
  ];
}

// Gradient-boosted decision stumps (pure JS) for tabular time-series features
function trainBoostedStumps(X, y, numTrees = 15, learningRate = 0.2) {
  const n = X.length;
  const baseMean = y.reduce((a, b) => a + b, 0) / n;
  const preds = new Array(n).fill(baseMean);
  const trees = [];

  for (let t = 0; t < numTrees; t++) {
    const residuals = y.map((val, idx) => val - preds[idx]);
    let bestTree = null;
    let bestLoss = Infinity;

    const numFeatures = X[0].length;
    for (let f = 1; f < numFeatures; f++) {
      const values = [...new Set(X.map((row) => row[f]))].sort((a, b) => a - b);
      for (const threshold of values) {
        let leftSum = 0;
        let leftCount = 0;
        let rightSum = 0;
        let rightCount = 0;

        for (let i = 0; i < n; i++) {
          if (X[i][f] <= threshold) {
            leftSum += residuals[i];
            leftCount++;
          } else {
            rightSum += residuals[i];
            rightCount++;
          }
        }
        if (leftCount === 0 || rightCount === 0) continue;

        const leftVal = leftSum / leftCount;
        const rightVal = rightSum / rightCount;
        let loss = 0;
        for (let i = 0; i < n; i++) {
          const pred = X[i][f] <= threshold ? leftVal : rightVal;
          const diff = residuals[i] - pred;
          loss += diff * diff;
        }

        if (loss < bestLoss) {
          bestLoss = loss;
          bestTree = { feature: f, threshold, leftVal, rightVal };
        }
      }
    }

    if (!bestTree) break;
    trees.push(bestTree);
    for (let i = 0; i < n; i++) {
      const step =
        X[i][bestTree.feature] <= bestTree.threshold
          ? bestTree.leftVal
          : bestTree.rightVal;
      preds[i] += learningRate * step;
    }
  }

  return { baseMean, learningRate, trees };
}

function predictBoosted(model, x) {
  let pred = model.baseMean;
  for (const tree of model.trees) {
    pred +=
      model.learningRate *
      (x[tree.feature] <= tree.threshold ? tree.leftVal : tree.rightVal);
  }
  return clampPct(pred);
}

async function buildHistoricalHourlySeries(floor = null) {
  const slotFilter = floor && FLOORS.includes(floor) ? { floor } : { floor: { $in: FLOORS } };
  const slots = await ParkingSlot.find(slotFilter).select("slot_id").lean();
  const totalSlots = slots.length || 1;
  const slotIds = slots.map((s) => s.slot_id);

  const [readings, reservations] = await Promise.all([
    SensorReading.find({ slot_id: { $in: slotIds } })
      .sort({ timestamp: 1 })
      .lean(),
    Reservation.find({ slot_id: { $in: slotIds }, status: { $in: ["active", "completed"] } })
      .sort({ start_time: 1 })
      .lean()
  ]);

  const bucketMap = new Map();

  for (const r of readings) {
    const dt = new Date(r.timestamp);
    dt.setMinutes(0, 0, 0);
    const key = dt.toISOString();
    if (!bucketMap.has(key)) {
      bucketMap.set(key, { time: dt, occupiedSlots: new Set(), seenSlots: new Set() });
    }
    const bucket = bucketMap.get(key);
    bucket.seenSlots.add(r.slot_id);
    if (r.status === "occupied") {
      bucket.occupiedSlots.add(r.slot_id);
    } else {
      bucket.occupiedSlots.delete(r.slot_id);
    }
  }

  for (const res of reservations) {
    const start = new Date(res.start_time);
    start.setMinutes(0, 0, 0);
    const end = new Date(res.end_time);
    for (let t = start.getTime(); t <= end.getTime(); t += 3_600_000) {
      const dt = new Date(t);
      const key = dt.toISOString();
      if (!bucketMap.has(key)) {
        bucketMap.set(key, { time: dt, occupiedSlots: new Set(), seenSlots: new Set() });
      }
      bucketMap.get(key).occupiedSlots.add(res.slot_id);
    }
  }

  const series = [...bucketMap.values()]
    .sort((a, b) => a.time.getTime() - b.time.getTime())
    .map((bucket) => ({
      timestamp: bucket.time,
      hour: bucket.time.getHours(),
      dayOfWeek: bucket.time.getDay(),
      occupancyPct: clampPct((bucket.occupiedSlots.size / totalSlots) * 100)
    }));

  return { series, totalSlots };
}

export async function generateOccupancyForecast(floor = null) {
  const slotFilter = floor && FLOORS.includes(floor) ? { floor } : { floor: { $in: FLOORS } };
  const [totalSlots, occupiedNow] = await Promise.all([
    ParkingSlot.countDocuments(slotFilter),
    ParkingSlot.countDocuments({ ...slotFilter, status: "occupied" })
  ]);

  const currentOccupancy = totalSlots ? clampPct((occupiedNow / totalSlots) * 100) : 0;
  const { series } = await buildHistoricalHourlySeries(floor);

  if (series.length < MIN_TRAINING_BUCKETS) {
    return {
      sufficientData: false,
      message: `Insufficient historical data (${series.length}/${MIN_TRAINING_BUCKETS} hourly buckets recorded). Collect more sensor readings or reservations for reliable ML forecasting.`,
      sampleCount: series.length,
      minRequiredSamples: MIN_TRAINING_BUCKETS,
      current_occupancy: currentOccupancy,
      predicted_1_hour: null,
      predicted_3_hour: null,
      predicted_6_hour: null,
      predicted_30_min: currentOccupancy,
      predicted_60_min: currentOccupancy,
      estimated_free_slots_60m: Math.max(0, totalSlots - occupiedNow),
      actualVsPredicted: []
    };
  }

  // Build supervised dataset with lag features
  const X = [];
  const y = [];
  const meta = [];

  for (let i = 3; i < series.length; i++) {
    const prevOcc = series[i - 1].occupancyPct;
    const rollingOcc =
      (series[i - 1].occupancyPct +
        series[i - 2].occupancyPct +
        series[i - 3].occupancyPct) /
      3;
    X.push(
      buildFeatureVector(series[i].hour, series[i].dayOfWeek, prevOcc, rollingOcc)
    );
    y.push(series[i].occupancyPct);
    meta.push(series[i]);
  }

  const splitIdx = Math.max(4, Math.floor(X.length * 0.8));
  const XTrain = X.slice(0, splitIdx);
  const yTrain = y.slice(0, splitIdx);
  const XTest = X.slice(splitIdx);
  const yTest = y.slice(splitIdx);
  const metaTest = meta.slice(splitIdx);

  // 1. Baseline: hour-of-day mean from training split
  const hourBuckets = new Map();
  const globalMean = yTrain.reduce((a, b) => a + b, 0) / yTrain.length;
  for (let i = 0; i < splitIdx; i++) {
    const h = meta[i].hour;
    if (!hourBuckets.has(h)) hourBuckets.set(h, []);
    hourBuckets.get(h).push(yTrain[i]);
  }
  const baselinePredict = (hour) => {
    const vals = hourBuckets.get(hour);
    if (!vals?.length) return clampPct(globalMean);
    return clampPct(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  // 2. Gradient-boosted stumps trained on training split
  const boostedModel = trainBoostedStumps(XTrain, yTrain);

  const baselineTestPreds = metaTest.map((m) => baselinePredict(m.hour));
  const boostedTestPreds = XTest.map((row) => predictBoosted(boostedModel, row));

  const baselineMetrics = computeErrors(yTest, baselineTestPreds);
  const boostedMetrics = computeErrors(yTest, boostedTestPreds);
  const useBoosted = boostedMetrics.rmse <= baselineMetrics.rmse;

  // Forecast next 1h, 3h, 6h iteratively
  const now = new Date();
  let rolling = [
    series[series.length - 3].occupancyPct,
    series[series.length - 2].occupancyPct,
    currentOccupancy
  ];
  const horizons = [];
  for (let hOffset = 1; hOffset <= 6; hOffset++) {
    const target = new Date(now.getTime() + hOffset * 3_600_000);
    const prev = rolling[rolling.length - 1];
    const rollMean = (rolling[0] + rolling[1] + rolling[2]) / 3;
    const pred = useBoosted
      ? predictBoosted(
          boostedModel,
          buildFeatureVector(target.getHours(), target.getDay(), prev, rollMean)
        )
      : baselinePredict(target.getHours());
    horizons.push(pred);
    rolling = [rolling[1], rolling[2], pred];
  }

  const pred1h = horizons[0];
  const pred3h = horizons[2];
  const pred6h = horizons[5];
  const pred30m = clampPct((currentOccupancy + pred1h) / 2);

  await PredictionResult.create({
    floor: floor || "All",
    modelUsed: useBoosted ? "gradient_boosted_stumps" : "hourly_baseline_mean",
    sampleCount: series.length,
    metrics: {
      baselineMae: baselineMetrics.mae,
      baselineRmse: baselineMetrics.rmse,
      modelMae: boostedMetrics.mae,
      modelRmse: boostedMetrics.rmse
    },
    currentOccupancy,
    forecast1h: pred1h,
    forecast3h: pred3h,
    forecast6h: pred6h
  });

  const actualVsPredicted = metaTest.map((m, idx) => ({
    timestamp: m.timestamp,
    actual: yTest[idx],
    predicted: useBoosted ? boostedTestPreds[idx] : baselineTestPreds[idx]
  }));

  return {
    sufficientData: true,
    modelUsed: useBoosted ? "Gradient Boosted Stumps" : "Hourly Mean Baseline",
    sampleCount: series.length,
    metrics: {
      baseline: baselineMetrics,
      boosted: boostedMetrics
    },
    current_occupancy: currentOccupancy,
    predicted_1_hour: pred1h,
    predicted_3_hour: pred3h,
    predicted_6_hour: pred6h,
    predicted_30_min: pred30m,
    predicted_60_min: pred1h,
    estimated_free_slots_60m: Math.max(
      0,
      totalSlots - Math.ceil(totalSlots * (pred1h / 100))
    ),
    actualVsPredicted
  };
}

export async function generateDemandHeatmap() {
  const { series } = await buildHistoricalHourlySeries(null);

  // 7 days × 24 hours matrix
  const matrix = Array.from({ length: 7 }, () =>
    Array.from({ length: 24 }, () => ({ sum: 0, count: 0 }))
  );

  for (const point of series) {
    matrix[point.dayOfWeek][point.hour].sum += point.occupancyPct;
    matrix[point.dayOfWeek][point.hour].count += 1;
  }

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const heatmap = matrix.map((hours, dayIdx) => ({
    day: dayNames[dayIdx],
    dayIndex: dayIdx,
    hours: hours.map((cell, hour) => ({
      hour,
      avgOccupancy: cell.count ? Math.round(cell.sum / cell.count) : null,
      samples: cell.count
    }))
  }));

  // Floor/location occupancy breakdown
  const slots = await ParkingSlot.find({ floor: { $in: FLOORS } })
    .select("floor status")
    .lean();
  const byLocation = FLOORS.map((floor) => {
    const floorSlots = slots.filter((s) => s.floor === floor);
    const occ = floorSlots.filter((s) => s.status === "occupied").length;
    return {
      floor,
      total: floorSlots.length,
      occupied: occ,
      occupancyPct: floorSlots.length
        ? Math.round((occ / floorSlots.length) * 100)
        : 0
    };
  });

  // Peak hours from available data
  const hourTotals = Array.from({ length: 24 }, () => ({ sum: 0, count: 0 }));
  for (const point of series) {
    hourTotals[point.hour].sum += point.occupancyPct;
    hourTotals[point.hour].count += 1;
  }
  const peakHours = hourTotals
    .map((h, hour) => ({
      hour,
      avgOccupancy: h.count ? Math.round(h.sum / h.count) : 0,
      samples: h.count
    }))
    .filter((h) => h.samples > 0)
    .sort((a, b) => b.avgOccupancy - a.avgOccupancy)
    .slice(0, 5);

  return {
    sufficientData: series.length >= MIN_TRAINING_BUCKETS,
    sampleCount: series.length,
    heatmap,
    byLocation,
    peakHours
  };
}
