# Exploratory Data Analysis Summary — PARKNOVA Availability Prediction

## 1. Dataset Overview
- **Source:** `dataset/cleaned_parking.csv` (`35,116` records across `30` unique parking locations)
- **Date Range:** `2016-10-04` to `2016-12-19`
- **Observed Hours:** `7` through `16` (hours `0–6` and `17–23` have no observations and are represented as `null` in JSON and gray in the heatmap)

## 2. Peak Demand & Temporal Findings
- **Busiest Observed Hour:** `14:00` (`59.85%` average occupancy)
- **Least Busy Observed Hour:** `07:00` (`20.98%` average occupancy)
- **Peak Hours (≥ 50% avg occupancy):** `11:00`, `12:00`, `13:00`, `14:00`, `15:00`, `16:00`
- **Busiest Observed Day:** `Thursday` (`54.33%` average occupancy)
- **Least Busy Observed Day:** `Sunday` (`34.20%` average occupancy)
- **Weekday vs. Weekend:** Weekdays average `52.83%` occupancy compared to `38.11%` on weekends.

## 3. Demand Level Distribution
Using thresholds (`Low < 30%`, `Moderate 30%–<60%`, `High 60%–<85%`, `Very High >= 85%`):
- **Low:** `10,762` records
- **Moderate:** `11,399` records
- **High:** `8,712` records
- **Very High:** `4,243` records

## 4. Generated Outputs
- **Notebook:** `notebooks/03_eda.ipynb`
- **12 High-Resolution Graphs (`reports/graphs/`):**
  1. `hourly_avg_occupancy.png`
  2. `daywise_avg_occupancy.png`
  3. `daily_occupancy_trend.png`
  4. `weekly_occupancy_trend.png`
  5. `weekday_vs_weekend_occupancy.png`
  6. `occupancy_pct_distribution.png`
  7. `location_wise_occupancy.png`
  8. `capacity_vs_occupancy_scatter.png`
  9. `correlation_heatmap.png`
  10. `parking_demand_heatmap.png`
  11. `observation_coverage_heatmap.png`
  12. `observation_intervals_distribution.png`
- **Website-Compatible 7×24 Heatmap:** `reports/parking_demand_heatmap.csv` and `reports/parking_demand_heatmap.json` (location-balanced mean aggregation; missing hours preserved as `null`)
- **Peak Analysis:** `reports/peak_hours.json`

## 5. Limitations
- **No PARKNOVA Floor Labels:** The Birmingham dataset does not contain `Basement`, `Ground`, or `First` floor labels. Floor-wise estimates in PARKNOVA will scale general occupancy patterns to each floor's `36`-slot capacity (`108` total).
- **Daytime-Only Coverage:** Observations only exist for hours `7–16`; overnight demand (`17–6`) is unobserved.
