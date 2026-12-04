import PricingConfig from "../models/PricingConfig.js";

export async function getPricingConfig() {
  let config = await PricingConfig.findOne({ key: "default" }).lean();
  if (!config) {
    config = (await PricingConfig.create({ key: "default" })).toObject();
  }
  return config;
}

function isPeakTime(date, peakHours) {
  const hour = date.getHours();
  return peakHours.some(
    (window) => hour >= window.startHour && hour < window.endHour
  );
}

function isWeekendDay(date) {
  const day = date.getDay();
  return day === 0 || day === 6;
}

export function calculatePrice({
  startTime,
  endTime,
  vehicleType = "car",
  needsEV = false,
  config
}) {
  const start = new Date(startTime);
  const end = new Date(endTime);
  const durationHours = Math.max(0.25, (end.getTime() - start.getTime()) / 3_600_000);
  const roundedHours = Math.round(durationHours * 100) / 100;

  const baseRatePerHour = config.baseRatePerHour || 40;
  const vehicleMultiplier = config.vehicleMultipliers?.[vehicleType] || 1;
  const isPeak = isPeakTime(start, config.peakHours || []);
  const isWeekend = isWeekendDay(start);

  const peakMultiplier = isPeak ? config.peakMultiplier || 1.35 : 1;
  const weekendMultiplier = isWeekend ? config.weekendMultiplier || 1.2 : 1;

  const baseAmount = Math.round(baseRatePerHour * roundedHours * vehicleMultiplier);
  const peakSurcharge = isPeak ? Math.round(baseAmount * (peakMultiplier - 1)) : 0;
  const weekendSurcharge = isWeekend
    ? Math.round(baseAmount * (weekendMultiplier - 1))
    : 0;
  const evFee = needsEV ? config.evFlatFee || 0 : 0;

  const totalAmount = baseAmount + peakSurcharge + weekendSurcharge + evFee;

  const breakdown = [
    {
      label: `Base parking (${roundedHours}h × ${vehicleType})`,
      amount: baseAmount
    }
  ];

  if (peakSurcharge > 0) {
    breakdown.push({ label: "Peak hour surcharge", amount: peakSurcharge });
  }
  if (weekendSurcharge > 0) {
    breakdown.push({ label: "Weekend surcharge", amount: weekendSurcharge });
  }
  if (evFee > 0) {
    breakdown.push({ label: "EV charging fee", amount: evFee });
  }

  return {
    currency: config.currency || "INR",
    baseRatePerHour,
    durationHours: roundedHours,
    vehicleMultiplier,
    peakMultiplier,
    weekendMultiplier,
    evFee,
    totalAmount,
    isPeak,
    isWeekend,
    breakdown
  };
}
