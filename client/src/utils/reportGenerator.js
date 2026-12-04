import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

function addHeaderAndFooter(doc, title, subtitle) {
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    // Top Navy Header
    doc.setFillColor(11, 18, 32);
    doc.rect(0, 0, 210, 24, "F");
    doc.setTextColor(34, 211, 238);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("PARKNOVA", 14, 11);
    doc.setTextColor(241, 245, 249);
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(title, 14, 18);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 196, 11, { align: "right" });
    if (subtitle) doc.text(subtitle, 196, 18, { align: "right" });

    // Footer
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${i} of ${pageCount}`, 196, 290, { align: "right" });
    doc.text("PARKNOVA Smart Parking & AI Prediction System", 14, 290);
  }
}

export function downloadCsv(filename, headers, rows) {
  const csv = [headers.join(","), ...rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function generatePredictionPdf({ futureResult, vehicleType, isEV }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const ml = futureResult.mlForecast || {};
  const elig = futureResult.reservationEligibility || {};

  autoTable(doc, {
    startY: 32,
    head: [["Parameter", "Value"]],
    body: [
      ["Parking Floor", futureResult.floor || "All Floors"],
      ["Arrival", futureResult.arrivalTimestamp],
      ["Departure", futureResult.departureTimestamp],
      ["Vehicle Category", vehicleType || "car"],
      ["EV Charging Required", isEV ? "Yes" : "No"],
      ["Operational Capacity", `${futureResult.totalCapacity} slots`],
      ["Expected Occupancy (ML)", ml.forecast_supported ? `${ml.predicted_occupancy_pct}%` : "Unavailable"],
      ["Estimated Unoccupied Slots (ML)", ml.forecast_supported ? `${ml.estimated_unoccupied_slots} slots` : "Unavailable"],
      ["Expected Demand Level", ml.expected_demand_level || "Unavailable"],
      ["Confirmed Reservable Slots (MongoDB)", `${elig.reservableSlotsCount ?? 0} slots`],
      ["Recommended Floor", elig.recommendedFloor || "N/A"],
    ],
    theme: "grid",
    headStyles: { fillColor: [11, 18, 32], textColor: [34, 211, 238] },
  });

  const y = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    "Note: ML occupancy estimates are based on UCI Parking Birmingham historical patterns and are separate from confirmed MongoDB reservation eligibility.",
    14,
    y,
    { maxWidth: 182 }
  );

  addHeaderAndFooter(doc, "Driver Future Parking Prediction Report", "AI Availability & Reservation Eligibility");
  doc.save("parknova_prediction_report.pdf");
}

export function generateAnalyticsPdf({ summary, floor, dataSource, startDate, endDate }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  autoTable(doc, {
    startY: 32,
    head: [["Executive Summary Metric", "Value"]],
    body: [
      ["Floor Filter", floor || "All Floors (108 slots)"],
      ["Data Source", dataSource === "real" ? "Real Sensor Data" : "Simulated Historical Data"],
      ["Date Range", `${startDate || "All"} to ${endDate || "Latest"}`],
      ["Total Historical Records", String(summary.totalRecords)],
      ["Average Occupancy", `${summary.avgOccupancy}%`],
      ["Busiest Floor", summary.busiestFloor ? `${summary.busiestFloor.floor} (${summary.busiestFloor.avgOccupancy}%)` : "N/A"],
      ["Busiest Hour", summary.busiestHour ? `${String(summary.busiestHour.hour).padStart(2, "0")}:00 (${summary.busiestHour.avgOccupancy}%)` : "N/A"],
      ["Least Busy Hour", summary.leastBusyHour ? `${String(summary.leastBusyHour.hour).padStart(2, "0")}:00 (${summary.leastBusyHour.avgOccupancy}%)` : "N/A"],
    ],
    theme: "grid",
    headStyles: { fillColor: [11, 18, 32], textColor: [34, 211, 238] },
  });

  if (summary.floorComparison?.length) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 8,
      head: [["Floor", "Average Occupancy (%)", "Records"]],
      body: summary.floorComparison.map((f) => [f.floor, `${f.avgOccupancy}%`, f.records]),
      theme: "striped",
      headStyles: { fillColor: [11, 18, 32], textColor: [34, 211, 238] },
    });
  }

  addHeaderAndFooter(doc, "Parking History & Analytics Report", `${dataSource.toUpperCase()} DATA`);
  doc.save("parknova_analytics_report.pdf");
}

export function generateModelPerformancePdf({ modelInfo }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const metrics = modelInfo?.evaluation_metrics || [];

  autoTable(doc, {
    startY: 32,
    head: [["Horizon", "Model", "Split", "MAE", "RMSE", "R² (Regression)"]],
    body: metrics.map((m) => [m.horizon, m.model, m.split, m.mae, m.rmse, m.r2]),
    theme: "grid",
    headStyles: { fillColor: [11, 18, 32], textColor: [34, 211, 238] },
  });

  const y = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(modelInfo?.limitations || "Trained on UCI Parking Birmingham dataset (Oct–Dec 2016, hours 07:00–16:59).", 14, y, { maxWidth: 182 });

  addHeaderAndFooter(doc, "AI Model Performance Report", "Random Forest Regression Evaluation");
  doc.save("parknova_model_performance_report.pdf");
}
